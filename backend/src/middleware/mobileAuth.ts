import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { UnauthorizedError } from '../utils/errors';
import { verifyMobileAccessToken } from '../utils/jwt';

export async function requireMobileAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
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
      payload = verifyMobileAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_TOKEN');
    }

    const session = await prisma.mobileSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            customerProfile: { select: { id: true } },
            workerProfile: { select: { id: true } }
          }
        }
      }
    });

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      throw new UnauthorizedError('Session is expired or revoked', 'SESSION_REVOKED');
    }

    const user = session.user;
    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedError('User account is inactive or suspended', 'ACCOUNT_INACTIVE');
    }

    req.mobileUser = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      sessionId: session.id,
      accountType: user.accountType,
      activeRole: user.activeRole ?? user.accountType,
      customerProfileId: user.customerProfile?.id ?? null,
      workerProfileId: user.workerProfile?.id ?? null
    };

    next();
  } catch (err) {
    next(err);
  }
}
