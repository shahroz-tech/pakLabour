import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError
} from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import {
  GatewayProvider,
  initiateGatewayCheckout,
  verifyGatewayWebhookSignature
} from './easypaisa-jazzcash.service';

const initiateMilestonePaymentSchema = z.object({
  provider: z.enum(['EASYPAISA', 'JAZZCASH']),
  idempotencyKey: z.string().min(8).max(120)
});

const withdrawalSchema = z.object({
  amountPkr: z.coerce.number().positive(),
  method: z.enum(['EASYPAISA', 'JAZZCASH']),
  accountTitle: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().regex(/^03\d{9}$/, 'Enter a valid 11-digit Easypaisa/JazzCash mobile account (03XXXXXXXXX)'),
  idempotencyKey: z.string().min(8).max(120)
});

function maskMobileAccount(num: string): string {
  return `${num.slice(0, 4)}****${num.slice(-3)}`;
}

export const mobilePaymentsRouter = Router();

mobilePaymentsRouter.post(
  '/payments/milestones/:milestoneId/initiate',
  requireMobileAuth,
  validate({ body: initiateMilestonePaymentSchema }),
  async (req, res, next) => {
    try {
      const customerId = req.mobileUser!.customerProfileId;
      if (!customerId) throw new ForbiddenError('Customer profile required');

      const milestoneId = String(req.params.milestoneId);
      const { provider, idempotencyKey } = req.body as z.infer<typeof initiateMilestonePaymentSchema>;

      const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
      if (existing) {
        sendSuccess(res, { payment: existing });
        return;
      }

      const milestone = await prisma.projectMilestone.findUnique({
        where: { id: milestoneId },
        include: { project: true }
      });
      if (!milestone) throw new NotFoundError('Milestone not found');
      if (milestone.project.customerId !== customerId) {
        throw new ForbiddenError('Only the order customer can fund this milestone');
      }
      if (milestone.status !== 'AWAITING_FUNDING') {
        throw new ConflictError('Milestone is not awaiting funding');
      }

      const amountPkr = Number(milestone.amountPkr);
      // 0% platform fee: 100% goes to the worker
      const platformFeePkr = 0;
      const netWorkerAmountPkr = amountPkr;

      // Calls real gateway config check; returns 503 PROVIDER_NOT_CONFIGURED if merchant credentials are absent
      const gatewayCheckout = initiateGatewayCheckout({
        provider,
        orderRef: milestone.project.orderRef ?? milestone.projectId,
        amountPkr
      });

      const payment = await prisma.$transaction(async (tx) => {
        const p = await tx.payment.create({
          data: {
            projectId: milestone.projectId,
            milestoneId: milestone.id,
            customerId,
            workerId: milestone.project.workerId,
            amountPkr,
            platformFeePkr,
            netWorkerAmountPkr,
            method: provider,
            provider,
            providerRef: gatewayCheckout.txnRefNo,
            idempotencyKey,
            status: 'PROCESSING'
          }
        });
        await tx.projectMilestone.update({
          where: { id: milestone.id },
          data: { status: 'PAYMENT_PROCESSING' }
        });
        await tx.paymentAuditLog.create({
          data: {
            paymentId: p.id,
            actorId: req.mobileUser!.userId,
            event: 'GATEWAY_CHECKOUT_INITIATED',
            metadata: { provider, txnRefNo: gatewayCheckout.txnRefNo }
          }
        });
        return p;
      });

      sendSuccess(res, { payment, checkout: gatewayCheckout }, 201);
    } catch (err) {
      next(err);
    }
  }
);

async function settleGatewayWebhook(
  provider: GatewayProvider,
  payload: Record<string, string>,
  signature: string
) {
  if (!verifyGatewayWebhookSignature(provider, payload, signature)) {
    throw new UnauthorizedError('Invalid gateway webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const txnRef = payload.orderRefNum || payload.pp_TxnRefNo;
  const responseCode = payload.responseCode || payload.pp_ResponseCode;
  const isSuccess = responseCode === '0000' || responseCode === '000';

  const payment = await prisma.payment.findFirst({
    where: { providerRef: txnRef },
    include: { milestone: true }
  });
  if (!payment) throw new NotFoundError('Referenced payment transaction not found');

  if (payment.status === 'SUCCEEDED') {
    return payment;
  }

  return prisma.$transaction(async (tx) => {
    if (!isSuccess) {
      const failed = await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' }
      });
      if (payment.milestoneId) {
        await tx.projectMilestone.update({
          where: { id: payment.milestoneId },
          data: { status: 'AWAITING_FUNDING' }
        });
      }
      return failed;
    }

    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        paidAt: new Date(),
        receiptNumber: `PL-${provider}-${Date.now()}`
      }
    });

    if (payment.milestoneId) {
      await tx.projectMilestone.update({
        where: { id: payment.milestoneId },
        data: { status: 'FUNDED', fundedAt: new Date() }
      });
    }

    const wallet = await tx.workerWallet.upsert({
      where: { workerId: payment.workerId },
      update: {},
      create: { workerId: payment.workerId }
    });

    const net = Number(payment.netWorkerAmountPkr);
    await tx.workerWallet.update({
      where: { id: wallet.id },
      data: { pendingEarningsPkr: { increment: net } }
    });

    await tx.ledgerEntry.create({
      data: {
        walletId: wallet.id,
        projectId: payment.projectId,
        milestoneId: payment.milestoneId,
        paymentId: payment.id,
        type: 'WORKER_PENDING_EARNING',
        amountPkr: net,
        balanceAfterPkr: Number(wallet.availableBalancePkr),
        description: `Milestone funded via ${provider}`,
        idempotencyKey: `fund-${payment.id}`
      }
    });

    return updated;
  });
}

