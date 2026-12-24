import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const createReportSchema = z.object({
  category: z.enum([
    'FRAUD',
    'HARASSMENT',
    'FAKE_PROFILE',
    'SCAM_PAYMENT',
    'INAPPROPRIATE_CONTENT',
    'SPAM',
    'OTHER'
  ]),
  targetUserId: z.string().min(1).optional(),
  targetJobId: z.string().min(1).optional(),
  targetReviewId: z.string().min(1).optional(),
  description: z.string().trim().min(5).max(1500)
});

const blockUserSchema = z.object({
  blockedUserId: z.string().min(1),
  reason: z.string().trim().max(300).optional()
});

export const mobileSafetyRouter = Router();
mobileSafetyRouter.use(requireMobileAuth);

/**
 * Play Store UGC Safety: submit a user/job/review report for admin moderation.
 */
mobileSafetyRouter.post('/reports', validate({ body: createReportSchema }), async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const input = req.body as z.infer<typeof createReportSchema>;

    if (!input.targetUserId && !input.targetJobId && !input.targetReviewId) {
      throw new ConflictError('Specify a user, job, or review to report.');
    }

    if (input.targetUserId === me.userId) {
      throw new ConflictError('You cannot report your own account.');
    }

    if (input.targetUserId) {
      const target = await prisma.user.findUnique({ where: { id: input.targetUserId }, select: { id: true } });
      if (!target) throw new NotFoundError('Reported user not found');
    }

    const targetType = input.targetUserId ? 'USER' : input.targetJobId ? 'JOB' : 'REVIEW';
    const targetId = (input.targetUserId ?? input.targetJobId ?? input.targetReviewId)!;

    const report = await prisma.report.create({
      data: {
        reporterId: me.userId,
        reportedUserId: input.targetUserId ?? null,
        targetType,
        targetId,
        category: input.category,
        description: input.description,
        priority: input.category === 'SCAM_PAYMENT' || input.category === 'HARASSMENT' ? 'HIGH' : 'MEDIUM',
        status: 'OPEN'
      }
    });

    sendSuccess(res, { id: report.id, status: report.status }, 201);
  } catch (err) {
    next(err);
  }
});

/**
 * Play Store UGC Safety: list users blocked by the authenticated user.
 */
mobileSafetyRouter.get('/blocks', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const blocks = await prisma.blockedUser.findMany({
      where: { blockerId: me.userId },
      orderBy: { createdAt: 'desc' },
      include: {
        blocked: {
          select: { id: true, fullName: true, avatarUrl: true, city: true, accountType: true }
        }
      }
    });
    sendSuccess(
      res,
      blocks.map((b) => ({
        id: b.id,
        blockedUserId: b.blockedId,
        reason: b.reason,
        createdAt: b.createdAt,
        user: b.blocked
      }))
    );
  } catch (err) {
    next(err);
  }
});

mobileSafetyRouter.post('/blocks', validate({ body: blockUserSchema }), async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const input = req.body as z.infer<typeof blockUserSchema>;
    if (input.blockedUserId === me.userId) {
      throw new ConflictError('You cannot block yourself.');
    }

    const target = await prisma.user.findUnique({
      where: { id: input.blockedUserId },
      select: { id: true }
    });
    if (!target) throw new NotFoundError('User not found');

    const block = await prisma.blockedUser.upsert({
      where: {
        blockerId_blockedId: { blockerId: me.userId, blockedId: input.blockedUserId }
      },
      update: { reason: input.reason ?? null },
      create: {
        blockerId: me.userId,
        blockedId: input.blockedUserId,
        reason: input.reason ?? null
      }
    });

    sendSuccess(res, block, 201);
  } catch (err) {
    next(err);
  }
});

mobileSafetyRouter.delete('/blocks/:blockedUserId', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    await prisma.blockedUser.deleteMany({
      where: { blockerId: me.userId, blockedId: String(req.params.blockedUserId) }
    });
    sendSuccess(res, { unblocked: true });
  } catch (err) {
    next(err);
  }
});
