import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';
import { createNotification } from '../notifications/notification.service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['UNPAID', 'PAYMENT_REPORTED', 'CONFIRMED', 'DISPUTED', 'CANCELLED']).optional(),
  method: z.enum(['JAZZCASH', 'EASYPAISA', 'RAAST', 'BANK_TRANSFER', 'CASH']).optional(),
  search: z.string().trim().optional()
});

const resolveDirectPaymentSchema = z.object({
  action: z.enum(['RESET_TO_UNPAID', 'MARK_CONFIRMED', 'CANCEL']),
  note: z.string().trim().min(3).max(500)
});

export const directPaymentsAdminRouter = Router();
directPaymentsAdminRouter.use(requireAuth);

directPaymentsAdminRouter.get(
  '/',
  requirePermission('payments.view'),
  validate({ query: listQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listQuerySchema>;
      const where: Prisma.DirectPaymentWhereInput = {};
      if (q.status) where.status = q.status;
      if (q.method) where.method = q.method;
      if (q.search) {
        where.OR = [
          { transactionRef: { contains: q.search, mode: 'insensitive' } },
          { project: { orderRef: { contains: q.search, mode: 'insensitive' } } },
          { project: { job: { title: { contains: q.search, mode: 'insensitive' } } } },
          { project: { customer: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } } },
          { project: { worker: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } } }
        ];
      }

      const [total, items] = await Promise.all([
        prisma.directPayment.count({ where }),
        prisma.directPayment.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            project: {
              select: {
                id: true,
                orderRef: true,
                agreedAmountPkr: true,
                paymentStatus: true,
                job: { select: { id: true, title: true } },
                customer: { select: { user: { select: { id: true, fullName: true, phone: true } } } },
                worker: { select: { user: { select: { id: true, fullName: true, phone: true } } } }
              }
            },
            milestone: { select: { id: true, title: true, sequenceNumber: true, status: true, paymentStatus: true } },
            paymentMethod: {
              select: { id: true, method: true, accountTitle: true, accountNumber: true, bankName: true, qrImageUrl: true }
            },
            auditLogs: { orderBy: { createdAt: 'asc' } }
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

directPaymentsAdminRouter.get('/summary', requirePermission('payments.view'), async (_req, res, next) => {
  try {
    const [reported, confirmed, disputed, cancelled, confirmedAgg] = await Promise.all([
      prisma.directPayment.count({ where: { status: 'PAYMENT_REPORTED' } }),
      prisma.directPayment.count({ where: { status: 'CONFIRMED' } }),
      prisma.directPayment.count({ where: { status: 'DISPUTED' } }),
      prisma.directPayment.count({ where: { status: 'CANCELLED' } }),
      prisma.directPayment.aggregate({
        where: { status: 'CONFIRMED' },
        _sum: { amountPkr: true }
      })
    ]);

    sendSuccess(res, {
      platformFeePercent: 0,
      mode: 'DIRECT_P2P',
      counts: { reported, confirmed, disputed, cancelled },
      totalConfirmedVolumePkr: Number(confirmedAgg._sum.amountPkr ?? 0)
    });
  } catch (err) {
    next(err);
  }
});

directPaymentsAdminRouter.get('/:id', requirePermission('payments.view'), async (req, res, next) => {
  try {
    const item = await prisma.directPayment.findUnique({
      where: { id: String(req.params.id) },
      include: {
        project: {
          include: {
            job: { select: { id: true, title: true } },
            customer: { select: { user: { select: { id: true, fullName: true, email: true, phone: true } } } },
            worker: { select: { user: { select: { id: true, fullName: true, email: true, phone: true } } } }
          }
        },
        milestone: true,
        paymentMethod: true,
        auditLogs: { orderBy: { createdAt: 'asc' } }
      }
    });
    if (!item) throw new NotFoundError('Direct payment not found');
    sendSuccess(res, item);
  } catch (err) {
    next(err);
  }
});

directPaymentsAdminRouter.post(
  '/:id/resolve',
  requirePermission('payments.manage'),
  validate({ body: resolveDirectPaymentSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof resolveDirectPaymentSchema>;

      const payment = await prisma.directPayment.findUnique({
        where: { id: String(req.params.id) },
        include: {
          project: {
            include: {
              customer: { select: { userId: true } },
              worker: { select: { userId: true } }
            }
          }
        }
      });
      if (!payment) throw new NotFoundError('Direct payment not found');
      if (payment.status === 'CONFIRMED' && input.action === 'MARK_CONFIRMED') {
        throw new ConflictError('Payment is already confirmed');
      }

      const nextStatus =
        input.action === 'MARK_CONFIRMED' ? 'CONFIRMED' : 'CANCELLED';
      const nextMilestoneStatus =
        input.action === 'MARK_CONFIRMED' ? 'CONFIRMED' : 'UNPAID';

      const updated = await prisma.$transaction(async (tx) => {
        const dp = await tx.directPayment.update({
          where: { id: payment.id },
          data: {
            status: nextStatus,
            ...(input.action === 'MARK_CONFIRMED'
              ? {
                  confirmationMethod: 'ADMIN_RESOLVED',
                  confirmedById: req.admin!.userId,
                  confirmedAt: new Date()
                }
              : {
                  cancelledById: req.admin!.userId,
                  cancelledAt: new Date()
                })
          }
        });

        await tx.directPaymentAuditLog.create({
          data: {
            paymentId: payment.id,
            actorId: req.admin!.userId,
            actorRole: req.admin!.roleSlug,
            fromStatus: payment.status,
            toStatus: nextStatus,
            note: `Admin action (${input.action}): ${input.note}`
          }
        });

        if (payment.milestoneId) {
          await tx.projectMilestone.update({
            where: { id: payment.milestoneId },
            data: { paymentStatus: nextMilestoneStatus }
          });
        }

        const milestones = await tx.projectMilestone.findMany({ where: { projectId: payment.projectId } });
        const allConfirmed =
          milestones.length > 0 && milestones.every((m) => m.paymentStatus === 'CONFIRMED');
        const anyDisputed = milestones.some((m) => m.paymentStatus === 'DISPUTED');
        const anyReported = milestones.some((m) => m.paymentStatus === 'PAYMENT_REPORTED');

        await tx.project.update({
          where: { id: payment.projectId },
          data: {
            paymentStatus: allConfirmed
              ? 'CONFIRMED'
              : anyDisputed
                ? 'DISPUTED'
                : anyReported
                  ? 'PAYMENT_REPORTED'
                  : 'UNPAID'
          }
        });

        if (payment.disputeId) {
          await tx.dispute.updateMany({
            where: { id: payment.disputeId },
            data: {
              status: 'RESOLVED',
              resolutionSummary: `${input.action}: ${input.note}`
            }
          });
        }

        return dp;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'DIRECT_PAYMENT_ADMIN_RESOLVED',
        resourceType: 'DirectPayment',
        resourceId: payment.id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { action: input.action, note: input.note }
      });

      const title =
        input.action === 'MARK_CONFIRMED'
          ? 'Payment marked confirmed by Support'
          : 'Payment report reset by Support';
      const body =
        input.action === 'MARK_CONFIRMED'
          ? `Support reviewed and confirmed payment on order ${payment.project.orderRef ?? payment.projectId}.`
          : `Support reset the payment report on order ${payment.project.orderRef ?? payment.projectId}. ${input.note}`;

      await Promise.allSettled([
        createNotification({
          userId: payment.project.customer.userId,
          type: 'PAYMENT_DISPUTED',
          title,
          body,
          metadata: { deepLink: `/orders/${payment.projectId}`, orderId: payment.projectId, paymentId: payment.id }
        }),
        createNotification({
          userId: payment.project.worker.userId,
          type: 'PAYMENT_DISPUTED',
          title,
          body,
          metadata: { deepLink: `/orders/${payment.projectId}`, orderId: payment.projectId, paymentId: payment.id }
        })
      ]);

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
