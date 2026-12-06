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

chatNamespace.on('connection', (socket) => {
  socket.on('join_conversation', (conversationId: string) => {
    if (typeof conversationId === 'string' && conversationId.length > 0) {
      void socket.join(`conv:${conversationId}`);
    }
  });

  socket.on('send_message', (payload: { conversationId: string; body: string }) => {
    if (payload?.conversationId && payload?.body) {
      chatNamespace.to(`conv:${payload.conversationId}`).emit('chat:message', {
        conversationId: payload.conversationId,
        senderId: socket.data.userId,
        body: payload.body,
        createdAt: new Date().toISOString()
      });
    }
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
