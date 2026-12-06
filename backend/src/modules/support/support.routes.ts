import { Router } from 'express';
import { PriorityLevel, Prisma, TicketStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const ticketsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(TicketStatus).optional(),
  priority: z.nativeEnum(PriorityLevel).optional()
});

const updateTicketSchema = z.object({
  status: z.nativeEnum(TicketStatus).optional(),
  priority: z.nativeEnum(PriorityLevel).optional(),
  assignedAdminId: z.string().nullable().optional()
});

const replySchema = z.object({
  body: z.string().trim().min(2).max(2000),
  isInternal: z.boolean().default(false)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const supportRouter = Router();
supportRouter.use(requireAuth);

supportRouter.get(
  '/tickets',
  requirePermission('support.view'),
  validate({ query: ticketsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof ticketsQuerySchema>;
      const where: Prisma.SupportTicketWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.priority ? { priority: q.priority } : {})
      };

      const [total, items] = await Promise.all([
        prisma.supportTicket.count({ where }),
        prisma.supportTicket.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            requester: { select: { id: true, fullName: true, email: true } },
            assignedAdmin: { select: { id: true, fullName: true } },
            _count: { select: { messages: true } }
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

supportRouter.get(
  '/tickets/:id',
  requirePermission('support.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const ticket = await prisma.supportTicket.findUnique({
        where: { id: String(req.params.id) },
        include: {
          requester: { select: { id: true, fullName: true, email: true } },
          assignedAdmin: { select: { id: true, fullName: true } },
          messages: {
            orderBy: { createdAt: 'asc' },
            include: { author: { select: { id: true, fullName: true } } }
          }
        }
      });
      if (!ticket) throw new NotFoundError('Support ticket not found');
      sendSuccess(res, ticket);
    } catch (err) {
      next(err);
    }
  }
);

supportRouter.patch(
  '/tickets/:id',
  requirePermission('support.manage'),
  validate({ params: idParamSchema, body: updateTicketSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.supportTicket.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Support ticket not found');

      const data = req.body as z.infer<typeof updateTicketSchema>;
      const updated = await prisma.supportTicket.update({
        where: { id },
        data: {
          ...data,
          ...(data.status === 'RESOLVED' ? { resolvedAt: new Date() } : {})
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SUPPORT_TICKET_UPDATED',
        resourceType: 'SupportTicket',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: data
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

supportRouter.post(
  '/tickets/:id/replies',
  requirePermission('support.manage'),
  validate({ params: idParamSchema, body: replySchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const ticket = await prisma.supportTicket.findUnique({ where: { id } });
      if (!ticket) throw new NotFoundError('Support ticket not found');

      const { body, isInternal } = req.body as z.infer<typeof replySchema>;
      const message = await prisma.$transaction(async (tx) => {
        const msg = await tx.ticketMessage.create({
          data: {
            ticketId: id,
            authorId: req.admin!.userId,
            body,
            isInternal
          }
        });
        if (!isInternal && !ticket.firstResponseAt) {
          await tx.supportTicket.update({
            where: { id },
            data: { firstResponseAt: new Date(), status: 'IN_PROGRESS' }
          });
        }
        return msg;
      });

      sendSuccess(res, message, 201);
    } catch (err) {
      next(err);
    }
  }
);
