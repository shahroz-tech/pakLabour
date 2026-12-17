import { Router } from 'express';
import { DisputeType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { createNotification } from '../notifications/notification.service';
import { analyzeReviewSentiment } from '../nlp/sentiment.service';
import { recomputeWorkerRecommendationScore } from '../ranking/ranking.service';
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

      const customer = await prisma.customerProfile.findUnique({
        where: { id: job.customerId },
        select: { userId: true }
      });
      if (customer) {
        await createNotification({
          userId: customer.userId,
          type: 'NEW_BID',
          title: 'New proposal received',
          body: `You received a new proposal of Rs ${Number(input.proposedAmountPkr).toLocaleString()} for "${job.title}".`,
          metadata: { deepLink: `/jobs/${job.id}`, jobId: job.id, bidId: bid.id },
          dedupeKey: `new-bid:${bid.id}`
        });
      }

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
          worker: { select: { userId: true } },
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
            status: 'IN_PROGRESS',
            orderStatus: 'ACTIVE',
            paymentStatus: 'UNPAID',
            startDate: new Date(),
            milestones: {
              create: chosenMilestones.map((m, idx) => ({
                sequenceNumber: idx + 1,
                title: m.title,
                description: m.description,
                deliverables: m.deliverables,
                amountPkr: m.amountPkr,
                // First milestone starts active; subsequent milestones stay locked (DRAFT)
                // until the prior milestone is work-approved AND payment-confirmed.
                status: idx === 0 ? 'IN_PROGRESS' : 'DRAFT',
                paymentStatus: 'UNPAID',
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

      await createNotification({
        userId: bid.worker.userId,
        type: 'BID_ACCEPTED',
        title: 'Congratulations! Your bid was accepted',
        body: `A new order has been created for "${order.job.title}". Open PakLabour to view the order and start work.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id },
        dedupeKey: `bid-accepted:${bid.id}`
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
    if (milestone.sequenceNumber && milestone.sequenceNumber > 1) {
      const priorUnfinished = await prisma.projectMilestone.findFirst({
        where: {
          projectId: order.id,
          sequenceNumber: { lt: milestone.sequenceNumber },
          OR: [
            { status: { notIn: ['APPROVED', 'PAYMENT_RELEASED'] } },
            { paymentStatus: { not: 'CONFIRMED' } }
          ]
        }
      });
      if (priorUnfinished) {
        throw new ConflictError(
          'Complete work approval and confirm payment for the previous milestone before starting the next milestone.'
        );
      }
    }
    if (!['IN_PROGRESS', 'FUNDED'].includes(milestone.status)) {
      throw new ConflictError('This part of the job is not ready to start.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const m = await tx.projectMilestone.update({
        where: { id: milestone.id },
        data: { status: 'IN_PROGRESS', startedAt: milestone.startedAt ?? new Date() }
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
      const order = await prisma.project.findUnique({
        where: { id: String(req.params.orderId) },
        include: {
          customer: { select: { userId: true } },
          job: { select: { title: true } }
        }
      });
      if (!order) throw new NotFoundError('Order not found');
      if (order.workerId !== req.mobileUser!.workerProfileId) {
        throw new ForbiddenError('Only the assigned worker can submit milestone work');
      }

      const milestone = await prisma.projectMilestone.findFirst({
        where: { id: String(req.params.milestoneId), projectId: order.id }
      });
      if (!milestone) throw new NotFoundError('Milestone not found');
      if (milestone.sequenceNumber && milestone.sequenceNumber > 1) {
        const priorUnfinished = await prisma.projectMilestone.findFirst({
          where: {
            projectId: order.id,
            sequenceNumber: { lt: milestone.sequenceNumber },
            OR: [
              { status: { notIn: ['APPROVED', 'PAYMENT_RELEASED'] } },
              { paymentStatus: { not: 'CONFIRMED' } }
            ]
          }
        });
        if (priorUnfinished) {
          throw new ConflictError(
            'Complete work approval and confirm payment for the previous milestone before submitting this milestone.'
          );
        }
      }
      if (!['FUNDED', 'IN_PROGRESS', 'REVISION_REQUESTED'].includes(milestone.status)) {
        throw new ConflictError('This part of the job cannot be submitted right now.');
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

      await createNotification({
        userId: order.customer.userId,
        type: 'WORK_SUBMITTED',
        title: 'Work submitted for review',
        body: `The worker submitted "${milestone.title}" for "${order.job.title}". Open PakLabour to review it.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, milestoneId: milestone.id },
        dedupeKey: `work-submitted:${milestone.id}:${updated.submittedAt?.getTime() ?? Date.now()}`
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
      include: {
        milestones: true,
        worker: { select: { userId: true } },
        job: { select: { title: true } }
      }
    });
    if (!order) throw new NotFoundError('Order not found');
    if (order.customerId !== req.mobileUser!.customerProfileId) {
      throw new ForbiddenError('Only the order customer can approve completed milestone work');
    }

    const milestone = order.milestones.find((m) => m.id === String(req.params.milestoneId));
    if (!milestone) throw new NotFoundError('Milestone not found');
    if (milestone.status !== 'SUBMITTED') {
      throw new ConflictError('Only submitted work can be approved.');
    }

    const updated = await prisma.projectMilestone.update({
      where: { id: milestone.id },
      data: { status: 'APPROVED', approvedAt: new Date() }
    });

    await createNotification({
      userId: order.worker.userId,
      type: 'WORK_APPROVED',
      title: 'Work approved',
      body: `The customer approved "${milestone.title}" for "${order.job.title}". You can expect the payment now.`,
      metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, milestoneId: milestone.id },
      dedupeKey: `work-approved:${milestone.id}`
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

mobileOrdersRouter.post(
  '/orders/:orderId/milestones/:milestoneId/revision',
  validate({ body: revisionSchema }),
  async (req, res, next) => {
    try {
      const order = await prisma.project.findUnique({
        where: { id: String(req.params.orderId) },
        include: { worker: { select: { userId: true } }, job: { select: { title: true } } }
      });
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

      await createNotification({
        userId: order.worker.userId,
        type: 'REVISION_REQUESTED',
        title: 'Changes requested',
        body: `The customer asked for changes on "${milestone.title}" for "${order.job.title}". Open PakLabour to review the request.`,
        metadata: { deepLink: `/orders/${order.id}`, orderId: order.id, milestoneId: milestone.id },
        dedupeKey: `revision-requested:${milestone.id}:${updated.revisionCount}`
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

      // Local, API-free sentiment analysis (English lexicon). Never blocks review creation.
      try {
        const sentiment = analyzeReviewSentiment({ text: comment, rating });
        await prisma.sentimentAnalysis.create({
          data: {
            reviewId: review.id,
            label: sentiment.label,
            confidence: sentiment.confidence,
            modelVersion: sentiment.modelVersion,
            processingTimeMs: sentiment.processingTimeMs,
            status: 'COMPLETED',
            analyzedAt: new Date(),
            comparativeScore: sentiment.comparativeScore,
            positiveWords: sentiment.positiveWords,
            negativeWords: sentiment.negativeWords,
            languageSupported: sentiment.languageSupported,
            languageNote: sentiment.languageNote
          }
        });
      } catch {
        // A review is still valid even if local sentiment analysis fails.
      }

      // Refresh the worker's persisted ranking score from stored data.
      try {
        await recomputeWorkerRecommendationScore(order.workerId);
      } catch {
        // Ranking refresh is best-effort and must not fail the review request.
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

    const updated = await prisma.bid.update({
      where: { id: bidId },
      data: { status: 'REJECTED' }
    });

    await createNotification({
      userId: bid.worker.userId,
      type: 'BID_REJECTED',
      title: 'Proposal Not Selected',
      body: `Your proposal for "${bid.job.title}" was not selected by the customer.`,
      metadata: { deepLink: `/jobs/${bid.job.id}`, jobId: bid.job.id },
      dedupeKey: `bid-rejected:${bid.id}`
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});
