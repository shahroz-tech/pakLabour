import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { emitChatMessage, emitConversationRead } from '../../config/chatSocket';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { createNotification } from '../notifications/notification.service';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const openConversationSchema = z.object({
  jobId: z.string().min(1)
});

const openDirectConversationSchema = z
  .object({
    workerId: z.string().min(1).optional(),
    userId: z.string().min(1).optional()
  })
  .refine((data) => Boolean(data.workerId || data.userId), {
    message: 'Either workerId or userId is required'
  });

const sendMessageSchema = z
  .object({
    clientMessageId: z.string().trim().min(8).max(120).optional(),
    messageType: z.enum(['TEXT', 'IMAGE', 'VOICE']).default('TEXT'),
    body: z.string().trim().max(2000).optional().default(''),
    imageUrl: z.string().url().optional(),
    audioUrl: z.string().url().optional(),
    audioFileId: z.string().trim().min(1).max(100).optional(),
    audioMimeType: z.string().trim().max(100).optional(),
    audioDurationSec: z.coerce.number().int().min(1).max(600).optional()
  })
  .refine(
    (d) => {
      if (d.messageType === 'VOICE') return Boolean(d.audioUrl);
      if (d.messageType === 'IMAGE') return Boolean(d.imageUrl);
      return Boolean(d.body.length > 0 || d.imageUrl || d.audioUrl);
    },
    { message: 'Message must include text, an image, or a voice recording' }
  );

const messagesQuerySchema = z.object({
  after: z.string().datetime().optional(),
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

const registerDeviceTokenSchema = z.object({
  token: z.string().trim().min(10).max(512),
  platform: z.enum(['ANDROID', 'IOS', 'WEB']).default('ANDROID'),
  deviceName: z.string().trim().max(120).optional()
});

const removeDeviceTokenSchema = z.object({
  token: z.string().trim().min(10).max(512)
});

const notificationPrefsSchema = z.object({
  pushEnabled: z.boolean().optional(),
  messagePreviewOnLockScreen: z.boolean().optional()
});

const createTicketSchema = z.object({
  category: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(2000)
});

type MobileUser = NonNullable<Express.Request['mobileUser']>;

interface JobAccessJob {
  customerId: string;
  project?: { workerId: string } | null;
  bids: Array<{ workerId: string }>;
}

/** True when the requester is a party to the given job (customer, bidder or hired worker). */
function isJobParty(job: JobAccessJob, mobileUser: MobileUser): boolean {
  const { customerProfileId, workerProfileId } = mobileUser;
  if (customerProfileId && job.customerId === customerProfileId) return true;
  if (workerProfileId) {
    if (job.project?.workerId === workerProfileId) return true;
    if (job.bids.some((bid) => bid.workerId === workerProfileId)) return true;
  }
  return false;
}

/**
 * Loads a conversation and asserts the requester is an authorized participant.
 * - DIRECT conversations: membership is the explicit ConversationParticipant rows.
 * - JOB conversations: membership is derived from the job (customer / bidder / worker).
 */
async function loadConversationForUser(conversationId: string, mobileUser: MobileUser) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      job: {
        include: {
          project: { select: { workerId: true } },
          bids: { select: { workerId: true } }
        }
      },
      participants: { select: { userId: true } }
    }
  });

  if (!conversation) throw new NotFoundError('Conversation not found');

  const allowed =
    conversation.type === 'DIRECT'
      ? conversation.participants.some((p) => p.userId === mobileUser.userId)
      : Boolean(conversation.job && isJobParty(conversation.job, mobileUser));

  if (!allowed) throw new ForbiddenError('Not authorized to access this conversation');
  return conversation;
}

/**
 * Resolves the other party (or parties) of a conversation that should be
 * notified about a new message. The sender is always excluded.
 */
