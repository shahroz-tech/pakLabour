import crypto from 'crypto';
import { authenticator } from 'otplib';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { decryptSecret } from '../../utils/crypto';
import { sendEmail } from '../notifications/email.service';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import {
  generateRandomToken,
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken
} from '../../utils/jwt';
import { recordAuditLog } from '../audit-logs/audit.service';

export interface LoginContext {
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}

function deriveDeviceLabel(userAgent?: string): string {
  if (!userAgent) return 'Unknown device';
  if (userAgent.includes('Edg/')) return 'Microsoft Edge';
  if (userAgent.includes('Chrome/')) return 'Google Chrome';
  if (userAgent.includes('Firefox/')) return 'Mozilla Firefox';
  if (userAgent.includes('Safari/')) return 'Safari';
  return userAgent.slice(0, 60);
}

export async function loginAdmin(
  email: string,
  password: string,
  mfaCode: string | undefined,
  ctx: LoginContext
) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      adminProfile: {
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true }
              }
            }
          }
        }
      }
    }
  });

  if (!user || user.deletedAt !== null || user.accountType !== 'ADMIN' || !user.adminProfile) {
    await prisma.loginAttempt.create({
      data: {
        email,
        success: false,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        reason: 'UNKNOWN_OR_NON_ADMIN_ACCOUNT'
      }
    });
    await recordAuditLog({
      action: 'AUTH_LOGIN_FAILED',
      resourceType: 'AdminAuth',
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      metadata: { email, reason: 'UNKNOWN_OR_NON_ADMIN_ACCOUNT' }
    });
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword) {
    await prisma.loginAttempt.create({
      data: {
        userId: user.id,
        email,
        success: false,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        reason: 'INVALID_PASSWORD'
      }
    });
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.adminProfile.role.slug,
      action: 'AUTH_LOGIN_FAILED',
      resourceType: 'AdminAuth',
      resourceId: user.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      metadata: { reason: 'INVALID_PASSWORD' }
    });
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'ACTIVE' || !user.adminProfile.isActive) {
    await prisma.loginAttempt.create({
      data: {
        userId: user.id,
        email,
        success: false,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        reason: 'ACCOUNT_DISABLED'
      }
    });
    throw new ForbiddenError('Administrator account is suspended or inactive', 'ACCOUNT_DISABLED');
  }

  if (user.adminProfile.mfaEnabled && user.adminProfile.mfaSecretEncrypted) {
    if (!mfaCode) {
      throw new UnauthorizedError('Multi-factor authentication code is required', 'MFA_REQUIRED');
    }
    const mfaSecret = decryptSecret(user.adminProfile.mfaSecretEncrypted);
    const isValidMfa = authenticator.check(mfaCode, mfaSecret);
    if (!isValidMfa) {
      await prisma.loginAttempt.create({
        data: {
          userId: user.id,
          email,
          success: false,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          reason: 'INVALID_MFA_CODE'
        }
      });
      throw new UnauthorizedError('Invalid MFA verification code', 'INVALID_MFA');
    }
  }

  const sessionId = crypto.randomUUID();
  const tokenFamily = crypto.randomUUID();
  const role = user.adminProfile.role;
  const permissions = role.permissions.map((rp) => rp.permission.key);

  const accessToken = signAccessToken({
    sub: user.id,
    sessionId,
    roleSlug: role.slug
  });
  const refreshToken = signRefreshToken({
    sub: user.id,
    sessionId,
    tokenFamily
  });

  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.adminSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        tokenFamily,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        deviceLabel: deriveDeviceLabel(ctx.userAgent),
        expiresAt
      }
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    }),
    prisma.loginAttempt.create({
      data: {
        userId: user.id,
        email,
        success: true,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent
      }
    })
  ]);

  await recordAuditLog({
    actorId: user.id,
    actorRole: role.slug,
    action: 'AUTH_LOGIN_SUCCESS',
    resourceType: 'AdminSession',
    resourceId: sessionId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress
  });

  return {
    accessToken,
    refreshToken,
    sessionId,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      department: user.adminProfile.department,
      mfaEnabled: user.adminProfile.mfaEnabled,
      role: {
        id: role.id,
        name: role.name,
        slug: role.slug
      },
      permissions
    }
  };
}

