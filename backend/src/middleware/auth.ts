import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../utils/jwt';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Access token is empty');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_TOKEN');
    }

    const session = await prisma.adminSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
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
        }
      }
    });

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      throw new UnauthorizedError('Session is expired or revoked', 'SESSION_REVOKED');
    }

    const user = session.user;
    if (
      !user ||
      user.deletedAt !== null ||
      user.accountType !== 'ADMIN' ||
      user.status !== 'ACTIVE' ||
      !user.adminProfile ||
      !user.adminProfile.isActive
    ) {
      throw new UnauthorizedError('Administrator account is inactive or unauthorized', 'ACCOUNT_INACTIVE');
    }

    const role = user.adminProfile.role;
    req.admin = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      sessionId: session.id,
      roleId: role.id,
      roleSlug: role.slug,
      roleName: role.name,
      permissions: role.permissions.map((rp) => rp.permission.key)
    };

    next();
  } catch (err) {
    next(err);
  }
}
