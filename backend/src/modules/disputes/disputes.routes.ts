import { Router } from 'express';
import { DisputeType, Prisma, ReportStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const disputesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(ReportStatus).optional(),
  type: z.nativeEnum(DisputeType).optional()
});

const updateDisputeSchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  assignedAdminId: z.string().nullable().optional(),
  resolutionSummary: z.string().trim().max(1500).optional()
});

const addNoteSchema = z.object({
  note: z.string().trim().min(3).max(1000)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const disputesRouter = Router();
disputesRouter.use(requireAuth);

disputesRouter.get(
  '/',
  requirePermission('disputes.view'),
  validate({ query: disputesQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof disputesQuerySchema>;
      const where: Prisma.DisputeWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.type ? { type: q.type } : {})
      };

      const [total, items] = await Promise.all([
        prisma.dispute.count({ where }),
        prisma.dispute.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            project: {
              select: {
                id: true,
                agreedAmountPkr: true,
                job: { select: { title: true } }
              }
            },
            notes: { orderBy: { createdAt: 'desc' }, take: 3 }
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

disputesRouter.patch(
  '/:id',
  requirePermission('disputes.manage'),
  validate({ params: idParamSchema, body: updateDisputeSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.dispute.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Dispute not found');

      const updated = await prisma.dispute.update({
        where: { id },
        data: req.body
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'DISPUTE_UPDATED',
        resourceType: 'Dispute',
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

disputesRouter.post(
  '/:id/notes',
  requirePermission('disputes.manage'),
  validate({ params: idParamSchema, body: addNoteSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.dispute.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Dispute not found');

      const note = await prisma.disputeNote.create({
        data: {
          disputeId: id,
          authorId: req.admin.userId,
          note: req.body.note
        }
      });

      sendSuccess(res, note, 201);
    } catch (err) {
      next(err);
    }
  }
);
