import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { getConfigBoolean } from '../../config/runtimeConfig';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { normalizeAccountNumber, pakMobileRegex, safeHttpUrlSchema } from '../../utils/url';
import { createNotification } from '../notifications/notification.service';
import { recomputeWorkerRecommendationScore } from '../ranking/ranking.service';

/** Payment methods a worker can receive money with, peer-to-peer (0% fee). */
const directMethodEnum = z.enum(['JAZZCASH', 'EASYPAISA', 'RAAST', 'BANK_TRANSFER', 'CASH']);

const paymentMethodBaseSchema = z.object({
  method: directMethodEnum,
  accountTitle: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().min(3).max(60),
  bankName: z.string().trim().max(120).optional().nullable(),
  qrImageUrl: safeHttpUrlSchema.optional().nullable(),
  ownershipConfirmed: z.boolean().default(false),
  isDefault: z.boolean().default(false)
});

function validatePaymentMethodFields(data: z.infer<typeof paymentMethodBaseSchema>, ctx: z.RefinementCtx) {
  if (data.method === 'BANK_TRANSFER' && (!data.bankName || data.bankName.trim().length < 2)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Bank name is required for bank transfers',
      path: ['bankName']
    });
  }
  if (data.method === 'JAZZCASH' || data.method === 'EASYPAISA') {
    const cleaned = data.accountNumber.replace(/[\s-]/g, '');
    if (!pakMobileRegex.test(cleaned)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid Pakistani mobile account number (e.g. 03001234567 or +923001234567)',
        path: ['accountNumber']
      });
    }
  }
  if (!data.ownershipConfirmed) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Please confirm that you own and control this receiving account',
      path: ['ownershipConfirmed']
    });
  }
}

const paymentMethodSchema = paymentMethodBaseSchema.superRefine(validatePaymentMethodFields);

const updatePaymentMethodSchema = z
  .object({
    accountTitle: z.string().trim().min(2).max(120).optional(),
    accountNumber: z.string().trim().min(3).max(60).optional(),
    bankName: z.string().trim().max(120).optional().nullable(),
    qrImageUrl: safeHttpUrlSchema.optional().nullable(),
    ownershipConfirmed: z.boolean().optional(),
    isDefault: z.boolean().optional()
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field is required' });

const reportPaymentSchema = z.object({
  milestoneId: z.string().min(1).optional(),
  paymentMethodId: z.string().min(1).optional(),
  method: directMethodEnum,
  transactionRef: z.string().trim().max(100).optional(),
  proofFileId: z.string().min(1).optional(),
  proofImageUrl: safeHttpUrlSchema.optional(),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().min(8).max(120)
});

const disputePaymentSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional()
});

type MobileUser = NonNullable<Express.Request['mobileUser']>;

export const mobileDirectPaymentsRouter = Router();
mobileDirectPaymentsRouter.use(requireMobileAuth);

function requireWorker(me: MobileUser): string {
  if (!me.workerProfileId) throw new ForbiddenError('Worker profile required');
  return me.workerProfileId;
}

async function loadOrderForParty(orderId: string, me: MobileUser) {
  const order = await prisma.project.findUnique({
    where: { id: orderId },
    include: {
      milestones: { orderBy: { sequenceNumber: 'asc' } },
      customer: { include: { user: true } },
      worker: { include: { user: true } }
    }
  });
  if (!order) throw new NotFoundError('Order not found');
  const isCustomer = Boolean(me.customerProfileId && order.customerId === me.customerProfileId);
  const isWorker = Boolean(me.workerProfileId && order.workerId === me.workerProfileId);
  if (!isCustomer && !isWorker) throw new ForbiddenError('Not authorized to access this order');
  return { order, isCustomer, isWorker };
}

