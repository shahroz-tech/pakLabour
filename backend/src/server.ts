import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { verifyAccessToken, verifyMobileAccessToken } from './utils/jwt';

const app = createApp();
const server = http.createServer(app);

const allowedOrigins = env.CORS_ORIGINS.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export const io = new SocketIOServer(server, {
  cors: {
    origin: allowedOrigins,
    credentials: true
  }
});

const adminNamespace = io.of('/admin');
adminNamespace.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Unauthorized'));
    return;
  }
  try {
    const payload = verifyAccessToken(token);
    socket.data.adminUserId = payload.sub;
    socket.data.roleSlug = payload.roleSlug;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

adminNamespace.on('connection', (socket) => {
  logger.info({ userId: socket.data.adminUserId }, 'Admin connected to Socket.IO /admin');
  socket.on('disconnect', () => {
    logger.debug({ userId: socket.data.adminUserId }, 'Admin disconnected from Socket.IO /admin');
  });
});

const chatNamespace = io.of('/chat');
chatNamespace.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Unauthorized'));
    return;
  }
  try {
    const payload = verifyMobileAccessToken(token);
    socket.data.userId = payload.sub;
    socket.data.activeRole = payload.activeRole;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

/** Authorizes a user to receive real-time events for a conversation (mirrors the REST rules). */
async function userCanAccessConversation(userId: string, conversationId: string): Promise<boolean> {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: { select: { userId: true } },
      job: {
        include: {
          project: { select: { workerId: true } },
          bids: { select: { workerId: true } }
        }
      }
    }
  });
  if (!conversation) return false;
  if (conversation.type === 'DIRECT') {
    return conversation.participants.some((p) => p.userId === userId);
  }
  if (!conversation.job) return false;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      customerProfile: { select: { id: true } },
      workerProfile: { select: { id: true } }
    }
  });
  if (!user) return false;

  const customerProfileId = user.customerProfile?.id ?? null;
  const workerProfileId = user.workerProfile?.id ?? null;
  if (customerProfileId && conversation.job.customerId === customerProfileId) return true;
  if (workerProfileId) {
    if (conversation.job.project?.workerId === workerProfileId) return true;
    if (conversation.job.bids.some((b) => b.workerId === workerProfileId)) return true;
  }
  return false;
}

chatNamespace.on('connection', (socket) => {
  const userId = socket.data.userId as string;

  socket.on('join_conversation', async (conversationId: string) => {
    if (typeof conversationId !== 'string' || conversationId.length === 0) return;
    try {
      const allowed = await userCanAccessConversation(userId, conversationId);
      if (!allowed) {
        socket.emit('chat:error', { conversationId, message: 'Not authorized' });
        return;
      }
      void socket.join(`conv:${conversationId}`);
    } catch (err) {
      logger.error({ err, conversationId }, 'Failed to authorize conversation join');
    }
  });

  socket.on('send_message', (payload: { conversationId: string; body: string }) => {
    // Only relay from sockets that already joined (and were authorized for) the room.
    if (!payload?.conversationId || !payload?.body) return;
    const room = `conv:${payload.conversationId}`;
    if (!socket.rooms.has(room)) return;
    chatNamespace.to(room).emit('chat:message', {
      conversationId: payload.conversationId,
      senderId: userId,
      body: payload.body,
      createdAt: new Date().toISOString()
    });
  });
});

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Pak-Labour backend listening');
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down backend gracefully...');
  io.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
