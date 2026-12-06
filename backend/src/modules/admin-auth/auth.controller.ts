import { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import {
  completePasswordReset,
  listAdminSessions,
  loginAdmin,
  logoutAdminSession,
  refreshAdminSession,
  requestPasswordReset,
  revokeAdminSession
} from './auth.service';

const REFRESH_COOKIE_NAME = 'paklabour_admin_refresh';

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/admin/auth',
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/admin/auth'
  });
}

export async function loginController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password, mfaCode } = req.body;
    const result = await loginAdmin(email, password, mfaCode, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
      correlationId: req.requestId
    });

    setRefreshCookie(res, result.refreshToken);
    sendSuccess(res, {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      user: result.user
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken =
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined) ??
      (req.body?.refreshToken as string | undefined);

    if (!rawToken) {
      throw new UnauthorizedError('Refresh token is missing', 'MISSING_REFRESH_TOKEN');
    }

    const result = await refreshAdminSession(rawToken, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
      correlationId: req.requestId
    });

    setRefreshCookie(res, result.refreshToken);
    sendSuccess(res, {
      accessToken: result.accessToken,
      user: result.user
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
}

export async function logoutController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) {
      throw new UnauthorizedError();
    }
    await logoutAdminSession(req.admin.userId, req.admin.sessionId, req.admin.roleSlug, {
      ipAddress: req.ip,
      correlationId: req.requestId
    });
    clearRefreshCookie(res);
    sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await requestPasswordReset(req.body.email, {
      ipAddress: req.ip,
      correlationId: req.requestId
    });
    sendSuccess(res, {
      message: 'If an administrator account exists for that email, reset instructions have been generated.',
      ...result
    });
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await completePasswordReset(req.body.token, req.body.newPassword, {
      ipAddress: req.ip,
      correlationId: req.requestId
    });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) {
      throw new UnauthorizedError();
    }
    const user = await prisma.user.findUnique({
      where: { id: req.admin.userId },
      include: { adminProfile: true }
    });
    sendSuccess(res, {
      id: req.admin.userId,
      fullName: req.admin.fullName,
      email: req.admin.email,
      avatarUrl: user?.avatarUrl ?? null,
      department: user?.adminProfile?.department ?? null,
      mfaEnabled: user?.adminProfile?.mfaEnabled ?? false,
      lastLoginAt: user?.lastLoginAt ?? null,
      sessionId: req.admin.sessionId,
      role: {
        id: req.admin.roleId,
        name: req.admin.roleName,
        slug: req.admin.roleSlug
      },
      permissions: req.admin.permissions
    });
  } catch (err) {
    next(err);
  }
}

export async function listSessionsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.admin) {
      throw new UnauthorizedError();
    }
    const sessions = await listAdminSessions(req.admin.userId, req.admin.sessionId);
    sendSuccess(res, sessions);
  } catch (err) {
    next(err);
  }
}

export async function revokeSessionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.admin) {
      throw new UnauthorizedError();
    }
    const result = await revokeAdminSession(
      req.admin.userId,
      String(req.params.sessionId),
      req.admin.roleSlug,
      {
        ipAddress: req.ip,
        correlationId: req.requestId
      }
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
