import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError
} from '../../utils/errors';
import {
  generateRandomToken,
  hashPassword,
  hashToken,
  signMobileAccessToken,
  signMobileRefreshToken,
  verifyMobileRefreshToken,
  verifyPassword
} from '../../utils/jwt';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';
import { sendEmail } from '../notifications/email.service';

const pakPhoneRegex = /^(\+92|0)3\d{9}$/;

function normalizePakPhone(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\s-]/g, '');
  if (cleaned.startsWith('03') && cleaned.length === 11) {
    return `+92${cleaned.slice(1)}`;
  }
  return cleaned;
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizePakPhone(v) ?? v)
    .refine((v) => pakPhoneRegex.test(v), 'Enter a valid Pakistani mobile number (e.g. 03001234567 or +923001234567)'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  accountType: z.enum(['CUSTOMER', 'WORKER']),
  city: z.string().trim().max(80).optional(),
  area: z.string().trim().max(120).optional(),
  preferredLanguage: z.enum(['en', 'ur']).default('en'),
  deviceName: z.string().trim().max(120).optional()
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or phone number is required'),
  password: z.string().min(1, 'Password is required'),
  deviceName: z.string().trim().max(120).optional(),
  fcmToken: z.string().trim().optional()
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10)
});

const updateMeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().max(80).optional(),
  province: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  avatarUrl: z.string().url().optional(),
  preferredLanguage: z.enum(['en', 'ur']).optional(),
  fcmToken: z.string().trim().optional()
});

const switchRoleSchema = z.object({
  targetRole: z.enum(['CUSTOMER', 'WORKER'])
});

const forgotSchema = z.object({
  email: z.string().trim().email().toLowerCase()
});

const resetSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8, 'Password must be at least 8 characters')
});

export const mobileAuthRouter = Router();

