import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { checkRedisHealth } from '../../config/redis';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { sendSuccess } from '../../utils/response';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    service: 'pak-labour-backend',
    timestamp: new Date().toISOString()
  });
});

export const adminHealthRouter = Router();

adminHealthRouter.get(
  '/health',
  requireAuth,
  requirePermission('system_health.view'),
  async (_req, res) => {
    let dbStatus: 'ok' | 'unavailable' = 'unavailable';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'ok';
    } catch {
      dbStatus = 'unavailable';
    }

    const redis = await checkRedisHealth();

    // Sentiment analysis runs locally in-process (no external NLP service).
    const nlpStatus: 'ok' | 'unavailable' = 'ok';

    sendSuccess(res, {
      api: { status: 'ok' },
      database: { status: dbStatus },
      redis,
      nlpService: { status: nlpStatus },
      integrations: {
        paymentProvider: env.PAYMENT_PROVIDER ? 'configured' : 'not_configured',
        emailSmtp: env.SMTP_HOST ? 'configured' : 'not_configured',
        firebasePush: env.FIREBASE_PROJECT_ID ? 'configured' : 'not_configured',
        mapsProvider: env.MAPS_PROVIDER ? 'configured' : 'not_configured',
        objectStorage: env.STORAGE_PROVIDER || 'local'
      },
      checkedAt: new Date().toISOString()
    });
  }
);
