import { Router } from 'express';
import { Prisma, VerificationStatus, WorkerAvailability } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const workersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
  availability: z.nativeEnum(WorkerAvailability).optional(),
  city: z.string().trim().optional()
});

const rejectSchema = z.object({
  reason: z.string().trim().min(5, 'Rejection reason is required').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const workersRouter = Router();
workersRouter.use(requireAuth);

workersRouter.get(
  '/',
  requirePermission('workers.view'),
  validate({ query: workersQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof workersQuerySchema>;
      const where: Prisma.WorkerProfileWhereInput = {
        ...(q.verificationStatus ? { verificationStatus: q.verificationStatus } : {}),
        ...(q.availability ? { availability: q.availability } : {}),
        user: {
          deletedAt: null,
          ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
          ...(q.search
            ? {
                OR: [
                  { fullName: { contains: q.search, mode: 'insensitive' } },
                  { email: { contains: q.search, mode: 'insensitive' } }
                ]
              }
            : {})
        }
      };

      const [total, workers] = await Promise.all([
        prisma.workerProfile.count({ where }),
        prisma.workerProfile.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: [{ averageRating: 'desc' }, { createdAt: 'desc' }],
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                avatarUrl: true,
                city: true,
                province: true,
                status: true
              }
            },
            skills: { include: { skill: { select: { id: true, name: true } } } }
          }
        })
      ]);

      sendSuccess(res, workers, 200, {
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

workersRouter.get('/verifications', requirePermission('workers.view'), async (_req, res, next) => {
  try {
    const items = await prisma.workerVerification.findMany({
      orderBy: [{ submittedAt: 'desc' }],
      take: 100,
      include: {
        worker: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, city: true }
            }
          }
        }
      }
    });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

workersRouter.get(
  '/:id',
  requirePermission('workers.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const worker = await prisma.workerProfile.findFirst({
        where: { OR: [{ id }, { userId: id }] },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              avatarUrl: true,
              city: true,
              province: true,
              status: true,
              createdAt: true,
              lastLoginAt: true
            }
          },
          skills: { include: { skill: { include: { category: true } } } },
          verifications: { orderBy: { submittedAt: 'desc' } },
          bids: {
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: { job: { select: { id: true, title: true, status: true } } }
          },
          projects: {
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: { job: { select: { title: true } } }
          },
          reviews: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: {
              sentiment: true,
              customer: { select: { user: { select: { fullName: true } } } }
            }
          }
        }
      });

      if (!worker) throw new NotFoundError('Worker profile not found');
      sendSuccess(res, worker);
    } catch (err) {
      next(err);
    }
  }
);

workersRouter.post(
  '/:id/verify',
  requirePermission('workers.verify'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const worker = await prisma.workerProfile.findUnique({ where: { id } });
      if (!worker) throw new NotFoundError('Worker profile not found');

      await prisma.$transaction(async (tx) => {
        await tx.workerProfile.update({
          where: { id },
          data: { verificationStatus: 'VERIFIED' }
        });
        await tx.workerVerification.updateMany({
          where: { workerId: id, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
          data: { status: 'VERIFIED', reviewedById: req.admin!.userId, reviewedAt: new Date() }
        });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'WorkerProfile',
            targetId: id,
            action: 'WORKER_VERIFIED',
            reason: 'Verification documents approved',
            previousData: { verificationStatus: worker.verificationStatus },
            newData: { verificationStatus: 'VERIFIED' }
          }
        });
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'WORKER_VERIFIED',
        resourceType: 'WorkerProfile',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });

      sendSuccess(res, { id, verificationStatus: 'VERIFIED' });
    } catch (err) {
      next(err);
    }
  }
);

workersRouter.post(
  '/:id/reject-verification',
  requirePermission('workers.verify'),
  validate({ params: idParamSchema, body: rejectSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const worker = await prisma.workerProfile.findUnique({ where: { id } });
      if (!worker) throw new NotFoundError('Worker profile not found');

      await prisma.$transaction(async (tx) => {
        await tx.workerProfile.update({
          where: { id },
          data: { verificationStatus: 'REJECTED' }
        });
        await tx.workerVerification.updateMany({
          where: { workerId: id, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
          data: {
            status: 'REJECTED',
            reviewedById: req.admin!.userId,
            rejectionReason: req.body.reason,
            reviewedAt: new Date()
          }
        });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'WorkerProfile',
            targetId: id,
            action: 'WORKER_VERIFICATION_REJECTED',
            reason: req.body.reason,
            previousData: { verificationStatus: worker.verificationStatus },
            newData: { verificationStatus: 'REJECTED' }
          }
        });
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'WORKER_VERIFICATION_REJECTED',
        resourceType: 'WorkerProfile',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { reason: req.body.reason }
      });

      sendSuccess(res, { id, verificationStatus: 'REJECTED' });
    } catch (err) {
      next(err);
    }
  }
);