async function resolveCounterpartyUserIds(
  conversation: Awaited<ReturnType<typeof loadConversationForUser>>,
  senderUserId: string
): Promise<string[]> {
  const recipients = new Set<string>();

  if (conversation.type === 'DIRECT') {
    conversation.participants.forEach((p) => {
      if (p.userId !== senderUserId) recipients.add(p.userId);
    });
  } else if (conversation.job) {
    const customer = await prisma.customerProfile.findUnique({
      where: { id: conversation.job.customerId },
      select: { userId: true }
    });
    if (customer && customer.userId !== senderUserId) recipients.add(customer.userId);

    const workerId = conversation.job.project?.workerId;
    if (workerId) {
      const worker = await prisma.workerProfile.findUnique({
        where: { id: workerId },
        select: { userId: true }
      });
      if (worker && worker.userId !== senderUserId) recipients.add(worker.userId);
    }
  }

  return [...recipients];
}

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
    const { userId, customerProfileId, workerProfileId } = req.mobileUser!;

    const jobParties: Array<Record<string, unknown>> = [];
    if (customerProfileId) jobParties.push({ customerId: customerProfileId });
    if (workerProfileId) {
      jobParties.push({ bids: { some: { workerId: workerProfileId } } });
      jobParties.push({ project: { workerId: workerProfileId } });
    }

    const conversations = await prisma.conversation.findMany({
      where: {
        OR: [
          { type: 'DIRECT', participants: { some: { userId } } },
          ...(jobParties.length ? [{ type: 'JOB' as const, job: { OR: jobParties } }] : [])
        ]
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        job: {
          select: {
            id: true,
            title: true,
            customer: { select: { user: { select: { id: true, fullName: true, avatarUrl: true } } } }
          }
        },
        participants: {
          include: { user: { select: { id: true, fullName: true, avatarUrl: true } } }
        },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        _count: { select: { messages: { where: { isRead: false, NOT: { senderId: userId } } } } }
      }
    });

    const items = conversations.map((conv) => {
      const other = conv.participants.map((p) => p.user).find((user) => user.id !== userId) ?? null;
      const isDirect = conv.type === 'DIRECT';
      return {
        id: conv.id,
        type: conv.type,
        jobId: conv.jobId,
        title: isDirect ? other?.fullName ?? 'Conversation' : conv.job?.title ?? 'Project Chat',
        imageUrl: isDirect ? other?.avatarUrl ?? null : conv.job?.customer?.user?.avatarUrl ?? null,
        otherUser: other ? { id: other.id, fullName: other.fullName, avatarUrl: other.avatarUrl } : null,
        lastMessage: conv.messages[0] ?? null,
        unreadCount: conv._count.messages,
        updatedAt: conv.updatedAt
      };
    });

    sendSuccess(res, items);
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

    if (!isJobParty(job, req.mobileUser!)) {
      throw new ForbiddenError('Not authorized to open conversation for this job');
    }

    const conv = await prisma.conversation.upsert({
      where: { jobId },
      update: {},
      create: { jobId, type: 'JOB' }
    });
    sendSuccess(res, conv, 201);
  } catch (err) {
    next(err);
  }
});

/**
 * Creates (or reuses) a DIRECT conversation between the requester and a worker/user.
 * Used by the "Contact Worker" action so the chat opens immediately instead of the list.
 */
