import { Router } from 'express';
import { DisputeType } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const milestonePlanItemSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().min(3).max(1000),
  amountPkr: z.coerce.number().positive(),
  expectedCompletionDate: z.string().optional(),
  deliverables: z.string().trim().max(500).optional()
});

const submitBidSchema = z.object({
  proposedAmountPkr: z.coerce.number().positive(),
  estimatedDurationDays: z.coerce.number().int().positive().max(365),
  message: z.string().trim().max(1500).optional(),
  relevantExperience: z.string().trim().max(1000).optional(),
  attachmentUrls: z.array(z.string().url()).default([]),
  proposedMilestones: z.array(milestonePlanItemSchema).optional()
});

const acceptBidSchema = z.object({
  contractTerms: z.string().trim().max(2000).optional(),
  milestones: z.array(milestonePlanItemSchema).min(1).optional()
});

const submitMilestoneSchema = z.object({
  notes: z.string().trim().min(3).max(2000),
  photoUrls: z.array(z.string().url()).default([])
});

const revisionSchema = z.object({
  explanation: z.string().trim().min(5).max(1000),
  requiredCorrections: z.string().trim().min(5).max(1000),
  photoUrls: z.array(z.string().url()).default([])
});

const disputeSchema = z.object({
  milestoneId: z.string().optional(),
  type: z.nativeEnum(DisputeType),
  summary: z.string().trim().min(10).max(2000),
  evidenceUrls: z.array(z.string().url()).default([])
});

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(2000)
});

export function validateMilestoneTotal(
  totalAmount: number,
  milestones: Array<{ amountPkr: number }>
): boolean {
  const sum = milestones.reduce((acc, m) => acc + Number(m.amountPkr), 0);
  return Math.abs(sum - Number(totalAmount)) < 0.01;
}

export const mobileOrdersRouter = Router();
mobileOrdersRouter.use(requireMobileAuth);

