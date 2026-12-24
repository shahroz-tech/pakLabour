import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { checkRedisHealth } from '../../config/redis';
import { isEncryptionConfigured } from '../../utils/crypto';
import { getPublicAppConfig, getStorageConfig, getConfigString } from '../../config/runtimeConfig';
import { isEmailConfigured } from '../notifications/email.service';
import { isPushConfigured } from '../notifications/push.service';
import { isR2Configured } from '../storage/r2.client';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { sendSuccess } from '../../utils/response';

export const healthRouter = Router();

/**
 * Public readiness check — probes PostgreSQL so load balancers / Railway detect outages.
 */
healthRouter.get('/health', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const status = dbOk ? 200 : 503;
  res.status(status).json({
    success: dbOk,
    data: {
      status: dbOk ? 'ok' : 'degraded',
      database: dbOk ? 'ok' : 'unavailable',
      service: 'pak-labour-backend',
      timestamp: new Date().toISOString()
    }
  });
});

/**
 * Safe public app configuration for mobile & web apps (no secrets).
 */
healthRouter.get('/config/app', async (_req, res, next) => {
  try {
    const config = await getPublicAppConfig();
    sendSuccess(res, config);
  } catch (err) {
    next(err);
  }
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

    const [redis, emailReady, pushReady, storageReady, storageCfg, paymentProvider, mapsProvider] =
      await Promise.all([
        checkRedisHealth(),
        isEmailConfigured(),
        isPushConfigured(),
        isR2Configured(),
        getStorageConfig(),
        getConfigString('payments.provider'),
        getConfigString('maps.provider')
      ]);

    sendSuccess(res, {
      api: { status: 'ok' },
      database: { status: dbStatus },
      redis,
      nlpService: { status: 'ok', mode: 'in-process' },
      encryption: { status: isEncryptionConfigured() ? 'configured' : 'not_configured' },
      integrations: {
        paymentMode: 'direct_p2p_zero_fee',
        paymentProvider: paymentProvider ? 'configured' : 'not_configured',
        emailSmtp: emailReady ? 'configured' : 'not_configured',
        firebasePush: pushReady ? 'configured' : 'not_configured',
        mapsProvider: mapsProvider ? 'configured' : 'not_configured',
        objectStorage: storageReady ? 'configured' : 'not_configured',
        storageProvider: storageCfg.provider
      },
      checkedAt: new Date().toISOString()
    });
  }
);
