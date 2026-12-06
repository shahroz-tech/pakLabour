import { Router } from 'express';
import { ModerationStatus, Prisma, SentimentLabel } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const reviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  sentiment: z.nativeEnum(SentimentLabel).optional(),
  moderationStatus: z.nativeEnum(ModerationStatus).optional(),
  search: z.string().trim().optional()
});

const moderateReviewSchema = z.object({
  action: z.enum(['HIDE', 'RESTORE', 'FLAG']),
  reason: z.string().trim().min(5, 'Moderation reason is required').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const reviewsRouter = Router();
reviewsRouter.use(requireAuth);

reviewsRouter.get('/analytics', requirePermission('reviews.view'), async (_req, res, next) => {
  try {
    const [totalReviews, avgAgg, byRating, bySentiment] = await Promise.all([
      prisma.review.count(),
      prisma.review.aggregate({ _avg: { rating: true } }),
      prisma.review.groupBy({ by: ['rating'], _count: { _all: true } }),
      prisma.sentimentAnalysis.groupBy({ by: ['label'], _count: { _all: true } })
    ]);

    sendSuccess(res, {
      totalReviews,
      averageRating: Number((avgAgg._avg.rating ?? 0).toFixed(2)),
      ratingDistribution: byRating.map((r) => ({ rating: r.rating, count: r._count._all })),
      sentimentDistribution: bySentiment.map((s) => ({
        label: s.label ?? 'PENDING',
        count: s._count._all
      }))
    });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.get(
  '/',
  requirePermission('reviews.view'),
  validate({ query: reviewsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof reviewsQuerySchema>;
      const where: Prisma.ReviewWhereInput = {
        ...(q.rating ? { rating: q.rating } : {}),
        ...(q.moderationStatus ? { moderationStatus: q.moderationStatus } : {}),
        ...(q.sentiment ? { sentiment: { is: { label: q.sentiment } } } : {}),
        ...(q.search ? { comment: { contains: q.search, mode: 'insensitive' } } : {})
      };

      const [total, items] = await Promise.all([
        prisma.review.count({ where }),
        prisma.review.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            customer: { select: { user: { select: { id: true, fullName: true } } } },
            worker: { select: { user: { select: { id: true, fullName: true } } } },
            project: { select: { id: true, job: { select: { title: true } } } },
            sentiment: true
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

reviewsRouter.post(
  '/:id/moderate',
  requirePermission('reviews.moderate'),
  validate({ params: idParamSchema, body: moderateReviewSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const { action, reason } = req.body as z.infer<typeof moderateReviewSchema>;
      const review = await prisma.review.findUnique({ where: { id } });
      if (!review) throw new NotFoundError('Review not found');

      const nextStatus: ModerationStatus =
        action === 'HIDE' ? 'HIDDEN' : action === 'FLAG' ? 'FLAGGED' : 'APPROVED';

      const updated = await prisma.$transaction(async (tx) => {
        const r = await tx.review.update({
          where: { id },
          data: { moderationStatus: nextStatus }
        });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'Review',
            targetId: id,
            action: `REVIEW_${action}`,
            reason,
            previousData: { moderationStatus: review.moderationStatus },
            newData: { moderationStatus: nextStatus }
          }
        });
        return r;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: `REVIEW_${action}`,
        resourceType: 'Review',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { reason }
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