export async function refreshAdminSession(rawRefreshToken: string, ctx: LoginContext) {
  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }

  const incomingHash = hashToken(rawRefreshToken);
  const existingSession = await prisma.adminSession.findUnique({
    where: { id: decoded.sessionId },
    include: {
      user: {
        include: {
          adminProfile: {
            include: {
              role: {
                include: {
                  permissions: { include: { permission: true } }
                }
              }
            }
          }
        }
      }
    }
  });

  if (!existingSession) {
    throw new UnauthorizedError('Session not found', 'SESSION_NOT_FOUND');
  }

  if (existingSession.revokedAt !== null || existingSession.refreshTokenHash !== incomingHash) {
    await prisma.adminSession.updateMany({
      where: { tokenFamily: existingSession.tokenFamily, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    await recordAuditLog({
      actorId: existingSession.userId,
      action: 'AUTH_REFRESH_REUSE_DETECTED',
      resourceType: 'AdminSession',
      resourceId: existingSession.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress
    });
    throw new UnauthorizedError('Refresh token reuse detected. Session family revoked.', 'TOKEN_REUSE');
  }

  if (existingSession.expiresAt <= new Date()) {
    throw new UnauthorizedError('Session expired', 'SESSION_EXPIRED');
  }

  const user = existingSession.user;
  if (!user || user.status !== 'ACTIVE' || !user.adminProfile || !user.adminProfile.isActive) {
    throw new ForbiddenError('Administrator account is inactive', 'ACCOUNT_DISABLED');
  }

  const role = user.adminProfile.role;
  const permissions = role.permissions.map((rp) => rp.permission.key);
  const newRefreshToken = signRefreshToken({
    sub: user.id,
    sessionId: existingSession.id,
    tokenFamily: existingSession.tokenFamily
  });
  const newAccessToken = signAccessToken({
    sub: user.id,
    sessionId: existingSession.id,
    roleSlug: role.slug
  });

  await prisma.adminSession.update({
    where: { id: existingSession.id },
    data: {
      refreshTokenHash: hashToken(newRefreshToken),
      lastActivityAt: new Date(),
      ipAddress: ctx.ipAddress ?? existingSession.ipAddress
    }
  });

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      department: user.adminProfile.department,
      mfaEnabled: user.adminProfile.mfaEnabled,
      role: {
        id: role.id,
        name: role.name,
        slug: role.slug
      },
      permissions
    }
  };
}

export async function logoutAdminSession(userId: string, sessionId: string, roleSlug: string, ctx: LoginContext) {
  await prisma.adminSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: roleSlug,
    action: 'AUTH_LOGOUT',
    resourceType: 'AdminSession',
    resourceId: sessionId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress
  });
}

export async function requestPasswordReset(email: string, ctx: LoginContext) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt !== null || user.accountType !== 'ADMIN') {
    return { requested: true };
  }

  const rawToken = generateRandomToken(32);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt
    }
  });

  await sendEmail({
    to: user.email,
    subject: 'Pak-Labour Admin — Password Reset Request',
    text: `Hello ${user.fullName},\n\nUse the following reset code within 30 minutes to reset your Pak-Labour Admin password:\n\n${rawToken}\n\nIf you did not request this, contact security immediately.`
  });

  await recordAuditLog({
    actorId: user.id,
    action: 'AUTH_PASSWORD_RESET_REQUESTED',
    resourceType: 'AdminAuth',
    resourceId: user.id,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress
  });

  return {
    requested: true,
    ...(env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {})
  };
}

export async function completePasswordReset(rawToken: string, newPassword: string, ctx: LoginContext) {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
    throw new UnauthorizedError('Password reset token is invalid or expired', 'INVALID_RESET_TOKEN');
  }

  const newHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: newHash }
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() }
    }),
    prisma.adminSession.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() }
    })
  ]);

  await recordAuditLog({
    actorId: record.userId,
    action: 'AUTH_PASSWORD_RESET_COMPLETED',
    resourceType: 'AdminAuth',
    resourceId: record.userId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress
  });

  return { reset: true };
}

export async function listAdminSessions(userId: string, currentSessionId: string) {
  const sessions = await prisma.adminSession.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 25
  });

  return sessions.map((s) => ({
    id: s.id,
    deviceLabel: s.deviceLabel,
    ipAddress: s.ipAddress,
    lastActivityAt: s.lastActivityAt,
    expiresAt: s.expiresAt,
    revokedAt: s.revokedAt,
    createdAt: s.createdAt,
    isCurrent: s.id === currentSessionId
  }));
}

export async function revokeAdminSession(
  userId: string,
  targetSessionId: string,
  roleSlug: string,
  ctx: LoginContext
) {
  const session = await prisma.adminSession.findFirst({
    where: { id: targetSessionId, userId }
  });
  if (!session) {
    throw new NotFoundError('Session not found');
  }

  await prisma.adminSession.update({
    where: { id: targetSessionId },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: roleSlug,
    action: 'AUTH_SESSION_REVOKED',
    resourceType: 'AdminSession',
    resourceId: targetSessionId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress
  });

  return { revoked: true, sessionId: targetSessionId };
}