mobileOrdersRouter.post(
  '/jobs/:jobId/bids',
  validate({ body: submitBidSchema }),
  async (req, res, next) => {
    try {
      const workerId = req.mobileUser!.workerProfileId;
      if (!workerId) throw new ForbiddenError('Worker profile required to submit a proposal');

      const jobId = String(req.params.jobId);
      const job = await prisma.job.findFirst({
        where: { id: jobId, deletedAt: null, status: 'OPEN', moderationStatus: 'APPROVED' }
      });
      if (!job) throw new NotFoundError('Open job not found');

      const input = req.body as z.infer<typeof submitBidSchema>;
      if (input.proposedMilestones && input.proposedMilestones.length > 0) {
        if (!validateMilestoneTotal(input.proposedAmountPkr, input.proposedMilestones)) {
          throw new ValidationError(
            'Milestone amounts must add up exactly to your proposed total price.'
          );
        }
      }

      const bid = await prisma.bid.create({
        data: {
          jobId,
          workerId,
          proposedAmountPkr: input.proposedAmountPkr,
          estimatedDurationDays: input.estimatedDurationDays,
          message: input.message,
          relevantExperience: input.relevantExperience,
          attachmentUrls: input.attachmentUrls,
          proposedMilestones:
            input.proposedMilestones && input.proposedMilestones.length > 0
              ? {
                  create: input.proposedMilestones.map((m, idx) => ({
                    sequenceNumber: idx + 1,
                    title: m.title,
                    description: m.description,
                    amountPkr: m.amountPkr,
                    expectedCompletionDate: m.expectedCompletionDate
                      ? new Date(m.expectedCompletionDate)
                      : null
                  }))
                }
              : undefined
        },
        include: { proposedMilestones: { orderBy: { sequenceNumber: 'asc' } } }
      });

      sendSuccess(res, bid, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.get('/jobs/:jobId/bids', async (req, res, next) => {
  try {
    const jobId = String(req.params.jobId);
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundError('Job not found');
    if (job.customerId !== req.mobileUser!.customerProfileId) {
      throw new ForbiddenError('Only the job owner can view all submitted bids');
    }

    const bids = await prisma.bid.findMany({
      where: { jobId },
      orderBy: { createdAt: 'desc' },
      include: {
        worker: {
          select: {
            id: true,
            headline: true,
            experienceYears: true,
            averageRating: true,
            totalReviews: true,
            completedJobsCount: true,
            verificationStatus: true,
            user: { select: { id: true, fullName: true, avatarUrl: true, city: true } }
          }
        },
        proposedMilestones: { orderBy: { sequenceNumber: 'asc' } }
      }
    });
    sendSuccess(res, bids);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post(
  '/bids/:bidId/accept',
  validate({ body: acceptBidSchema }),
  async (req, res, next) => {
    try {
      const customerId = req.mobileUser!.customerProfileId;
      if (!customerId) throw new ForbiddenError('Customer profile required');

      const bidId = String(req.params.bidId);
      const bid = await prisma.bid.findUnique({
        where: { id: bidId },
        include: {
          job: true,
          proposedMilestones: { orderBy: { sequenceNumber: 'asc' } }
        }
      });
      if (!bid) throw new NotFoundError('Proposal not found');
      if (bid.job.customerId !== customerId) {
        throw new ForbiddenError('Only the job owner can accept a proposal');
      }
      if (bid.status !== 'PENDING' || bid.job.status !== 'OPEN') {
        throw new ConflictError('Proposal or job is no longer open');
      }

      const body = req.body as z.infer<typeof acceptBidSchema>;
      const agreedAmount = Number(bid.proposedAmountPkr);
      const chosenMilestones =
        body.milestones && body.milestones.length > 0
          ? body.milestones
          : bid.proposedMilestones.length > 0
            ? bid.proposedMilestones.map((m) => ({
                title: m.title,
                description: m.description,
                amountPkr: Number(m.amountPkr),
                expectedCompletionDate: m.expectedCompletionDate?.toISOString(),
                deliverables: undefined
              }))
            : [
                {
                  title: 'Full Project Work',
                  description: bid.job.description.slice(0, 300),
                  amountPkr: agreedAmount,
                  expectedCompletionDate: undefined,
                  deliverables: undefined
                }
              ];

      if (!validateMilestoneTotal(agreedAmount, chosenMilestones)) {
        throw new ValidationError('Order milestone amounts must equal the agreed project amount.');
      }

      const commissionRate = 0.05;
      const platformCommissionPkr = Number((agreedAmount * commissionRate).toFixed(2));
      const orderRef = `PL-ORD-${Date.now()}`;

      const order = await prisma.$transaction(async (tx) => {
        await tx.bid.update({ where: { id: bidId }, data: { status: 'ACCEPTED' } });
        await tx.bid.updateMany({
          where: { jobId: bid.jobId, id: { not: bidId }, status: 'PENDING' },
          data: { status: 'REJECTED' }
        });
        await tx.job.update({
          where: { id: bid.jobId },
          data: { status: 'IN_PROGRESS' }
        });

        return tx.project.create({
          data: {
            orderRef,
            jobId: bid.jobId,
            acceptedBidId: bid.id,
            customerId,
            workerId: bid.workerId,
            agreedAmountPkr: agreedAmount,
            platformCommissionPkr,
            contractTerms: body.contractTerms,
            scopeOfWork: bid.job.description,
            status: 'AWAITING_START',
            orderStatus: 'AWAITING_PAYMENT',
            milestones: {
              create: chosenMilestones.map((m, idx) => ({
                sequenceNumber: idx + 1,
                title: m.title,
                description: m.description,
                deliverables: m.deliverables,
                amountPkr: m.amountPkr,
                status: 'AWAITING_FUNDING',
                expectedEndDate: m.expectedCompletionDate ? new Date(m.expectedCompletionDate) : null
              }))
            }
          },
          include: {
            milestones: { orderBy: { sequenceNumber: 'asc' } },
            job: { select: { title: true, city: true } }
          }
        });
      });

      sendSuccess(res, order, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.get('/orders', async (req, res, next) => {
  try {
    const { customerProfileId, workerProfileId, activeRole } = req.mobileUser!;
    const roleFilter =
      activeRole === 'WORKER' && workerProfileId
        ? { workerId: workerProfileId }
        : customerProfileId
          ? { customerId: customerProfileId }
          : null;

    if (!roleFilter) {
      sendSuccess(res, []);
      return;
    }

    const orders = await prisma.project.findMany({
      where: roleFilter,
      orderBy: { createdAt: 'desc' },
      include: {
        job: { select: { id: true, title: true, city: true } },
        customer: { select: { user: { select: { id: true, fullName: true } } } },
        worker: { select: { user: { select: { id: true, fullName: true } } } },
        milestones: { orderBy: { sequenceNumber: 'asc' } }
      }
    });

    sendSuccess(res, orders);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.get('/orders/:orderId', async (req, res, next) => {
  try {
    const order = await prisma.project.findUnique({
      where: { id: String(req.params.orderId) },
      include: {
        job: { select: { id: true, title: true, description: true, city: true } },
        customer: { select: { id: true, user: { select: { id: true, fullName: true, phone: true } } } },
        worker: { select: { id: true, user: { select: { id: true, fullName: true, phone: true } } } },
        milestones: {
          orderBy: { sequenceNumber: 'asc' },
          include: {
            submissions: { orderBy: { createdAt: 'desc' } },
            revisions: { orderBy: { createdAt: 'desc' } },
            payments: { orderBy: { createdAt: 'desc' } }
          }
        },
        disputes: { orderBy: { createdAt: 'desc' } },
        reviews: true
      }
    });

    if (!order) throw new NotFoundError('Order not found');
    const isParty =
      order.customerId === req.mobileUser!.customerProfileId ||
      order.workerId === req.mobileUser!.workerProfileId;
    if (!isParty) throw new ForbiddenError('Not authorized to access this order');

    sendSuccess(res, order);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post('/orders/:orderId/milestones/:milestoneId/start', async (req, res, next) => {
  try {
    const order = await prisma.project.findUnique({ where: { id: String(req.params.orderId) } });
    if (!order) throw new NotFoundError('Order not found');
    if (order.workerId !== req.mobileUser!.workerProfileId) {
      throw new ForbiddenError('Only the assigned worker can start work');
    }

    const milestone = await prisma.projectMilestone.findFirst({
      where: { id: String(req.params.milestoneId), projectId: order.id }
    });
    if (!milestone) throw new NotFoundError('Milestone not found');
    if (milestone.status !== 'FUNDED') {
      throw new ConflictError('Milestone must be funded by the customer before work can start.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const m = await tx.projectMilestone.update({
        where: { id: milestone.id },
        data: { status: 'IN_PROGRESS', startedAt: new Date() }
      });
      await tx.project.update({
        where: { id: order.id },
        data: { status: 'IN_PROGRESS', orderStatus: 'IN_PROGRESS', startDate: order.startDate ?? new Date() }
      });
      return m;
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post(
  '/orders/:orderId/milestones/:milestoneId/submit',
  validate({ body: submitMilestoneSchema }),
  async (req, res, next) => {
    try {
      const order = await prisma.project.findUnique({ where: { id: String(req.params.orderId) } });
      if (!order) throw new NotFoundError('Order not found');
      if (order.workerId !== req.mobileUser!.workerProfileId) {
        throw new ForbiddenError('Only the assigned worker can submit milestone work');
      }

      const milestone = await prisma.projectMilestone.findFirst({
        where: { id: String(req.params.milestoneId), projectId: order.id }
      });
      if (!milestone) throw new NotFoundError('Milestone not found');
      if (!['FUNDED', 'IN_PROGRESS', 'REVISION_REQUESTED'].includes(milestone.status)) {
        throw new ConflictError('Unfunded or locked milestones cannot be submitted.');
      }

      const { notes, photoUrls } = req.body as z.infer<typeof submitMilestoneSchema>;
      const updated = await prisma.$transaction(async (tx) => {
        await tx.milestoneSubmission.create({
          data: {
            milestoneId: milestone.id,
            workerId: order.workerId,
            notes,
            photoUrls
          }
        });
        const m = await tx.projectMilestone.update({
          where: { id: milestone.id },
          data: { status: 'SUBMITTED', submittedAt: new Date() }
        });
        await tx.project.update({
          where: { id: order.id },
          data: { orderStatus: 'DELIVERED' }
        });
        return m;
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.post('/orders/:orderId/milestones/:milestoneId/approve', async (req, res, next) => {
  try {
    const order = await prisma.project.findUnique({
      where: { id: String(req.params.orderId) },
      include: { milestones: true }
    });
    if (!order) throw new NotFoundError('Order not found');
    if (order.customerId !== req.mobileUser!.customerProfileId) {
      throw new ForbiddenError('Only the order customer can approve completed milestone work');
    }

    const milestone = order.milestones.find((m) => m.id === String(req.params.milestoneId));
    if (!milestone) throw new NotFoundError('Milestone not found');
    if (milestone.status !== 'SUBMITTED') {
      throw new ConflictError('Only submitted funded milestones can be approved for release.');
    }

    const grossAmount = Number(milestone.amountPkr);
    const commission = Number((grossAmount * 0.05).toFixed(2));
    const netWorkerEarning = Number((grossAmount - commission).toFixed(2));

    const result = await prisma.$transaction(async (tx) => {
      const m = await tx.projectMilestone.update({
        where: { id: milestone.id },
        data: { status: 'PAYMENT_RELEASED', approvedAt: new Date(), releasedAt: new Date() }
      });

      const wallet = await tx.workerWallet.upsert({
        where: { workerId: order.workerId },
        update: {},
        create: { workerId: order.workerId }
      });

      const nextPending = Math.max(0, Number(wallet.pendingEarningsPkr) - netWorkerEarning);
      const nextAvailable = Number(wallet.availableBalancePkr) + netWorkerEarning;

      await tx.workerWallet.update({
        where: { id: wallet.id },
        data: {
          pendingEarningsPkr: nextPending,
          availableBalancePkr: nextAvailable,
          totalEarnedPkr: { increment: netWorkerEarning },
          platformCommissionTotalPkr: { increment: commission }
        }
      });

      await tx.ledgerEntry.create({
        data: {
          walletId: wallet.id,
          projectId: order.id,
          milestoneId: milestone.id,
          type: 'WORKER_AVAILABLE_EARNING',
          amountPkr: netWorkerEarning,
          balanceAfterPkr: nextAvailable,
          description: `Milestone "${milestone.title}" approved`,
          idempotencyKey: `release-${milestone.id}`
        }
      });

      const allDone = order.milestones.every((item) =>
        item.id === milestone.id ? true : item.status === 'PAYMENT_RELEASED'
      );

      if (allDone) {
        await tx.project.update({
          where: { id: order.id },
          data: { status: 'COMPLETED', orderStatus: 'COMPLETED', completedAt: new Date() }
        });
        await tx.job.update({ where: { id: order.jobId }, data: { status: 'COMPLETED' } });
        await tx.workerProfile.update({
          where: { id: order.workerId },
          data: { completedJobsCount: { increment: 1 } }
        });
      } else {
        await tx.project.update({
          where: { id: order.id },
          data: { orderStatus: 'ACTIVE' }
        });
      }

      return m;
    });

    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post(
  '/orders/:orderId/milestones/:milestoneId/revision',
  validate({ body: revisionSchema }),
  async (req, res, next) => {
    try {
      const order = await prisma.project.findUnique({ where: { id: String(req.params.orderId) } });
      if (!order) throw new NotFoundError('Order not found');
      if (order.customerId !== req.mobileUser!.customerProfileId) {
        throw new ForbiddenError('Only the order customer can request revisions');
      }

      const milestone = await prisma.projectMilestone.findFirst({
        where: { id: String(req.params.milestoneId), projectId: order.id }
      });
      if (!milestone) throw new NotFoundError('Milestone not found');
      if (milestone.status !== 'SUBMITTED') {
        throw new ConflictError('Revisions can only be requested on submitted work');
      }
      if (milestone.revisionCount >= milestone.maxRevisions) {
        throw new ConflictError('Maximum revision limit reached. You may open a dispute if unresolved.');
      }

      const { explanation, requiredCorrections, photoUrls } = req.body as z.infer<typeof revisionSchema>;
      const updated = await prisma.$transaction(async (tx) => {
        await tx.milestoneRevision.create({
          data: {
            milestoneId: milestone.id,
            requestedById: req.mobileUser!.userId,
            explanation,
            requiredCorrections,
            photoUrls
          }
        });
        await tx.project.update({ where: { id: order.id }, data: { orderStatus: 'REVISION_REQUESTED' } });
        return tx.projectMilestone.update({
          where: { id: milestone.id },
          data: { status: 'REVISION_REQUESTED', revisionCount: { increment: 1 } }
        });
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.post(
  '/orders/:orderId/disputes',
  validate({ body: disputeSchema }),
  async (req, res, next) => {
    try {
      const order = await prisma.project.findUnique({ where: { id: String(req.params.orderId) } });
      if (!order) throw new NotFoundError('Order not found');
      const isParty =
        order.customerId === req.mobileUser!.customerProfileId ||
        order.workerId === req.mobileUser!.workerProfileId;
      if (!isParty) throw new ForbiddenError('Not authorized for this order');

      const input = req.body as z.infer<typeof disputeSchema>;
      const dispute = await prisma.$transaction(async (tx) => {
        const d = await tx.dispute.create({
          data: {
            projectId: order.id,
            milestoneId: input.milestoneId ?? null,
            openedById: req.mobileUser!.userId,
            type: input.type,
            summary: input.summary,
            evidenceUrls: input.evidenceUrls
          }
        });
        if (input.milestoneId) {
          await tx.projectMilestone.updateMany({
            where: { id: input.milestoneId, projectId: order.id },
            data: { status: 'DISPUTED' }
          });
        }
        await tx.project.update({
          where: { id: order.id },
          data: { status: 'DISPUTED', orderStatus: 'DISPUTED' }
        });
        return d;
      });

      sendSuccess(res, dispute, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.post(
  '/orders/:orderId/reviews',
  validate({ body: reviewSchema }),
  async (req, res, next) => {
    try {
      const customerId = req.mobileUser!.customerProfileId;
      const order = await prisma.project.findUnique({ where: { id: String(req.params.orderId) } });
      if (!order) throw new NotFoundError('Order not found');
      if (order.customerId !== customerId) throw new ForbiddenError('Only the order customer can leave a review');
      if (order.orderStatus !== 'COMPLETED') {
        throw new ConflictError('Reviews can only be submitted after order completion.');
      }

      const existing = await prisma.review.findFirst({ where: { projectId: order.id } });
      if (existing) throw new ConflictError('A review has already been submitted for this order.');

      const { rating, comment } = req.body as z.infer<typeof reviewSchema>;
      const review = await prisma.$transaction(async (tx) => {
        const created = await tx.review.create({
          data: {
            projectId: order.id,
            customerId,
            workerId: order.workerId,
            rating,
            comment
          }
        });
        const agg = await tx.review.aggregate({
          where: { workerId: order.workerId, moderationStatus: 'APPROVED' },
          _avg: { rating: true },
          _count: { _all: true }
        });
        await tx.workerProfile.update({
          where: { id: order.workerId },
          data: {
            averageRating: Number((agg._avg.rating ?? rating).toFixed(2)),
            totalReviews: agg._count._all
          }
        });
        return created;
      });

      // Best-effort non-blocking NLP sentiment classification
      try {
        const resp = await fetch(`${env.NLP_SERVICE_URL}/analyze-sentiment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ review_id: review.id, text: comment, rating })
        });
        if (resp.ok) {
          const nlp = (await resp.json()) as {
            label: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
            confidence: number;
            model_version: string;
            processing_time_ms: number;
          };
          await prisma.sentimentAnalysis.create({
            data: {
              reviewId: review.id,
              label: nlp.label,
              confidence: nlp.confidence,
              modelVersion: nlp.model_version,
              processingTimeMs: nlp.processing_time_ms,
              status: 'COMPLETED',
              analyzedAt: new Date()
            }
          });
        }
      } catch {
        // Gracefully remain unanalyzed when NLP service is unavailable
      }

      sendSuccess(res, review, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.get('/bids/my', async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    if (!workerId) throw new ForbiddenError('Worker profile required');

    const bids = await prisma.bid.findMany({
      where: { workerId },
      orderBy: { createdAt: 'desc' },
      include: {
        job: {
          select: {
            id: true,
            title: true,
            city: true,
            budgetPkr: true,
            status: true,
            category: { select: { id: true, name: true } },
            customer: { select: { user: { select: { id: true, fullName: true } } } }
          }
        },
        proposedMilestones: { orderBy: { sequenceNumber: 'asc' } }
      }
    });
    sendSuccess(res, bids);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.patch(
  '/bids/:bidId',
  validate({ body: submitBidSchema.partial() }),
  async (req, res, next) => {
    try {
      const workerId = req.mobileUser!.workerProfileId;
      if (!workerId) throw new ForbiddenError('Worker profile required');

      const bidId = String(req.params.bidId);
      const bid = await prisma.bid.findUnique({ where: { id: bidId } });
      if (!bid) throw new NotFoundError('Bid not found');
      if (bid.workerId !== workerId) throw new ForbiddenError('Only bid owner can edit this proposal');
      if (bid.status !== 'PENDING') throw new ConflictError('Only pending proposals can be edited');

      const input = req.body as z.infer<ReturnType<typeof submitBidSchema.partial>>;
      const effectiveTotal = input.proposedAmountPkr ?? Number(bid.proposedAmountPkr);
      if (input.proposedMilestones && input.proposedMilestones.length > 0) {
        if (!validateMilestoneTotal(effectiveTotal, input.proposedMilestones)) {
          throw new ValidationError('Milestone amounts must add up exactly to your proposed total price.');
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (input.proposedMilestones) {
          await tx.proposalMilestone.deleteMany({ where: { bidId } });
        }
        return tx.bid.update({
          where: { id: bidId },
          data: {
            ...(input.proposedAmountPkr !== undefined ? { proposedAmountPkr: input.proposedAmountPkr } : {}),
            ...(input.estimatedDurationDays !== undefined ? { estimatedDurationDays: input.estimatedDurationDays } : {}),
            ...(input.message !== undefined ? { message: input.message } : {}),
            ...(input.relevantExperience !== undefined ? { relevantExperience: input.relevantExperience } : {}),
            ...(input.proposedMilestones
              ? {
                  proposedMilestones: {
                    create: input.proposedMilestones.map((m, idx) => ({
                      sequenceNumber: idx + 1,
                      title: m.title,
                      description: m.description,
                      amountPkr: m.amountPkr,
                      expectedCompletionDate: m.expectedCompletionDate ? new Date(m.expectedCompletionDate) : null,
                      deliverables: m.deliverables
                    }))
                  }
                }
              : {})
          },
          include: { proposedMilestones: { orderBy: { sequenceNumber: 'asc' } } }
        });
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

mobileOrdersRouter.post('/bids/:bidId/withdraw', async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    if (!workerId) throw new ForbiddenError('Worker profile required');

    const bidId = String(req.params.bidId);
    const bid = await prisma.bid.findUnique({ where: { id: bidId } });
    if (!bid) throw new NotFoundError('Bid not found');
    if (bid.workerId !== workerId) throw new ForbiddenError('Only bid owner can withdraw this proposal');
    if (bid.status !== 'PENDING') throw new ConflictError('Only pending proposals can be withdrawn');

    const updated = await prisma.bid.update({
      where: { id: bidId },
      data: { status: 'WITHDRAWN' }
    });
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post('/bids/:bidId/reject', async (req, res, next) => {
  try {
    const customerId = req.mobileUser!.customerProfileId;
    if (!customerId) throw new ForbiddenError('Customer profile required');

    const bidId = String(req.params.bidId);
    const bid = await prisma.bid.findUnique({
      where: { id: bidId },
      include: {
        job: { select: { id: true, title: true, customerId: true } },
        worker: { select: { userId: true } }
      }
    });
    if (!bid) throw new NotFoundError('Bid not found');
    if (bid.job.customerId !== customerId) throw new ForbiddenError('Only the job owner can reject bids');
    if (bid.status !== 'PENDING') throw new ConflictError('Only pending bids can be rejected');

    const updated = await prisma.$transaction(async (tx) => {
      const nextBid = await tx.bid.update({
        where: { id: bidId },
        data: { status: 'REJECTED' }
      });
      await tx.notification.create({
        data: {
          userId: bid.worker.userId,
          type: 'BID_REJECTED',
          title: 'Proposal Not Selected',
          body: `Your proposal for "${bid.job.title}" was not selected by the customer.`,
          metadata: { deepLink: `/jobs/${bid.job.id}`, jobId: bid.job.id }
        }
      });
      return nextBid;
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});
