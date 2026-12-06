import crypto from 'crypto';
import { Router } from 'express';
import { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { toCsv } from '../../utils/csv';
import { recordAuditLog } from '../audit-logs/audit.service';

const paymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(PaymentStatus).optional(),
  method: z.nativeEnum(PaymentMethod).optional(),
  search: z.string().trim().optional()
});

const recordCashPaymentSchema = z.object({
  projectId: z.string().min(1),
  amountPkr: z.coerce.number().positive(),
  platformFeePkr: z.coerce.number().min(0).default(0),
  idempotencyKey: z.string().min(8).max(120),
  notes: z.string().trim().max(300).optional()
});

const refundSchema = z.object({
  reason: z.string().trim().min(5, 'Refund reason is required').max(500)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

paymentsRouter.get('/analytics', requirePermission('payments.view'), async (_req, res, next) => {
  try {
    const [totalPayments, succeeded, pending, failed, refunded, cashCount, onlineCount, volumeAgg] =
      await Promise.all([
        prisma.payment.count(),
        prisma.payment.count({ where: { status: 'SUCCEEDED' } }),
        prisma.payment.count({ where: { status: 'PENDING' } }),
        prisma.payment.count({ where: { status: 'FAILED' } }),
        prisma.payment.count({ where: { status: 'REFUNDED' } }),
        prisma.payment.count({ where: { method: 'CASH' } }),
        prisma.payment.count({ where: { method: { not: 'CASH' } } }),
        prisma.payment.aggregate({
          where: { status: 'SUCCEEDED' },
          _sum: { amountPkr: true, platformFeePkr: true }
        })
      ]);

    sendSuccess(res, {
      providerConfigured: Boolean(env.PAYMENT_PROVIDER),
      providerName: env.PAYMENT_PROVIDER || null,
      totalPayments,
      succeeded,
      pending,
      failed,
      refunded,
      cashPayments: cashCount,
      onlinePayments: onlineCount,
      grossTransactionVolumePkr: Number(volumeAgg._sum.amountPkr ?? 0),
      platformFeeRevenuePkr: Number(volumeAgg._sum.platformFeePkr ?? 0)
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get(
  '/',
  requirePermission('payments.view'),
  validate({ query: paymentsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof paymentsQuerySchema>;
      const where: Prisma.PaymentWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.method ? { method: q.method } : {}),
        ...(q.search
          ? {
              OR: [
                { receiptNumber: { contains: q.search, mode: 'insensitive' } },
                { providerRef: { contains: q.search, mode: 'insensitive' } },
                { customer: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } },
                { worker: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } }
              ]
            }
          : {})
      };

      const [total, items] = await Promise.all([
        prisma.payment.count({ where }),
        prisma.payment.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            project: { select: { id: true, job: { select: { id: true, title: true } } } },
            customer: { select: { user: { select: { id: true, fullName: true } } } },
            worker: { select: { user: { select: { id: true, fullName: true } } } }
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

paymentsRouter.get('/export', requirePermission('payments.export'), async (req, res, next) => {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const payments = await prisma.payment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5000,
      include: {
        customer: { select: { user: { select: { fullName: true } } } },
        worker: { select: { user: { select: { fullName: true } } } }
      }
    });

    await recordAuditLog({
      actorId: req.admin.userId,
      actorRole: req.admin.roleSlug,
      action: 'PAYMENTS_EXPORTED',
      resourceType: 'Payment',
      correlationId: req.requestId,
      ipAddress: req.ip,
      metadata: { count: payments.length }
    });

    const csv = toCsv(
      ['ID', 'Receipt', 'Customer', 'Worker', 'Amount (PKR)', 'Platform Fee (PKR)', 'Method', 'Status', 'Created At'],
      payments.map((p) => [
        p.id,
        p.receiptNumber ?? '',
        p.customer.user.fullName,
        p.worker.user.fullName,
        p.amountPkr.toString(),
        p.platformFeePkr.toString(),
        p.method,
        p.status,
        p.createdAt.toISOString()
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pak-labour-payments.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get(
  '/:id',
  requirePermission('payments.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const payment = await prisma.payment.findUnique({
        where: { id: String(req.params.id) },
        include: {
          project: { include: { job: { select: { id: true, title: true } } } },
          customer: { include: { user: { select: { id: true, fullName: true, email: true } } } },
          worker: { include: { user: { select: { id: true, fullName: true, email: true } } } },
          auditLogs: { orderBy: { createdAt: 'asc' } }
        }
      });
      if (!payment) throw new NotFoundError('Payment record not found');
      sendSuccess(res, payment);
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post(
  '/cash',
  requirePermission('payments.manage'),
  validate({ body: recordCashPaymentSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof recordCashPaymentSchema>;

      const existingIdempotent = await prisma.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey }
      });
      if (existingIdempotent) {
        sendSuccess(res, existingIdempotent, 200);
        return;
      }

      if (input.platformFeePkr > input.amountPkr) {
        throw new ValidationError('Platform fee cannot exceed gross amount');
      }

      const project = await prisma.project.findUnique({ where: { id: input.projectId } });
      if (!project) throw new NotFoundError('Project not found');

      const netWorkerAmountPkr = input.amountPkr - input.platformFeePkr;
      const receiptNumber = `PL-CASH-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const created = await prisma.$transaction(async (tx) => {
        const p = await tx.payment.create({
          data: {
            projectId: project.id,
            customerId: project.customerId,
            workerId: project.workerId,
            amountPkr: input.amountPkr,
            platformFeePkr: input.platformFeePkr,
            netWorkerAmountPkr,
            method: 'CASH',
            provider: 'OFFLINE_CASH',
            idempotencyKey: input.idempotencyKey,
            status: 'SUCCEEDED',
            receiptNumber,
            paidAt: new Date()
          }
        });
        await tx.paymentAuditLog.create({
          data: {
            paymentId: p.id,
            actorId: req.admin!.userId,
            event: 'CASH_PAYMENT_RECORDED',
            metadata: { notes: input.notes ?? null }
          }
        });
        return p;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'PAYMENT_CASH_RECORDED',
        resourceType: 'Payment',
        resourceId: created.id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { amountPkr: input.amountPkr, projectId: project.id }
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post(
  '/:id/refund',
  requirePermission('payments.refund'),
  validate({ params: idParamSchema, body: refundSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const { reason } = req.body as z.infer<typeof refundSchema>;

      const payment = await prisma.payment.findUnique({ where: { id } });
      if (!payment) throw new NotFoundError('Payment record not found');
      if (payment.status !== 'SUCCEEDED') {
        throw new ConflictError('Only succeeded payments can be refunded');
      }
      if (payment.method !== 'CASH' && !env.PAYMENT_PROVIDER) {
        throw new ValidationError('Online payment provider is not configured for automated gateway refunds');
      }

      const updated = await prisma.$transaction(async (tx) => {
        const p = await tx.payment.update({
          where: { id },
          data: { status: 'REFUNDED', refundedAt: new Date() }
        });
        await tx.paymentAuditLog.create({
          data: {
            paymentId: id,
            actorId: req.admin!.userId,
            event: 'PAYMENT_REFUNDED',
            metadata: { reason }
          }
        });
        return p;
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'PAYMENT_REFUNDED',
        resourceType: 'Payment',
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
