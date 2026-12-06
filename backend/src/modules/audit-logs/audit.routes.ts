import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().trim().optional(),
  resourceType: z.string().trim().optional(),
  actorId: z.string().trim().optional()
});

export const auditLogsRouter = Router();

auditLogsRouter.use(requireAuth);

auditLogsRouter.get(
  '/',
  requirePermission('audit_logs.view'),
  validate({ query: auditQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as {
        page: number;
        limit: number;
        action?: string;
        resourceType?: string;
        actorId?: string;
      };

      const where: Prisma.AuditLogWhereInput = {
        ...(q.action ? { action: { contains: q.action, mode: 'insensitive' } } : {}),
        ...(q.resourceType ? { resourceType: q.resourceType } : {}),
        ...(q.actorId ? { actorId: q.actorId } : {})
      };

      const [total, items] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            actor: {
              select: { id: true, fullName: true, email: true }
            }
          }
        })
      ]);

      sendSuccess(res, items, 200, {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.limit))
      });
    } catch (err) {
      next(err);
    }
  }
);

auditLogsRouter.get('/security-alerts', requirePermission('audit_logs.view'), async (_req, res, next) => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [failedLogins24h, tokenReuseEvents] = await Promise.all([
      prisma.loginAttempt.count({
        where: { success: false, createdAt: { gte: since } }
      }),
      prisma.auditLog.findMany({
        where: {
          action: { in: ['AUTH_REFRESH_REUSE_DETECTED', 'AUTH_LOGIN_FAILED'] },
          createdAt: { gte: since }
        },
        orderBy: { createdAt: 'desc' },
        take: 25
      })
    ]);

    sendSuccess(res, {
      windowHours: 24,
      failedLoginsCount: failedLogins24h,
      recentSecurityEvents: tokenReuseEvents
    });
  } catch (err) {
    next(err);
  }
});
