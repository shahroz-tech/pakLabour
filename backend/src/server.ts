import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { getRedisClient } from './config/redis';
import { registerChatNamespace } from './config/chatSocket';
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
adminNamespace.use(async (socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Unauthorized'));
    return;
  }
  try {
    const payload = verifyAccessToken(token);
    const session = await prisma.adminSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: { select: { status: true, deletedAt: true } } }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE' || session.user.deletedAt) {
      next(new Error('Session expired or revoked'));
      return;
    }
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
registerChatNamespace(chatNamespace);
chatNamespace.use(async (socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Unauthorized'));
    return;
  }
  try {
    const payload = verifyMobileAccessToken(token);
    const session = await prisma.mobileSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: { select: { status: true, deletedAt: true } } }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE' || session.user.deletedAt) {
      next(new Error('Session expired or revoked'));
      return;
    }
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

  const handleJoin = async (conversationId: string) => {
    if (typeof conversationId !== 'string' || conversationId.length === 0) return;
    try {
      const allowed = await userCanAccessConversation(userId, conversationId);
      if (!allowed) {
        socket.emit('chat:error', { conversationId, message: 'Not authorized' });
        return;
      }
      void socket.join(`conv:${conversationId}`);
      socket.emit('chat:joined', { conversationId });
    } catch (err) {
      logger.error({ err, conversationId }, 'Failed to authorize conversation join');
    }
  };

  socket.on('join_conversation', handleJoin);
  // Alias used by web-app/src/features/chat/ChatPage.tsx
  socket.on('conversation:join', handleJoin);

  socket.on('leave_conversation', (conversationId: string) => {
    if (typeof conversationId !== 'string' || conversationId.length === 0) return;
    void socket.leave(`conv:${conversationId}`);
  });

  // Authoritative messages are persisted via POST /api/v1/conversations/:id/messages
  // which emits `chat:message` (and `message:new`) with the database `id` and
  // `clientMessageId`. Do NOT echo un-persisted `send_message` payloads, which
  // previously caused duplicate bubbles without message IDs.
  socket.on('send_message', () => {
    logger.debug({ userId }, 'Ignored legacy socket send_message; REST endpoint broadcasts persisted messages');
  });
  socket.on('message:send', () => {
    logger.debug({ userId }, 'Ignored legacy socket message:send; REST endpoint broadcasts persisted messages');
  });
});

// Lightweight DB keep-alive ping so free-tier PostgreSQL (e.g. Supabase) does
// not pause after 7 days of inactivity while the backend runs on Railway.
const DB_KEEPALIVE_INTERVAL_MS = 12 * 60 * 60 * 1000; // every 12 hours
let keepAliveTimer: NodeJS.Timeout | null = null;

function startDbKeepAlive() {
  if (env.NODE_ENV !== 'production') return;
  const ping = async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      logger.debug('Database keep-alive ping succeeded');
    } catch (err) {
      logger.warn({ err }, 'Database keep-alive ping failed');
    }
  };
  keepAliveTimer = setInterval(() => void ping(), DB_KEEPALIVE_INTERVAL_MS);
  keepAliveTimer.unref();
}

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Pak-Labour backend listening');
  startDbKeepAlive();
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down backend gracefully...');
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  const forceExit = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  io.close();
  server.close(async () => {
    const redis = getRedisClient();
    await Promise.allSettled([
      prisma.$disconnect(),
      redis ? redis.quit().catch(() => {}) : Promise.resolve()
    ]);
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  void shutdown('uncaughtException');
});
