import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { createNotification } from '../notifications/notification.service';
import { recomputeWorkerRecommendationScore } from '../ranking/ranking.service';

/** Payment methods a worker can receive money with, peer-to-peer. */
const directMethodEnum = z.enum(['JAZZCASH', 'EASYPAISA', 'RAAST', 'BANK_TRANSFER', 'CASH']);

const paymentMethodSchema = z
  .object({
    method: directMethodEnum,
    accountTitle: z.string().trim().min(2).max(120),
    accountNumber: z.string().trim().min(3).max(60),
    bankName: z.string().trim().max(120).optional(),
    isDefault: z.boolean().default(false)
  })
  .refine((data) => data.method !== 'BANK_TRANSFER' || Boolean(data.bankName), {
    message: 'Bank name is required for bank transfers',
    path: ['bankName']
  });

const reportPaymentSchema = z.object({
  milestoneId: z.string().min(1).optional(),
  method: directMethodEnum,
  amountPkr: z.coerce.number().positive().optional(),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().min(8).max(120)
});

type MobileUser = NonNullable<Express.Request['mobileUser']>;

export const mobileDirectPaymentsRouter = Router();
mobileDirectPaymentsRouter.use(requireMobileAuth);

function requireWorker(me: MobileUser): string {
  if (!me.workerProfileId) throw new ForbiddenError('Worker profile required');
  return me.workerProfileId;
}

/** Loads an order and asserts the requester is the customer or the worker on it. */
async function loadOrderForParty(orderId: string, me: MobileUser) {
  const order = await prisma.project.findUnique({
    where: { id: orderId },
    include: { milestones: true, customer: { include: { user: true } }, worker: { include: { user: true } } }
  });
  if (!order) throw new NotFoundError('Order not found');
  const isCustomer = me.customerProfileId !== undefined && order.customerId === me.customerProfileId;
  const isWorker = me.workerProfileId !== undefined && order.workerId === me.workerProfileId;
  if (!isCustomer && !isWorker) throw new ForbiddenError('Not authorized to access this order');
  return { order, isCustomer, isWorker };
}

// ---------------------------------------------------------------------------
// Worker payment methods
// ---------------------------------------------------------------------------

mobileDirectPaymentsRouter.get('/worker/payment-methods', async (req, res, next) => {
  try {
    const workerId = requireWorker(req.mobileUser!);
    const methods = await prisma.workerPaymentMethod.findMany({
      where: { workerId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }]
    });
    sendSuccess(res, methods);
  } catch (err) {
    next(err);
  }
});