mobileCommsRouter.post(
  '/conversations/direct',
  validate({ body: openDirectConversationSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const { workerId, userId } = req.body as z.infer<typeof openDirectConversationSchema>;

      let counterpartUserId: string | null = null;
      if (workerId) {
        const worker = await prisma.workerProfile.findUnique({
          where: { id: workerId },
          select: { userId: true }
        });
        if (!worker) throw new NotFoundError('Worker not found');
        counterpartUserId = worker.userId;
      } else if (userId) {
        const user = await prisma.user.findFirst({
          where: { id: userId, deletedAt: null },
          select: { id: true }
        });
        if (!user) throw new NotFoundError('User not found');
        counterpartUserId = user.id;
      }

      if (!counterpartUserId) throw new NotFoundError('Counterpart not found');
      if (counterpartUserId === me.userId) {
        throw new ValidationError('You cannot start a conversation with yourself');
      }

      const directKey = [me.userId, counterpartUserId].sort().join(':');

      const conversation = await prisma.conversation.upsert({
        where: { directKey },
        update: {},
        create: {
          type: 'DIRECT',
          directKey,
          participants: { create: [{ userId: me.userId }, { userId: counterpartUserId }] }
        },
        include: {
          participants: {
            include: { user: { select: { id: true, fullName: true, avatarUrl: true } } }
          }
        }
      });

      const other = conversation.participants.map((p) => p.user).find((u) => u.id !== me.userId) ?? null;

      sendSuccess(
        res,
        {
          id: conversation.id,
          type: conversation.type,
          otherUser: other ? { id: other.id, fullName: other.fullName, avatarUrl: other.avatarUrl } : null
        },
        200
      );
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.get(
  '/conversations/:id/messages',
  validate({ query: messagesQuerySchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const conv = await loadConversationForUser(String(req.params.id), me);
      const q = req.query as z.infer<typeof messagesQuerySchema>;

      // Viewing the thread marks the counterpart's messages as read.
      const readAt = new Date();
      const marked = await prisma.message.updateMany({
        where: { conversationId: conv.id, isRead: false, NOT: { senderId: me.userId } },
        data: { isRead: true, readAt }
      });
      if (marked.count > 0) {
        emitConversationRead(conv.id, {
          conversationId: conv.id,
          readerId: me.userId,
          readAt: readAt.toISOString()
        });
      }

      const where: Prisma.MessageWhereInput = { conversationId: conv.id };
      if (q.after) {
        where.createdAt = { gt: new Date(q.after) };
      } else if (q.before) {
        where.createdAt = { lt: new Date(q.before) };
      }

      const take = q.limit ?? (q.before || q.after ? 50 : undefined);
      const rawMessages = await prisma.message.findMany({
        where,
        // When loading older history (`before`), take newest N before cursor then reverse to ascending
        orderBy: { createdAt: q.before ? 'desc' : 'asc' },
        ...(take ? { take } : {}),
        include: { sender: { select: { id: true, fullName: true, avatarUrl: true } } }
      });
      const messages = q.before ? rawMessages.reverse() : rawMessages;

      sendSuccess(res, messages);
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.post(
  '/conversations/:id/messages',
  validate({ body: sendMessageSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const conv = await loadConversationForUser(String(req.params.id), me);

      const input = req.body as z.infer<typeof sendMessageSchema>;
      const resolvedType = input.audioUrl
        ? 'VOICE'
        : input.imageUrl && input.body.length === 0
          ? 'IMAGE'
          : input.messageType;
      const effectiveBody =
        input.body.length > 0
          ? input.body
          : resolvedType === 'VOICE'
            ? 'Voice message'
            : resolvedType === 'IMAGE'
              ? 'Photo'
              : '';

      const messageInclude = {
        sender: { select: { id: true, fullName: true, avatarUrl: true } }
      } as const;

      // Idempotency check: if this clientMessageId was already persisted by this sender
      // in this conversation, return the existing authoritative record without creating
      // a duplicate row, socket broadcast, or notification.
      if (input.clientMessageId) {
        const existing = await prisma.message.findFirst({
          where: {
            conversationId: conv.id,
            senderId: me.userId,
            clientMessageId: input.clientMessageId
          },
          include: messageInclude
        });
        if (existing) {
          sendSuccess(res, existing, 200);
          return;
        }
      }

      let msg;
      let createdNew = true;
      try {
        msg = await prisma.$transaction(async (tx) => {
          const created = await tx.message.create({
            data: {
              conversationId: conv.id,
              senderId: me.userId,
              clientMessageId: input.clientMessageId ?? null,
              messageType: resolvedType,
              body: effectiveBody,
              imageUrl: input.imageUrl ?? null,
              audioUrl: input.audioUrl ?? null,
              audioFileId: input.audioFileId ?? null,
              audioMimeType: input.audioMimeType ?? null,
              audioDurationSec: input.audioDurationSec ?? null,
              deliveredAt: new Date()
            },
            include: messageInclude
          });
          await tx.conversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
          return created;
        });
      } catch (err) {
        // Handle concurrent duplicate retries hitting the unique constraint
        if (
          input.clientMessageId &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const winner = await prisma.message.findFirst({
            where: {
              conversationId: conv.id,
              senderId: me.userId,
              clientMessageId: input.clientMessageId
            },
            include: messageInclude
          });
          if (winner) {
            msg = winner;
            createdNew = false;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      if (!createdNew) {
        sendSuccess(res, msg, 200);
        return;
      }

      emitChatMessage(conv.id, msg as unknown as Record<string, unknown>);

      const recipients = await resolveCounterpartyUserIds(conv, me.userId);
      const previewBody =
        resolvedType === 'VOICE'
          ? 'You have received a new voice message.'
          : resolvedType === 'IMAGE' || input.imageUrl
            ? 'You have received a new photo.'
            : effectiveBody.slice(0, 140);

      await Promise.all(
        recipients.map((userId) =>
          createNotification({
            userId,
            type: resolvedType === 'VOICE' ? 'NEW_VOICE_MESSAGE' : 'NEW_MESSAGE',
            title: `New message from ${msg.sender.fullName}`,
            body: previewBody,
            metadata: {
              deepLink: `/chat/${conv.id}`,
              conversationId: conv.id,
              messageId: msg.id,
              messageType: resolvedType,
              isPrivateMessage: true
            },
            dedupeKey: `message:${msg.id}:${userId}`
          })
        )
      );

      sendSuccess(res, msg, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.post('/conversations/:id/read', async (req, res, next) => {
  try {
    const me = req.mobileUser!;
    const conv = await loadConversationForUser(String(req.params.id), me);
    const readAt = new Date();
    const result = await prisma.message.updateMany({
      where: { conversationId: conv.id, isRead: false, NOT: { senderId: me.userId } },
      data: { isRead: true, readAt }
    });
    if (result.count > 0) {
      emitConversationRead(conv.id, {
        conversationId: conv.id,
        readerId: me.userId,
        readAt: readAt.toISOString()
      });
    }
    sendSuccess(res, { markedRead: result.count });
  } catch (err) {
    next(err);
  }
});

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

mobileCommsRouter.get('/notifications/unread-count', async (req, res, next) => {
  try {
    const count = await prisma.notification.count({
      where: { userId: req.mobileUser!.userId, isRead: false }
    });
    sendSuccess(res, { unreadCount: count });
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

mobileCommsRouter.post(
  '/notifications/device-token',
  validate({ body: registerDeviceTokenSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const input = req.body as z.infer<typeof registerDeviceTokenSchema>;

      const record = await prisma.$transaction(async (tx) => {
        const tokenRow = await tx.deviceToken.upsert({
          where: { token: input.token },
          update: {
            userId: me.userId,
            sessionId: me.sessionId,
            platform: input.platform,
            deviceName: input.deviceName ?? null,
            isActive: true,
            lastUsedAt: new Date()
          },
          create: {
            userId: me.userId,
            sessionId: me.sessionId,
            token: input.token,
            platform: input.platform,
            deviceName: input.deviceName ?? null,
            isActive: true
          }
        });
        await tx.user.update({
          where: { id: me.userId },
          data: { fcmToken: input.token }
        });
        return tokenRow;
      });

      sendSuccess(res, record, 200);
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.delete(
  '/notifications/device-token',
  validate({ body: removeDeviceTokenSchema }),
  async (req, res, next) => {
    try {
      const me = req.mobileUser!;
      const { token } = req.body as z.infer<typeof removeDeviceTokenSchema>;
      await prisma.deviceToken.updateMany({
        where: { userId: me.userId, token },
        data: { isActive: false }
      });
      sendSuccess(res, { removed: true });
    } catch (err) {
      next(err);
    }
  }
);

mobileCommsRouter.get('/notifications/preferences', async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.mobileUser!.userId },
      select: { pushEnabled: true, messagePreviewOnLockScreen: true }
    });
    sendSuccess(res, user ?? { pushEnabled: true, messagePreviewOnLockScreen: false });
  } catch (err) {
    next(err);
  }
});

mobileCommsRouter.patch(
  '/notifications/preferences',
  validate({ body: notificationPrefsSchema }),
  async (req, res, next) => {
    try {
      const input = req.body as z.infer<typeof notificationPrefsSchema>;
      const updated = await prisma.user.update({
        where: { id: req.mobileUser!.userId },
        data: input,
        select: { pushEnabled: true, messagePreviewOnLockScreen: true }
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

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
