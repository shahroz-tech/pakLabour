import { Router } from 'express';
import { PriorityLevel, Prisma, ReportStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const reportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(ReportStatus).optional(),
  priority: z.nativeEnum(PriorityLevel).optional()
});

const updateReportSchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  priority: z.nativeEnum(PriorityLevel).optional(),
  assignedAdminId: z.string().nullable().optional(),
  resolutionSummary: z.string().trim().max(1000).optional()
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

reportsRouter.get(
  '/',
  requirePermission('reports.view'),
  validate({ query: reportsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof reportsQuerySchema>;
      const where: Prisma.ReportWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.priority ? { priority: q.priority } : {})
      };

      const [total, items] = await Promise.all([
        prisma.report.count({ where }),
        prisma.report.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            reporter: { select: { id: true, fullName: true } },
            reportedUser: { select: { id: true, fullName: true } },
            assignedAdmin: { select: { id: true, fullName: true } }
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

reportsRouter.patch(
  '/:id',
  requirePermission('reports.manage'),
  validate({ params: idParamSchema, body: updateReportSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.report.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Report not found');

      const updated = await prisma.report.update({
        where: { id },
        data: req.body
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'REPORT_UPDATED',
        resourceType: 'Report',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: req.body
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