mobilePaymentsRouter.post('/payments/webhooks/easypaisa', async (req, res, next) => {
  try {
    const body = req.body as Record<string, string>;
    const sig = body.merchantHashedReq || req.header('x-signature') || '';
    const settled = await settleGatewayWebhook('EASYPAISA', body, sig);
    sendSuccess(res, settled);
  } catch (err) {
    next(err);
  }
});

mobilePaymentsRouter.post('/payments/webhooks/jazzcash', async (req, res, next) => {
  try {
    const body = req.body as Record<string, string>;
    const sig = body.pp_SecureHash || req.header('x-signature') || '';
    const settled = await settleGatewayWebhook('JAZZCASH', body, sig);
    sendSuccess(res, settled);
  } catch (err) {
    next(err);
  }
});

mobilePaymentsRouter.get('/payments/:id/verify', requireMobileAuth, async (req, res, next) => {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: String(req.params.id) },
      include: { milestone: { select: { id: true, title: true, status: true } } }
    });
    if (!payment) throw new NotFoundError('Payment not found');
    const isParty =
      payment.customerId === req.mobileUser!.customerProfileId ||
      payment.workerId === req.mobileUser!.workerProfileId;
    if (!isParty) throw new ForbiddenError('Not authorized');
    sendSuccess(res, payment);
  } catch (err) {
    next(err);
  }
});

mobilePaymentsRouter.get('/worker/earnings', requireMobileAuth, async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    if (!workerId) throw new ForbiddenError('Worker profile required');

    const wallet = await prisma.workerWallet.upsert({
      where: { workerId },
      update: {},
      create: { workerId }
    });

    const ledger = await prisma.ledgerEntry.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    sendSuccess(res, { wallet, ledger });
  } catch (err) {
    next(err);
  }
});

mobilePaymentsRouter.get('/worker/withdrawals', requireMobileAuth, async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    if (!workerId) throw new ForbiddenError('Worker profile required');

    const withdrawals = await prisma.withdrawalRequest.findMany({
      where: { workerId },
      orderBy: { requestedAt: 'desc' },
      take: 50
    });
    sendSuccess(res, withdrawals);
  } catch (err) {
    next(err);
  }
});

mobilePaymentsRouter.post(
  '/worker/withdrawals',
  requireMobileAuth,
  validate({ body: withdrawalSchema }),
  async (req, res, next) => {
    try {
      const workerId = req.mobileUser!.workerProfileId;
      if (!workerId) throw new ForbiddenError('Worker profile required');

      const input = req.body as z.infer<typeof withdrawalSchema>;
      const existing = await prisma.withdrawalRequest.findUnique({
        where: { idempotencyKey: input.idempotencyKey }
      });
      if (existing) {
        sendSuccess(res, existing);
        return;
      }

      const withdrawal = await prisma.$transaction(async (tx) => {
        const wallet = await tx.workerWallet.upsert({
          where: { workerId },
          update: {},
          create: { workerId }
        });

        const available = Number(wallet.availableBalancePkr);
        if (input.amountPkr > available) {
          throw new ValidationError(
            `Requested amount (PKR ${input.amountPkr}) exceeds available balance (PKR ${available}).`
          );
        }

        // Atomic conditional debit prevents concurrent double-spend withdrawals
        let nextBalance = Number((available - input.amountPkr).toFixed(2));
        if (tx.workerWallet.updateMany) {
          const debited = await tx.workerWallet.updateMany({
            where: { id: wallet.id, availableBalancePkr: { gte: input.amountPkr } },
            data: {
              availableBalancePkr: { decrement: input.amountPkr },
              withdrawnAmountPkr: { increment: input.amountPkr }
            }
          });
          if (debited.count === 0) {
            throw new ValidationError(
              `Requested amount (PKR ${input.amountPkr}) exceeds available balance.`
            );
          }
          const updatedWallet = await tx.workerWallet.findUnique({ where: { id: wallet.id } });
          if (updatedWallet) {
            nextBalance = Number(updatedWallet.availableBalancePkr);
          }
        } else {
          await tx.workerWallet.update({
            where: { id: wallet.id },
            data: {
              availableBalancePkr: nextBalance,
              withdrawnAmountPkr: { increment: input.amountPkr }
            }
          });
        }

        const reqRecord = await tx.withdrawalRequest.create({
          data: {
            workerId,
            walletId: wallet.id,
            amountPkr: input.amountPkr,
            method: input.method,
            accountTitle: input.accountTitle,
            accountNumberMasked: maskMobileAccount(input.accountNumber),
            status: 'PENDING',
            idempotencyKey: input.idempotencyKey
          }
        });

        await tx.ledgerEntry.create({
          data: {
            walletId: wallet.id,
            withdrawalId: reqRecord.id,
            type: 'WITHDRAWAL_DEBIT',
            amountPkr: -input.amountPkr,
            balanceAfterPkr: nextBalance,
            description: `Withdrawal request via ${input.method} (${reqRecord.accountNumberMasked})`,
            idempotencyKey: `wd-${reqRecord.id}`
          }
        });

        return reqRecord;
      });

      sendSuccess(res, withdrawal, 201);
    } catch (err) {
      next(err);
    }
  }
);