mobileDirectPaymentsRouter.post(
  '/worker/payment-methods',
  validate({ body: paymentMethodSchema }),
  async (req, res, next) => {
    try {
      const workerId = requireWorker(req.mobileUser!);
      const input = req.body as z.infer<typeof paymentMethodSchema>;

      const created = await prisma.$transaction(async (tx) => {
        if (input.isDefault) {
          await tx.workerPaymentMethod.updateMany({ where: { workerId }, data: { isDefault: false } });
        }
        const count = await tx.workerPaymentMethod.count({ where: { workerId, isActive: true } });
        return tx.workerPaymentMethod.create({
          data: {
            workerId,
            method: input.method,
            accountTitle: input.accountTitle,
            accountNumber: input.accountNumber,
            bankName: input.bankName,
            isDefault: input.isDefault || count === 0
          }
        });
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileDirectPaymentsRouter.delete('/worker/payment-methods/:id', async (req, res, next) => {
  try {
    const workerId = requireWorker(req.mobileUser!);
    const existing = await prisma.workerPaymentMethod.findFirst({
      where: { id: String(req.params.id), workerId }
    });
    if (!existing) throw new NotFoundError('Payment method not found');
    await prisma.workerPaymentMethod.update({ where: { id: existing.id }, data: { isActive: false } });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns the worker's payment methods for an accepted order. Only the order's
 * customer (who must pay) may see the worker's receiving details.
 */
mobileDirectPaymentsRouter.get('/orders/:orderId/payment-methods', async (req, res, next) => {
  try {
    const { order, isCustomer } = await loadOrderForParty(String(req.params.orderId), req.mobileUser!);
    if (!isCustomer) {
      throw new ForbiddenError('Only the order customer can view the worker payment details');
    }
    const methods = await prisma.workerPaymentMethod.findMany({
      where: { workerId: order.workerId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }]
    });
    sendSuccess(res, {
      workerName: order.worker.user.fullName,
      methods
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Direct payment report / confirm (no escrow, no wallet)
// ---------------------------------------------------------------------------

mobileDirectPaymentsRouter.get('/orders/:orderId/payments', async (req, res, next) => {
  try {
    const { order } = await loadOrderForParty(String(req.params.orderId), req.mobileUser!);
    const payments = await prisma.directPayment.findMany({
      where: { projectId: order.id },
      orderBy: { createdAt: 'desc' }
    });
    sendSuccess(res, payments);
  } catch (err) {
    next(err);
  }
});

/** Customer taps "I've Paid" after paying the worker directly. */
mobileDirectPaymentsRouter.post(
  '/orders/:orderId/payments/report',
  validate({ body: reportPaymentSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const { order, isCustomer } = await loadOrderForParty(String(req.params.orderId), me);
      if (!isCustomer) throw new ForbiddenError('Only the order customer can report a payment');

      const input = req.body as z.infer<typeof reportPaymentSchema>;

      const existing = await prisma.directPayment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) {
        sendSuccess(res, existing);
        return;
      }

      let milestone = null;
      if (input.milestoneId) {
        milestone = order.milestones.find((m) => m.id === input.milestoneId) ?? null;
        if (!milestone) throw new NotFoundError('Milestone not found on this order');
        if (milestone.paymentStatus === 'CONFIRMED') {
          throw new ConflictError('This milestone payment is already confirmed');
        }
        if (milestone.paymentStatus === 'PAYMENT_REPORTED') {
          throw new ConflictError('A payment for this milestone has already been reported and awaits confirmation');
        }
      }

      const amountPkr = input.amountPkr ?? (milestone ? Number(milestone.amountPkr) : Number(order.agreedAmountPkr));

      const payment = await prisma.$transaction(async (tx) => {
        const created = await tx.directPayment.create({
          data: {
            projectId: order.id,
            milestoneId: milestone?.id ?? null,
            amountPkr,
            method: input.method,
            note: input.note,
            status: 'PAYMENT_REPORTED',
            reportedById: me.userId,
            idempotencyKey: input.idempotencyKey
          }
        });

        if (milestone) {
          await tx.projectMilestone.update({
            where: { id: milestone.id },
            data: { paymentStatus: 'PAYMENT_REPORTED' }
          });
        }
        await tx.project.update({
          where: { id: order.id },
          data: { paymentStatus: 'PAYMENT_REPORTED' }
        });

        return created;
      });

      await createNotification({
        userId: order.worker.userId,
        type: 'PAYMENT_REPORTED',
        title: "Payment reported",
        body: `The customer marked "${milestone?.title ?? order.orderRef ?? order.jobId}" as paid via ${input.method}. Confirm once you receive it.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id },
        dedupeKey: `payment-reported:${payment.id}`
      });

      sendSuccess(res, payment, 201);
    } catch (err) {
      next(err);
    }
  }
);

/** Worker confirms they actually received the money in their account/cash. */
mobileDirectPaymentsRouter.post('/orders/:orderId/payments/:paymentId/confirm', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const { order, isWorker } = await loadOrderForParty(String(req.params.orderId), me);
    if (!isWorker) throw new ForbiddenError('Only the assigned worker can confirm receipt');

    const payment = await prisma.directPayment.findFirst({
      where: { id: String(req.params.paymentId), projectId: order.id }
    });
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.status === 'CONFIRMED') throw new ConflictError('Payment is already confirmed');

    const result = await prisma.$transaction(async (tx) => {
      const confirmed = await tx.directPayment.update({
        where: { id: payment.id },
        data: { status: 'CONFIRMED', confirmedById: me.userId, confirmedAt: new Date() }
      });

      if (payment.milestoneId) {
        await tx.projectMilestone.update({
          where: { id: payment.milestoneId },
          data: { paymentStatus: 'CONFIRMED' }
        });
      }

      // Recompute the order-level payment status from its milestones.
      const milestones = await tx.projectMilestone.findMany({ where: { projectId: order.id } });
      const allConfirmed = milestones.length > 0 && milestones.every((m) => m.paymentStatus === 'CONFIRMED');
      const anyReported = milestones.some((m) => m.paymentStatus === 'PAYMENT_REPORTED');

      await tx.project.update({
        where: { id: order.id },
        data: { paymentStatus: allConfirmed ? 'CONFIRMED' : anyReported ? 'PAYMENT_REPORTED' : 'UNPAID' }
      });

      if (allConfirmed) {
        await tx.project.update({
          where: { id: order.id },
          data: { status: 'COMPLETED', orderStatus: 'COMPLETED', completedAt: new Date() }
        });
        await tx.job.update({ where: { id: order.jobId }, data: { status: 'COMPLETED' } });
        await tx.workerProfile.update({
          where: { id: order.workerId },
          data: { completedJobsCount: { increment: 1 } }
        });
      }

      return { confirmed, completed: allConfirmed };
    });

    await createNotification({
      userId: order.customer.userId,
      type: 'PAYMENT_CONFIRMED',
      title: 'Payment confirmed',
      body: `The worker confirmed receiving your payment for ${order.orderRef ?? order.jobId}. Thank you!`,
      metadata: { deepLink: `/orders/${order.id}`, orderId: order.id },
      dedupeKey: `payment-confirmed:${payment.id}`
    });

    // Refresh the worker's ranking score once the order is completed.
    if (result.completed) {
      try {
        await recomputeWorkerRecommendationScore(order.workerId);
      } catch {
        // Ranking refresh is best-effort and must not fail the confirmation.
      }
    }

    sendSuccess(res, result.confirmed);
  } catch (err) {
    next(err);
  }
});

/** Either party can flag a reported payment as disputed. */
mobileDirectPaymentsRouter.post('/orders/:orderId/payments/:paymentId/dispute', async (req, res, next) => {
  try {
    const { order } = await loadOrderForParty(String(req.params.orderId), req.mobileUser!);
    const payment = await prisma.directPayment.findFirst({
      where: { id: String(req.params.paymentId), projectId: order.id }
    });
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.status === 'CONFIRMED') throw new ConflictError('A confirmed payment cannot be disputed');

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.directPayment.update({
        where: { id: payment.id },
        data: { status: 'DISPUTED' }
      });
      if (payment.milestoneId) {
        await tx.projectMilestone.update({
          where: { id: payment.milestoneId },
          data: { paymentStatus: 'DISPUTED' }
        });
      }
      await tx.project.update({ where: { id: order.id }, data: { paymentStatus: 'DISPUTED' } });
      return result;
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});