mobileAuthRouter.post('/register', authRateLimiter, validate({ body: registerSchema }), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof registerSchema>;

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { phone: input.phone }]
      }
    });
    if (existing) {
      throw new ConflictError('An account with this email or phone number already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const sessionId = crypto.randomUUID();
    const tokenFamily = crypto.randomUUID();

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          passwordHash,
          accountType: input.accountType,
          activeRole: input.accountType,
          status: 'ACTIVE',
          city: input.city,
          address: input.area,
          preferredLanguage: input.preferredLanguage
        }
      });

      if (input.accountType === 'CUSTOMER') {
        await tx.customerProfile.create({
          data: {
            userId: createdUser.id,
            preferredCity: input.city
          }
        });
      } else {
        const worker = await tx.workerProfile.create({
          data: {
            userId: createdUser.id,
            availability: 'AVAILABLE',
            verificationStatus: 'NOT_SUBMITTED'
          }
        });
        await tx.workerWallet.create({
          data: { workerId: worker.id }
        });
      }

      return createdUser;
    });

    const accessToken = signMobileAccessToken({
      sub: user.id,
      sessionId,
      activeRole: input.accountType
    });
    const refreshToken = signMobileRefreshToken({
      sub: user.id,
      sessionId,
      tokenFamily
    });

    await prisma.mobileSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        tokenFamily,
        deviceName: input.deviceName ?? 'Android/iOS Device',
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      }
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: input.accountType,
      action: 'MOBILE_USER_REGISTERED',
      resourceType: 'User',
      resourceId: user.id,
      correlationId: req.requestId,
      ipAddress: req.ip
    });

    sendSuccess(
      res,
      {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          accountType: user.accountType,
          activeRole: user.activeRole,
          preferredLanguage: user.preferredLanguage,
          city: user.city
        }
      },
      201
    );
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof loginSchema>;
    const normalizedPhone = normalizePakPhone(input.identifier);
    const identifierEmail = input.identifier.toLowerCase();

    const user = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { email: identifierEmail },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
          { phone: input.identifier }
        ]
      },
      include: {
        customerProfile: { select: { id: true } },
        workerProfile: { select: { id: true, verificationStatus: true } }
      }
    });

    if (!user || user.accountType === 'ADMIN') {
      throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      await prisma.loginAttempt.create({
        data: {
          userId: user.id,
          email: user.email,
          success: false,
          ipAddress: req.ip,
          reason: 'INVALID_PASSWORD'
        }
      });
      throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenError('Your account has been suspended or restricted. Please contact support.');
    }

    const activeRole = user.activeRole ?? user.accountType;
    const sessionId = crypto.randomUUID();
    const tokenFamily = crypto.randomUUID();
    const accessToken = signMobileAccessToken({ sub: user.id, sessionId, activeRole });
    const refreshToken = signMobileRefreshToken({ sub: user.id, sessionId, tokenFamily });

    await prisma.$transaction([
      prisma.mobileSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          refreshTokenHash: hashToken(refreshToken),
          tokenFamily,
          deviceName: input.deviceName,
          fcmToken: input.fcmToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      }),
      prisma.user.update({
        where: { id: user.id },
        data: {
          lastLoginAt: new Date(),
          ...(input.fcmToken ? { fcmToken: input.fcmToken } : {})
        }
      })
    ]);

    sendSuccess(res, {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        accountType: user.accountType,
        activeRole,
        preferredLanguage: user.preferredLanguage,
        city: user.city,
        hasCustomerProfile: Boolean(user.customerProfile),
        hasWorkerProfile: Boolean(user.workerProfile),
        workerVerificationStatus: user.workerProfile?.verificationStatus ?? null
      }
    });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/refresh', authRateLimiter, validate({ body: refreshSchema }), async (req, res, next) => {
  try {
    const { refreshToken } = req.body as z.infer<typeof refreshSchema>;
    let decoded;
    try {
      decoded = verifyMobileRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const session = await prisma.mobileSession.findUnique({
      where: { id: decoded.sessionId },
      include: { user: true }
    });

    if (!session || session.revokedAt !== null || session.refreshTokenHash !== hashToken(refreshToken)) {
      if (session) {
        await prisma.mobileSession.updateMany({
          where: { tokenFamily: session.tokenFamily, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }
      throw new UnauthorizedError('Session revoked or refresh token mismatch');
    }

    if (session.expiresAt <= new Date() || session.user.status !== 'ACTIVE' || session.user.deletedAt !== null) {
      throw new UnauthorizedError('Session expired or user inactive');
    }

    const activeRole = session.user.activeRole ?? session.user.accountType;
    const nextRefresh = signMobileRefreshToken({
      sub: session.userId,
      sessionId: session.id,
      tokenFamily: session.tokenFamily
    });
    const nextAccess = signMobileAccessToken({
      sub: session.userId,
      sessionId: session.id,
      activeRole
    });

    await prisma.mobileSession.update({
      where: { id: session.id },
      data: { refreshTokenHash: hashToken(nextRefresh) }
    });

    sendSuccess(res, { accessToken: nextAccess, refreshToken: nextRefresh });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/logout', requireMobileAuth, async (req, res, next) => {
  try {
    const { sessionId, userId } = req.mobileUser!;
    await prisma.$transaction([
      prisma.mobileSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: new Date() }
      }),
      prisma.deviceToken.updateMany({
        where: { userId, sessionId, isActive: true },
        data: { isActive: false }
      })
    ]);
    sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/forgot-password', authRateLimiter, validate({ body: forgotSchema }), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { email: req.body.email } });
    if (user && user.deletedAt === null && user.accountType !== 'ADMIN') {
      const rawToken = generateRandomToken(24);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000)
        }
      });
      await sendEmail({
        to: user.email,
        subject: 'Pak-Labour — Password Reset Request',
        text: `Hello ${user.fullName},\n\nUse the following reset code within 30 minutes to reset your Pak-Labour password:\n\n${rawToken}\n\nIf you did not request this, you can safely ignore this email.`
      });
    }
    sendSuccess(res, {
      message: 'If an account exists for that email, password reset instructions were generated.'
    });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/reset-password', authRateLimiter, validate({ body: resetSchema }), async (req, res, next) => {
  try {
    const { token, newPassword } = req.body as z.infer<typeof resetSchema>;
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) }
    });
    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw new ValidationError('Invalid or expired password reset token');
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.mobileSession.updateMany({ where: { userId: record.userId }, data: { revokedAt: new Date() } })
    ]);
    sendSuccess(res, { reset: true });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.get('/me', requireMobileAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.mobileUser!.userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        accountType: true,
        activeRole: true,
        status: true,
        avatarUrl: true,
        city: true,
        province: true,
        address: true,
        preferredLanguage: true,
        customerProfile: true,
        workerProfile: {
          include: {
            skills: { include: { skill: true } }
          }
        }
      }
    });
    sendSuccess(res, user);
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.patch('/me', requireMobileAuth, validate({ body: updateMeSchema }), async (req, res, next) => {
  try {
    const updated = await prisma.user.update({
      where: { id: req.mobileUser!.userId },
      data: req.body,
      select: {
        id: true,
        fullName: true,
        city: true,
        province: true,
        address: true,
        avatarUrl: true,
        preferredLanguage: true
      }
    });
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.post('/switch-role', requireMobileAuth, validate({ body: switchRoleSchema }), async (req, res, next) => {
  try {
    const { targetRole } = req.body as z.infer<typeof switchRoleSchema>;
    const userId = req.mobileUser!.userId;

    await prisma.$transaction(async (tx) => {
      if (targetRole === 'CUSTOMER') {
        await tx.customerProfile.upsert({
          where: { userId },
          update: {},
          create: { userId }
        });
      } else {
        const wp = await tx.workerProfile.upsert({
          where: { userId },
          update: {},
          create: { userId, availability: 'AVAILABLE', verificationStatus: 'NOT_SUBMITTED' }
        });
        await tx.workerWallet.upsert({
          where: { workerId: wp.id },
          update: {},
          create: { workerId: wp.id }
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { activeRole: targetRole }
      });
    });

    const accessToken = signMobileAccessToken({
      sub: userId,
      sessionId: req.mobileUser!.sessionId,
      activeRole: targetRole
    });

    sendSuccess(res, { activeRole: targetRole, accessToken });
  } catch (err) {
    next(err);
  }
});

mobileAuthRouter.delete('/account', requireMobileAuth, async (req, res, next) => {
  try {
    const { userId, customerProfileId, workerProfileId } = req.mobileUser!;

    const activeOrders = await prisma.project.count({
      where: {
        status: { in: ['IN_PROGRESS', 'PENDING_COMPLETION', 'DISPUTED'] },
        OR: [
          ...(customerProfileId ? [{ customerId: customerProfileId }] : []),
          ...(workerProfileId ? [{ workerId: workerProfileId }] : [])
        ]
      }
    });
    if (activeOrders > 0) {
      throw new ConflictError(
        'Cannot delete your account while you have active or disputed orders. Complete or resolve them first.'
      );
    }

    const tombstoneEmail = `deleted+${userId}@deleted.paklabour.local`;
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          status: 'DEACTIVATED',
          deletedAt: new Date(),
          fullName: 'Deleted User',
          email: tombstoneEmail,
          phone: null,
          address: null,
          avatarUrl: null,
          fcmToken: null
        }
      }),
      prisma.mobileSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() }
      }),
      prisma.deviceToken.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false }
      })
    ]);
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});
