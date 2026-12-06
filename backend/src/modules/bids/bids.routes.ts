import { Router } from 'express';
import { BidStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const bidsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(BidStatus).optional(),
  search: z.string().trim().optional()
});

const interveneSchema = z.object({
  status: z.enum(['REJECTED', 'EXPIRED', 'WITHDRAWN']),
  reason: z.string().trim().min(10, 'Detailed reason is required for bid intervention').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const bidsRouter = Router();
bidsRouter.use(requireAuth);

bidsRouter.get(
  '/',
  requirePermission('bids.view'),
  validate({ query: bidsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof bidsQuerySchema>;
      const where: Prisma.BidWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.search
          ? {
              OR: [
                { job: { title: { contains: q.search, mode: 'insensitive' } } },
                { worker: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } }
              ]
            }
          : {})
      };

      const [total, bids] = await Promise.all([
        prisma.bid.count({ where }),
        prisma.bid.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            job: {
              select: {
                id: true,
                title: true,
                customer: { select: { user: { select: { fullName: true } } } }
              }
            },
            worker: {
              select: { id: true, averageRating: true, user: { select: { fullName: true } } }
            }
          }
        })
      ]);

      sendSuccess(res, bids, 200, {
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

bidsRouter.get(
  '/:id',
  requirePermission('bids.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const bid = await prisma.bid.findUnique({
        where: { id: String(req.params.id) },
        include: {
          job: { include: { customer: { include: { user: { select: { id: true, fullName: true, email: true } } } } } },
          worker: { include: { user: { select: { id: true, fullName: true, email: true } } } }
        }
      });
      if (!bid) throw new NotFoundError('Bid not found');
      sendSuccess(res, bid);
    } catch (err) {
      next(err);
    }
  }
);

bidsRouter.post(
  '/:id/intervene',
  requirePermission('bids.intervene'),
  validate({ params: idParamSchema, body: interveneSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const { status, reason } = req.body as z.infer<typeof interveneSchema>;
      const bid = await prisma.bid.findUnique({ where: { id } });
      if (!bid) throw new NotFoundError('Bid not found');

      const updated = await prisma.$transaction(async (tx) => {
        const b = await tx.bid.update({ where: { id }, data: { status } });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'Bid',
            targetId: id,
            action: 'BID_INTERVENTION',
            reason,
            previousData: { status: bid.status },
            newData: { status }
          }
        });
        return b;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'BID_INTERVENTION',
        resourceType: 'Bid',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { reason, newStatus: status }
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
