import { Router } from 'express';
import { JobStatus, ModerationStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const jobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  categoryId: z.string().optional(),
  city: z.string().trim().optional(),
  status: z.nativeEnum(JobStatus).optional(),
  moderationStatus: z.nativeEnum(ModerationStatus).optional()
});

const moderateJobSchema = z.object({
  action: z.enum(['APPROVE', 'FLAG', 'HIDE', 'REMOVE', 'RESTORE', 'CLOSE']),
  reason: z.string().trim().min(5, 'Moderation reason is required').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const jobsRouter = Router();
jobsRouter.use(requireAuth);

jobsRouter.get(
  '/',
  requirePermission('jobs.view'),
  validate({ query: jobsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof jobsQuerySchema>;
      const where: Prisma.JobWhereInput = {
        deletedAt: null,
        ...(q.categoryId ? { categoryId: q.categoryId } : {}),
        ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.moderationStatus ? { moderationStatus: q.moderationStatus } : {}),
        ...(q.search
          ? {
              OR: [
                { title: { contains: q.search, mode: 'insensitive' } },
                { description: { contains: q.search, mode: 'insensitive' } }
              ]
            }
          : {})
      };

      const [total, jobs] = await Promise.all([
        prisma.job.count({ where }),
        prisma.job.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            category: { select: { id: true, name: true } },
            customer: { select: { id: true, user: { select: { id: true, fullName: true } } } },
            _count: { select: { bids: true } }
          }
        })
      ]);

      sendSuccess(res, jobs, 200, {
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

jobsRouter.get(
  '/:id',
  requirePermission('jobs.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const job = await prisma.job.findFirst({
        where: { id, deletedAt: null },
        include: {
          category: true,
          customer: {
            include: { user: { select: { id: true, fullName: true, email: true, city: true } } }
          },
          skills: { include: { skill: true } },
          bids: {
            orderBy: { createdAt: 'desc' },
            include: {
              worker: { select: { id: true, averageRating: true, user: { select: { fullName: true } } } }
            }
          },
          project: {
            include: {
              worker: { select: { id: true, user: { select: { fullName: true } } } },
              reviews: true
            }
          }
        }
      });

      if (!job) throw new NotFoundError('Job not found');

      const moderationHistory = await prisma.moderationRecord.findMany({
        where: { targetType: 'Job', targetId: id },
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { fullName: true } } }
      });

      sendSuccess(res, { ...job, moderationHistory });
    } catch (err) {
      next(err);
    }
  }
);

jobsRouter.post(
  '/:id/moderate',
  requirePermission('jobs.moderate'),
  validate({ params: idParamSchema, body: moderateJobSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const { action, reason } = req.body as z.infer<typeof moderateJobSchema>;

      const job = await prisma.job.findFirst({ where: { id, deletedAt: null } });
      if (!job) throw new NotFoundError('Job not found');

      let nextModeration: ModerationStatus = job.moderationStatus;
      let nextStatus: JobStatus = job.status;

      if (action === 'APPROVE' || action === 'RESTORE') nextModeration = 'APPROVED';
      if (action === 'FLAG') nextModeration = 'FLAGGED';
      if (action === 'HIDE') nextModeration = 'HIDDEN';
      if (action === 'REMOVE') nextModeration = 'REMOVED';
      if (action === 'CLOSE') nextStatus = 'CLOSED';

      const updated = await prisma.$transaction(async (tx) => {
        const j = await tx.job.update({
          where: { id },
          data: { moderationStatus: nextModeration, status: nextStatus }
        });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'Job',
            targetId: id,
            action: `JOB_${action}`,
            reason,
            previousData: { moderationStatus: job.moderationStatus, status: job.status },
            newData: { moderationStatus: nextModeration, status: nextStatus }
          }
        });
        return j;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: `JOB_${action}`,
        resourceType: 'Job',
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
