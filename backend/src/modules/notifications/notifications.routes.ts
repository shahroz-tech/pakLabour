import { Router } from 'express';
import { DeliveryStatus, NotificationChannel, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const notificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  channel: z.nativeEnum(NotificationChannel).optional(),
  deliveryStatus: z.nativeEnum(DeliveryStatus).optional(),
  search: z.string().trim().optional()
});

const broadcastSchema = z.object({
  audience: z.enum(['ALL', 'CUSTOMERS', 'WORKERS']),
  channel: z.nativeEnum(NotificationChannel).default('IN_APP'),
  type: z.string().trim().min(2).max(60).default('PLATFORM_ANNOUNCEMENT'),
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(5).max(1500)
});

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  requirePermission('notifications.view'),
  validate({ query: notificationsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof notificationsQuerySchema>;
      const where: Prisma.NotificationWhereInput = {
        ...(q.channel ? { channel: q.channel } : {}),
        ...(q.deliveryStatus ? { deliveryStatus: q.deliveryStatus } : {}),
        ...(q.search
          ? {
              OR: [
                { title: { contains: q.search, mode: 'insensitive' } },
                { body: { contains: q.search, mode: 'insensitive' } }
              ]
            }
          : {})
      };

      const [total, items, failedCount, sentCount] = await Promise.all([
        prisma.notification.count({ where }),
        prisma.notification.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: { user: { select: { id: true, fullName: true, accountType: true } } }
        }),
        prisma.notification.count({ where: { deliveryStatus: 'FAILED' } }),
        prisma.notification.count({ where: { deliveryStatus: 'SENT' } })
      ]);

      sendSuccess(res, items, 200, {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.limit)),
        failedCount,
        sentCount
      });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.post(
  '/broadcast',
  requirePermission('notifications.send'),
  validate({ body: broadcastSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof broadcastSchema>;

      const userWhere: Prisma.UserWhereInput = {
        deletedAt: null,
        status: 'ACTIVE',
        ...(input.audience === 'CUSTOMERS'
          ? { accountType: 'CUSTOMER' }
          : input.audience === 'WORKERS'
            ? { accountType: 'WORKER' }
            : { accountType: { in: ['CUSTOMER', 'WORKER'] } })
      };

      const recipients = await prisma.user.findMany({
        where: userWhere,
        select: { id: true },
        take: 5000
      });

      if (recipients.length > 0) {
        await prisma.notification.createMany({
          data: recipients.map((r) => ({
            userId: r.id,
            type: input.type,
            channel: input.channel,
            title: input.title,
            body: input.body,
            deliveryStatus: input.channel === 'IN_APP' ? 'SENT' : 'QUEUED',
            sentAt: input.channel === 'IN_APP' ? new Date() : null
          }))
        });
      }

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'NOTIFICATION_BROADCAST_SENT',
        resourceType: 'Notification',
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: {
          audience: input.audience,
          channel: input.channel,
          recipientCount: recipients.length,
          title: input.title
        }
      });

      sendSuccess(res, { queuedCount: recipients.length }, 201);
    } catch (err) {
      next(err);
    }
  }
);
