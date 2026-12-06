import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const openConversationSchema = z.object({
  jobId: z.string().min(1)
});

const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  imageUrl: z.string().url().optional()
});

const createTicketSchema = z.object({
  category: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(2000)
});

export const mobileCommsRouter = Router();

mobileCommsRouter.get('/content/public', async (_req, res, next) => {
  try {
    const items = await prisma.cmsContent.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { updatedAt: 'desc' }
    });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.use(requireMobileAuth);

mobileCommsRouter.get('/conversations', async (req, res, next) => {
  try {
    const { customerProfileId, workerProfileId } = req.mobileUser!;
    const conversations = await prisma.conversation.findMany({
      where: {
        job: {
          OR: [
            ...(customerProfileId ? [{ customerId: customerProfileId }] : []),
            ...(workerProfileId ? [{ bids: { some: { workerId: workerProfileId } } }] : []),
            ...(workerProfileId ? [{ project: { workerId: workerProfileId } }] : [])
          ]
        }
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        job: {
          select: {
            id: true,
            title: true,
            customer: { select: { user: { select: { id: true, fullName: true } } } }
          }
        },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 }
      }
    });

    sendSuccess(res, conversations);
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.post('/conversations', validate({ body: openConversationSchema }), async (req, res, next) => {
  try {
    const { jobId } = req.body as z.infer<typeof openConversationSchema>;
    const job = await prisma.job.findFirst({
      where: { id: jobId, deletedAt: null },
      include: {
        project: { select: { workerId: true } },
        bids: { select: { workerId: true } }
      }
    });
    if (!job) throw new NotFoundError('Job not found');

    const { customerProfileId, workerProfileId } = req.mobileUser!;
    const allowed =
      job.customerId === customerProfileId ||
      job.project?.workerId === workerProfileId ||
      job.bids.some((b) => b.workerId === workerProfileId);
    if (!allowed) throw new ForbiddenError('Not authorized to open conversation for this job');

    const conv = await prisma.conversation.upsert({
      where: { jobId },
      update: {},
      create: { jobId }
    });
    sendSuccess(res, conv, 201);
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.get('/conversations/:id/messages', async (req, res, next) => {
  try {
    const conv = await prisma.conversation.findUnique({
      where: { id: String(req.params.id) },
      include: {
        job: {
          include: {
            project: { select: { workerId: true } },
            bids: { select: { workerId: true } }
          }
        }
      }
    });
    if (!conv) throw new NotFoundError('Conversation not found');

    const { customerProfileId, workerProfileId } = req.mobileUser!;
    const allowed =
      conv.job.customerId === customerProfileId ||
      conv.job.project?.workerId === workerProfileId ||
      conv.job.bids.some((b) => b.workerId === workerProfileId);
    if (!allowed) throw new ForbiddenError('Not authorized to view this conversation');

    const messages = await prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
      include: { sender: { select: { id: true, fullName: true } } }
    });

    sendSuccess(res, messages);
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.post(
  '/conversations/:id/messages',
  validate({ body: sendMessageSchema }),
  async (req, res, next) => {
    try {
      const conv = await prisma.conversation.findUnique({
        where: { id: String(req.params.id) },
        include: {
          job: {
            include: {
              project: { select: { workerId: true } },
              bids: { select: { workerId: true } }
            }
          }
        }
      });
      if (!conv) throw new NotFoundError('Conversation not found');

      const { customerProfileId, workerProfileId, userId } = req.mobileUser!;
      const allowed =
        conv.job.customerId === customerProfileId ||
        conv.job.project?.workerId === workerProfileId ||
        conv.job.bids.some((b) => b.workerId === workerProfileId);
      if (!allowed) throw new ForbiddenError('Not authorized to post in this conversation');

      const { body, imageUrl } = req.body as z.infer<typeof sendMessageSchema>;
      const msg = await prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            conversationId: conv.id,
            senderId: userId,
            body,
            imageUrl
          },
          include: { sender: { select: { id: true, fullName: true } } }
        });
        await tx.conversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
        return created;
      });

      sendSuccess(res, msg, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.get('/notifications', async (req, res, next) => {
  try {
    const items = await prisma.notification.findMany({
      where: { userId: req.mobileUser!.userId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.post('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), userId: req.mobileUser!.userId },
      data: { isRead: true }
    });
    sendSuccess(res, { read: true });
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.mobileUser!.userId, isRead: false },
      data: { isRead: true }
    });
    sendSuccess(res, { readAll: true });
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.post('/support/tickets', validate({ body: createTicketSchema }), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof createTicketSchema>;
    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber: `PL-TKT-${Date.now()}`,
        requesterId: req.mobileUser!.userId,
        category: input.category,
        subject: input.subject,
        messages: {
          create: {
            authorId: req.mobileUser!.userId,
            body: input.message,
            isInternal: false
          }
        }
      }
    });
    sendSuccess(res, ticket, 201);
  } catch (err) {
    next(err);
  }
});
