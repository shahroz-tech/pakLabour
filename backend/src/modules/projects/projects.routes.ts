import { Router } from 'express';
import { Prisma, ProjectStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const projectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(ProjectStatus).optional(),
  overdueOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  search: z.string().trim().optional()
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(ProjectStatus),
  reason: z.string().trim().min(5, 'Reason is required for project status change').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

projectsRouter.get(
  '/',
  requireAnyPermission('projects.view', 'contracts.view'),
  validate({ query: projectsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof projectsQuerySchema>;
      const now = new Date();
      const where: Prisma.ProjectWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.overdueOnly
          ? {
              expectedEndDate: { lt: now },
              status: { in: ['AWAITING_START', 'IN_PROGRESS', 'PENDING_COMPLETION'] }
            }
          : {}),
        ...(q.search
          ? {
              OR: [
                { job: { title: { contains: q.search, mode: 'insensitive' } } },
                { customer: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } },
                { worker: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } }
              ]
            }
          : {})
      };

      const [total, projects] = await Promise.all([
        prisma.project.count({ where }),
        prisma.project.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            job: { select: { id: true, title: true, city: true } },
            customer: { select: { user: { select: { id: true, fullName: true } } } },
            worker: { select: { user: { select: { id: true, fullName: true } } } },
            _count: { select: { updates: true, disputes: true } }
          }
        })
      ]);

      const enriched = projects.map((p) => ({
        ...p,
        isOverdue:
          Boolean(p.expectedEndDate && p.expectedEndDate < now) &&
          ['AWAITING_START', 'IN_PROGRESS', 'PENDING_COMPLETION'].includes(p.status)
      }));

      sendSuccess(res, enriched, 200, {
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

projectsRouter.get(
  '/:id',
  requireAnyPermission('projects.view', 'contracts.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const project = await prisma.project.findUnique({
        where: { id: String(req.params.id) },
        include: {
          job: {
            include: {
              conversation: {
                include: {
                  messages: {
                    orderBy: { createdAt: 'asc' },
                    take: 50,
                    include: { sender: { select: { id: true, fullName: true } } }
                  }
                }
              }
            }
          },
          acceptedBid: true,
          customer: { include: { user: { select: { id: true, fullName: true, email: true } } } },
          worker: { include: { user: { select: { id: true, fullName: true, email: true } } } },
          updates: { orderBy: { createdAt: 'desc' } },
          payments: { orderBy: { createdAt: 'desc' } },
          reviews: true,
          disputes: true
        }
      });
      if (!project) throw new NotFoundError('Project not found');
      sendSuccess(res, project);
    } catch (err) {
      next(err);
    }
  }
);

projectsRouter.patch(
  '/:id/status',
  requirePermission('projects.manage'),
  validate({ params: idParamSchema, body: updateStatusSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const { status, reason } = req.body as z.infer<typeof updateStatusSchema>;
      const existing = await prisma.project.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Project not found');

      const updated = await prisma.$transaction(async (tx) => {
        const p = await tx.project.update({
          where: { id },
          data: {
            status,
            ...(status === 'COMPLETED' ? { completedAt: new Date() } : {})
          }
        });
        await tx.moderationRecord.create({
          data: {
            actorId: req.admin!.userId,
            targetType: 'Project',
            targetId: id,
            action: 'PROJECT_STATUS_UPDATED',
            reason,
            previousData: { status: existing.status },
            newData: { status }
          }
        });
        return p;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'PROJECT_STATUS_UPDATED',
        resourceType: 'Project',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { reason, previousStatus: existing.status, newStatus: status }
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