// ---------------------------------------------------------------------------
// Worker payment methods (0% fee peer-to-peer accounts + optional QR code)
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
      const normalizedNumber = normalizeAccountNumber(input.method, input.accountNumber);

      const created = await prisma.$transaction(
        async (tx) => {
          let makeDefault = Boolean(input.isDefault);
          if (makeDefault) {
            await tx.workerPaymentMethod.updateMany({ where: { workerId }, data: { isDefault: false } });
          } else {
            const anyExisting = await tx.workerPaymentMethod.findFirst({
              where: { workerId, isActive: true },
              select: { id: true }
            });
            if (!anyExisting) makeDefault = true;
          }
          return tx.workerPaymentMethod.create({
            data: {
              workerId,
              method: input.method,
              accountTitle: input.accountTitle,
              accountNumber: normalizedNumber,
              bankName: input.bankName ?? null,
              qrImageUrl: input.qrImageUrl ?? null,
              ownershipConfirmed: input.ownershipConfirmed,
              ownershipConfirmedAt: input.ownershipConfirmed ? new Date() : null,
              isDefault: makeDefault
            }
          });
        },
        { maxWait: 10_000, timeout: 25_000 }
      );

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileDirectPaymentsRouter.patch(
  '/worker/payment-methods/:id',
  validate({ body: updatePaymentMethodSchema }),
  async (req, res, next) => {
    try {
      const workerId = requireWorker(req.mobileUser!);
      const existing = await prisma.workerPaymentMethod.findFirst({
        where: { id: String(req.params.id), workerId, isActive: true }
      });
      if (!existing) throw new NotFoundError('Payment method not found');

      const input = req.body as z.infer<typeof updatePaymentMethodSchema>;
      if (input.ownershipConfirmed === false) {
        throw new ConflictError('Ownership confirmation cannot be removed from an active account.');
      }
      if (
        existing.method === 'BANK_TRANSFER' &&
        input.bankName !== undefined &&
        (!input.bankName || input.bankName.trim().length < 2)
      ) {
        throw new ConflictError('Bank name is required for bank transfers.');
      }

      const nextNumber = input.accountNumber
        ? normalizeAccountNumber(existing.method, input.accountNumber)
        : existing.accountNumber;

      if (
        (existing.method === 'JAZZCASH' || existing.method === 'EASYPAISA') &&
        input.accountNumber !== undefined &&
        !pakMobileRegex.test(input.accountNumber.replace(/[\s-]/g, ''))
      ) {
        throw new ConflictError('Enter a valid Pakistani mobile account number (03XXXXXXXXX or +923XXXXXXXXX)');
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (input.isDefault) {
          await tx.workerPaymentMethod.updateMany({
            where: { workerId, id: { not: existing.id } },
            data: { isDefault: false }
          });
        }
        return tx.workerPaymentMethod.update({
          where: { id: existing.id },
          data: {
            ...(input.accountTitle !== undefined ? { accountTitle: input.accountTitle } : {}),
            ...(input.accountNumber !== undefined ? { accountNumber: nextNumber } : {}),
            ...(input.bankName !== undefined ? { bankName: input.bankName } : {}),
            ...(input.qrImageUrl !== undefined ? { qrImageUrl: input.qrImageUrl } : {}),
            ...(input.ownershipConfirmed === true
              ? { ownershipConfirmed: true, ownershipConfirmedAt: new Date() }
              : {}),
            ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {})
          }
        });
      });

      sendSuccess(res, updated);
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
    await prisma.workerPaymentMethod.update({
      where: { id: existing.id },
      data: { isActive: false, isDefault: false }
    });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

/**
 * Worker's zero-fee Direct P2P payment summary & history (replaces legacy wallet/fee screen).
 */
mobileDirectPaymentsRouter.get('/worker/payment-history', async (req, res, next) => {
  try {
    const workerId = requireWorker(req.mobileUser!);
    const payments = await prisma.directPayment.findMany({
      where: { project: { workerId } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        project: {
          select: {
            id: true,
            orderRef: true,
            job: { select: { title: true } },
            customer: { select: { user: { select: { fullName: true } } } }
          }
        },
        milestone: { select: { id: true, title: true, sequenceNumber: true } }
      }
    });

    let totalConfirmedPkr = 0;
    let awaitingConfirmationPkr = 0;
    let disputedPkr = 0;
    for (const p of payments) {
      const amt = Number(p.amountPkr);
      if (p.status === 'CONFIRMED') totalConfirmedPkr += amt;
      else if (p.status === 'PAYMENT_REPORTED') awaitingConfirmationPkr += amt;
      else if (p.status === 'DISPUTED') disputedPkr += amt;
    }

    sendSuccess(res, {
      platformFeePercent: 0,
      mode: 'DIRECT_P2P',
      summary: {
        totalConfirmedPkr,
        awaitingConfirmationPkr,
        disputedPkr
      },
      payments
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns worker's receiving accounts + QR codes for an accepted, non-cancelled order.
 */
mobileDirectPaymentsRouter.get('/orders/:orderId/payment-methods', async (req, res, next) => {
  try {
    const { order, isCustomer } = await loadOrderForParty(String(req.params.orderId), req.mobileUser!);
    if (!isCustomer) {
      throw new ForbiddenError('Only the order customer can view the worker payment details');
    }
    if (order.status === 'CANCELLED') {
      throw new ConflictError('Payment details are no longer available for a cancelled order.');
    }
    const methods = await prisma.workerPaymentMethod.findMany({
      where: { workerId: order.workerId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }]
    });
    sendSuccess(res, {
      workerName: order.worker.user.fullName,
      platformFeePercent: 0,
      methods
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Direct payment report / confirm / dispute / cancel (0% fee, transactional)
// ---------------------------------------------------------------------------

mobileDirectPaymentsRouter.get('/orders/:orderId/payments', async (req, res, next) => {
  try {
    const { order } = await loadOrderForParty(String(req.params.orderId), req.mobileUser!);
    const payments = await prisma.directPayment.findMany({
      where: { projectId: order.id },
      orderBy: { createdAt: 'desc' },
      include: {
        paymentMethod: {
          select: { id: true, method: true, accountTitle: true, accountNumber: true, bankName: true }
        },
        auditLogs: { orderBy: { createdAt: 'asc' } }
      }
    });
    sendSuccess(res, payments);
  } catch (err) {
    next(err);
  }
});

mobileDirectPaymentsRouter.post(
  '/orders/:orderId/payments/report',
  validate({ body: reportPaymentSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const { order, isCustomer } = await loadOrderForParty(String(req.params.orderId), me);
      if (!isCustomer) throw new ForbiddenError('Only the order customer can report a payment');
      if (order.status === 'CANCELLED') {
        throw new ConflictError('Cannot report payment on a cancelled order.');
      }

      const input = req.body as z.infer<typeof reportPaymentSchema>;

      const existing = await prisma.directPayment.findUnique({
        where: { idempotencyKey: input.idempotencyKey }
      });
      if (existing) {
        sendSuccess(res, existing);
        return;
      }

      const requireProof = await getConfigBoolean('payments.require_receipt_proof', false);
      if (requireProof && !input.proofImageUrl && !input.proofFileId) {
        throw new ConflictError('Please attach a receipt screenshot before marking this payment as sent.');
      }

      if (input.paymentMethodId) {
        const pm = await prisma.workerPaymentMethod.findFirst({
          where: { id: input.paymentMethodId, workerId: order.workerId }
        });
        if (!pm) throw new NotFoundError('Selected worker payment account not found.');
      }

      const { payment, milestoneTitle, authoritativeAmountPkr } = await prisma.$transaction(async (tx) => {
        let milestone = null;
        if (input.milestoneId) {
          milestone = await tx.projectMilestone.findFirst({
            where: { id: input.milestoneId, projectId: order.id }
          });
          if (!milestone) throw new NotFoundError('Milestone not found on this order');
          if (!['APPROVED', 'PAYMENT_RELEASED'].includes(milestone.status)) {
            throw new ConflictError('Approve the submitted milestone work before reporting payment.');
          }
          if (milestone.paymentStatus === 'CONFIRMED') {
            throw new ConflictError('This milestone payment is already confirmed');
          }
          if (milestone.paymentStatus === 'PAYMENT_REPORTED') {
            throw new ConflictError('A payment for this milestone has already been reported and awaits confirmation');
          }
        } else {
          const freshOrder = await tx.project.findUnique({ where: { id: order.id } });
          if (freshOrder?.paymentStatus === 'CONFIRMED') {
            throw new ConflictError('Order payment is already confirmed');
          }
        }

        const amountPkr = milestone ? Number(milestone.amountPkr) : Number(order.agreedAmountPkr);

        const created = await tx.directPayment.create({
          data: {
            projectId: order.id,
            milestoneId: milestone?.id ?? null,
            paymentMethodId: input.paymentMethodId ?? null,
            amountPkr,
            method: input.method,
            transactionRef: input.transactionRef ?? null,
            proofFileId: input.proofFileId ?? null,
            proofImageUrl: input.proofImageUrl ?? null,
            note: input.note ?? null,
            status: 'PAYMENT_REPORTED',
            reportedById: me.userId,
            idempotencyKey: input.idempotencyKey
          }
        });

        await tx.directPaymentAuditLog.create({
          data: {
            paymentId: created.id,
            actorId: me.userId,
            actorRole: 'CUSTOMER',
            fromStatus: 'UNPAID',
            toStatus: 'PAYMENT_REPORTED',
            note: input.note ?? null,
            metadata: {
              method: input.method,
              paymentMethodId: input.paymentMethodId ?? null,
              amountPkr,
              transactionRef: input.transactionRef ?? null,
              hasProof: Boolean(input.proofImageUrl || input.proofFileId)
            }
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

        return {
          payment: created,
          milestoneTitle: milestone?.title ?? order.orderRef ?? order.jobId,
          authoritativeAmountPkr: amountPkr
        };
      });

      await createNotification({
        userId: order.worker.userId,
        type: 'PAYMENT_REPORTED',
        title: 'Payment reported — please verify',
        body: `Customer marked "${milestoneTitle}" (Rs ${authoritativeAmountPkr.toLocaleString()}) as paid via ${input.method}. Check your real account before confirming.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, paymentId: payment.id },
        dedupeKey: `payment-reported:${payment.id}`
      });

      sendSuccess(res, payment, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileDirectPaymentsRouter.post('/orders/:orderId/payments/:paymentId/confirm', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const { order, isWorker } = await loadOrderForParty(String(req.params.orderId), me);
    if (!isWorker) throw new ForbiddenError('Only the assigned worker can confirm receipt');

    const confirmedAt = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.directPayment.findFirst({
        where: { id: String(req.params.paymentId), projectId: order.id }
      });
      if (!payment) throw new NotFoundError('Payment not found');
      if (payment.status === 'CONFIRMED') throw new ConflictError('Payment is already confirmed');
      if (payment.status === 'CANCELLED') throw new ConflictError('A cancelled payment cannot be confirmed');

      const guard = await tx.directPayment.updateMany({
        where: { id: payment.id, status: { in: ['PAYMENT_REPORTED', 'DISPUTED'] } },
        data: {
          status: 'CONFIRMED',
          confirmationMethod: 'MANUAL_WORKER_CONFIRMATION',
          confirmedById: me.userId,
          confirmedAt
        }
      });
      if (guard.count === 0) {
        throw new ConflictError('Payment status changed concurrently. Please refresh.');
      }

      const confirmed = await tx.directPayment.findUnique({ where: { id: payment.id } }) ??
        (await tx.directPayment.update({
          where: { id: payment.id },
          data: { status: 'CONFIRMED', confirmationMethod: 'MANUAL_WORKER_CONFIRMATION', confirmedById: me.userId, confirmedAt }
        }));

      await tx.directPaymentAuditLog.create({
        data: {
          paymentId: payment.id,
          actorId: me.userId,
          actorRole: 'WORKER',
          fromStatus: payment.status,
          toStatus: 'CONFIRMED',
          metadata: { confirmationMethod: 'MANUAL_WORKER_CONFIRMATION' }
        }
      });

      if (payment.milestoneId) {
        const currentMs = await tx.projectMilestone.update({
          where: { id: payment.milestoneId },
          data: { paymentStatus: 'CONFIRMED', releasedAt: confirmedAt }
        });

        if (['APPROVED', 'PAYMENT_RELEASED'].includes(currentMs.status)) {
          await tx.projectMilestone.updateMany({
            where: {
              projectId: order.id,
              sequenceNumber: currentMs.sequenceNumber + 1,
              status: 'DRAFT'
            },
            data: { status: 'IN_PROGRESS', startedAt: confirmedAt }
          });
        }
      }

      const milestones = await tx.projectMilestone.findMany({ where: { projectId: order.id } });
      const allConfirmed =
        milestones.length > 0 &&
        milestones.every(
          (m) => m.paymentStatus === 'CONFIRMED' && ['APPROVED', 'PAYMENT_RELEASED'].includes(m.status)
        );
      const anyReported = milestones.some((m) => m.paymentStatus === 'PAYMENT_REPORTED');
      const anyDisputed = milestones.some((m) => m.paymentStatus === 'DISPUTED');

      await tx.project.update({
        where: { id: order.id },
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

      if (allConfirmed) {
        await tx.project.update({
          where: { id: order.id },
          data: { status: 'COMPLETED', orderStatus: 'COMPLETED', completedAt: confirmedAt }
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
      title: 'Payment confirmed by worker',
      body: `The worker confirmed receiving your payment for ${order.orderRef ?? order.jobId}.`,
      metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, paymentId: result.confirmed.id },
      dedupeKey: `payment-confirmed:${result.confirmed.id}`
    });

    if (result.completed) {
      try {
        await recomputeWorkerRecommendationScore(order.workerId);
      } catch {
        // Best-effort ranking update
      }
    }

    sendSuccess(res, result.confirmed);
  } catch (err) {
    next(err);
  }
});

mobileDirectPaymentsRouter.post(
  '/orders/:orderId/payments/:paymentId/dispute',
  validate({ body: disputePaymentSchema.optional() }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const { order, isWorker } = await loadOrderForParty(String(req.params.orderId), me);
      const body = (req.body ?? {}) as z.infer<typeof disputePaymentSchema>;
      const reason =
        body.reason ??
        (isWorker ? 'Worker reported payment not received' : 'Customer raised a payment dispute');

      const updated = await prisma.$transaction(async (tx) => {
        const payment = await tx.directPayment.findFirst({
          where: { id: String(req.params.paymentId), projectId: order.id }
        });
        if (!payment) throw new NotFoundError('Payment not found');
        if (payment.status === 'CONFIRMED') throw new ConflictError('A confirmed payment cannot be disputed');
        if (payment.status === 'CANCELLED') throw new ConflictError('A cancelled payment cannot be disputed');

        // Auto-create a linked Admin Dispute for review
        const dispute = payment.disputeId
          ? { id: payment.disputeId }
          : tx.dispute?.create
            ? await tx.dispute.create({
                data: {
                  projectId: order.id,
                  milestoneId: payment.milestoneId ?? null,
                  openedById: me.userId,
                  type: 'PAYMENT',
                  summary: `Direct Payment Dispute (${payment.method} Rs ${Number(payment.amountPkr).toLocaleString()}): ${reason}`,
                  status: 'OPEN'
                },
                select: { id: true }
              })
            : { id: null };

        const result = await tx.directPayment.update({
          where: { id: payment.id },
          data: {
            status: 'DISPUTED',
            disputeId: dispute.id,
            disputeReason: reason,
            disputedById: me.userId,
            disputedAt: new Date()
          }
        });

        await tx.directPaymentAuditLog.create({
          data: {
            paymentId: payment.id,
            actorId: me.userId,
            actorRole: isWorker ? 'WORKER' : 'CUSTOMER',
            fromStatus: payment.status,
            toStatus: 'DISPUTED',
            note: reason,
            metadata: { disputeId: dispute.id }
          }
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

      const recipientUserId = isWorker ? order.customer.userId : order.worker.userId;
      await createNotification({
        userId: recipientUserId,
        type: 'PAYMENT_DISPUTED',
        title: 'Payment issue reported',
        body: isWorker
          ? `The worker reported that the payment for ${order.orderRef ?? order.jobId} was not received. Support will review it.`
          : `A payment dispute was opened for ${order.orderRef ?? order.jobId}. Support will review it.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, paymentId: updated.id },
        dedupeKey: `payment-disputed:${updated.id}:${updated.disputedAt?.getTime() ?? Date.now()}`
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

mobileDirectPaymentsRouter.post('/orders/:orderId/payments/:paymentId/cancel', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const { order, isCustomer } = await loadOrderForParty(String(req.params.orderId), me);
    if (!isCustomer) throw new ForbiddenError('Only the order customer can cancel a reported payment');

    const cancelled = await prisma.$transaction(async (tx) => {
      const payment = await tx.directPayment.findFirst({
        where: { id: String(req.params.paymentId), projectId: order.id }
      });
      if (!payment) throw new NotFoundError('Payment not found');
      if (payment.status !== 'PAYMENT_REPORTED') {
        throw new ConflictError('Only pending reported payments can be cancelled');
      }

      const guard = await tx.directPayment.updateMany({
        where: { id: payment.id, status: 'PAYMENT_REPORTED' },
        data: {
          status: 'CANCELLED',
          cancelledById: me.userId,
          cancelledAt: new Date()
        }
      });
      if (guard.count === 0) {
        throw new ConflictError('Payment status changed concurrently. Please refresh.');
      }

      const result = await tx.directPayment.findUniqueOrThrow({ where: { id: payment.id } });
      await tx.directPaymentAuditLog.create({
        data: {
          paymentId: payment.id,
          actorId: me.userId,
          actorRole: 'CUSTOMER',
          fromStatus: payment.status,
          toStatus: 'CANCELLED',
          note: 'Cancelled by customer before worker confirmation'
        }
      });

      if (payment.milestoneId) {
        await tx.projectMilestone.update({
          where: { id: payment.milestoneId },
          data: { paymentStatus: 'UNPAID' }
        });
      }
      const milestones = await tx.projectMilestone.findMany({ where: { projectId: order.id } });
      const anyReported = milestones.some((m) => m.paymentStatus === 'PAYMENT_REPORTED');
      const anyDisputed = milestones.some((m) => m.paymentStatus === 'DISPUTED');
      const allConfirmed = milestones.length > 0 && milestones.every((m) => m.paymentStatus === 'CONFIRMED');
      await tx.project.update({
        where: { id: order.id },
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
      return result;
    });

    sendSuccess(res, cancelled);
  } catch (err) {
    next(err);
  }
});
