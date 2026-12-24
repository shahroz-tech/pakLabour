import { Router } from 'express';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import {
  getConfigString,
  getFieldSpec,
  getStorageConfig,
  invalidateRuntimeConfigCache,
  listIntegrationSettingsForAdmin,
  wrapValueForStorage
} from '../../config/runtimeConfig';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { isEncryptionConfigured } from '../../utils/crypto';
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';
import { isEmailConfigured, resetEmailTransportCache, sendEmail, verifySmtpConnection } from '../notifications/email.service';
import { isPushConfigured, resetFirebaseCache, sendMulticastPushNotification } from '../notifications/push.service';
import { isR2Configured, resetR2ClientCache, verifyStorageConnection } from '../storage/r2.client';

const upsertSettingSchema = z.object({
  key: z.string().trim().min(2).max(100),
  category: z.enum([
    'general',
    'marketplace',
    'notifications',
    'security',
    'maintenance',
    'payments',
    'storage',
    'email',
    'push',
    'maps'
  ]),
  value: z.unknown(),
  isSecret: z.boolean().default(false)
});

const batchConfigSchema = z.object({
  updates: z
    .array(
      z.object({
        key: z.string().trim().min(2).max(100),
        value: z.unknown()
      })
    )
    .min(1)
    .max(50)
});

const revealSecretSchema = z.object({
  key: z.string().trim().min(2).max(100),
  password: z.string().min(1)
});

const testEmailSchema = z.object({
  to: z.string().email()
});

const testPushSchema = z.object({
  userId: z.string().min(1).optional(),
  email: z.string().email().optional(),
  title: z.string().trim().min(1).max(100).default('Pak-Labour Test Push'),
  body: z.string().trim().min(1).max(250).default('Your Firebase FCM HTTP v1 push notifications are working!')
});

const featureFlagSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  enabled: z.boolean()
});

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  notice: z.string().trim().max(500).default('Scheduled platform maintenance in progress.'),
  windowStart: z.string().optional().nullable(),
  windowEnd: z.string().optional().nullable()
});

const scheduledReportSchema = z.object({
  name: z.string().trim().min(3).max(120),
  reportType: z.enum(['DAILY_SUMMARY', 'WEEKLY_SUMMARY', 'MONTHLY_REPORT', 'PAYMENTS', 'USER_GROWTH']),
  cronExpr: z.string().trim().min(5).max(50),
  format: z.enum(['CSV', 'XLSX', 'PDF']).default('CSV'),
  recipients: z.array(z.string().email()).min(1)
});

function invalidateAllRuntimeCaches(): void {
  invalidateRuntimeConfigCache();
  resetEmailTransportCache();
  resetR2ClientCache();
  resetFirebaseCache();
}

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get('/', requirePermission('settings.view'), async (_req, res, next) => {
  try {
    const items = await prisma.platformSetting.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] });
    sendSuccess(
      res,
      items.map((item) => ({
        key: item.key,
        category: item.category,
        isSecret: item.isSecret,
        valueJson: item.isSecret ? '[REDACTED]' : item.valueJson,
        updatedAt: item.updatedAt
      }))
    );
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch(
  '/',
  requirePermission('settings.manage'),
  validate({ body: upsertSettingSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof upsertSettingSchema>;

      if (input.isSecret && !isEncryptionConfigured()) {
        throw new AppError(
          503,
          'ENCRYPTION_KEY_MISSING',
          'SETTINGS_ENCRYPTION_KEY is not set in backend environment. Refusing to store secrets unencrypted.'
        );
      }

      const storedValue = wrapValueForStorage(input.value, input.isSecret);

      const saved = await prisma.platformSetting.upsert({
        where: { key: input.key },
        update: {
          category: input.category,
          valueJson: storedValue,
          isSecret: input.isSecret,
          updatedById: req.admin.userId
        },
        create: {
          key: input.key,
          category: input.category,
          valueJson: storedValue,
          isSecret: input.isSecret,
          updatedById: req.admin.userId
        }
      });

      invalidateAllRuntimeCaches();

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SYSTEM_SETTING_UPDATED',
        resourceType: 'PlatformSetting',
        resourceId: input.key,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { category: input.category, isSecret: input.isSecret }
      });

      sendSuccess(res, {
        key: saved.key,
        category: saved.category,
        isSecret: saved.isSecret,
        valueJson: saved.isSecret ? '[REDACTED]' : saved.valueJson,
        updatedAt: saved.updatedAt
      });
    } catch (err) {
      next(err);
    }
  }
);

settingsRouter.delete('/:key', requirePermission('settings.manage'), async (req, res, next) => {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const key = String(req.params.key);
    await prisma.platformSetting.deleteMany({ where: { key } });
    invalidateAllRuntimeCaches();

    await recordAuditLog({
      actorId: req.admin.userId,
      actorRole: req.admin.roleSlug,
      action: 'SYSTEM_SETTING_DELETED',
      resourceType: 'PlatformSetting',
      resourceId: key,
      correlationId: req.requestId,
      ipAddress: req.ip
    });

    sendSuccess(res, { deleted: true, key });
  } catch (err) {
    next(err);
  }
});

settingsRouter.get('/maintenance', requirePermission('settings.view'), async (_req, res, next) => {
  try {
    const setting = await prisma.platformSetting.findUnique({ where: { key: 'maintenance_mode' } });
    sendSuccess(
      res,
      setting?.valueJson ?? { enabled: false, notice: '', windowStart: null, windowEnd: null }
    );
  } catch (err) {
    next(err);
  }
});

settingsRouter.post(
  '/maintenance',
  requirePermission('settings.manage'),
  validate({ body: maintenanceSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const value = req.body as z.infer<typeof maintenanceSchema>;
      await prisma.platformSetting.upsert({
        where: { key: 'maintenance_mode' },
        update: {
          category: 'maintenance',
          valueJson: value as Prisma.InputJsonValue,
          updatedById: req.admin.userId
        },
        create: {
          key: 'maintenance_mode',
          category: 'maintenance',
          valueJson: value as Prisma.InputJsonValue,
          updatedById: req.admin.userId
        }
      });

      invalidateAllRuntimeCaches();

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: value.enabled ? 'MAINTENANCE_MODE_ENABLED' : 'MAINTENANCE_MODE_DISABLED',
        resourceType: 'PlatformSetting',
        resourceId: 'maintenance_mode',
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: value
      });

      sendSuccess(res, value);
    } catch (err) {
      next(err);
    }
  }
);

export const featureFlagsRouter = Router();
featureFlagsRouter.use(requireAuth);

featureFlagsRouter.get('/', requirePermission('settings.view'), async (_req, res, next) => {
  try {
    const flags = await prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
    sendSuccess(res, flags);
  } catch (err) {
    next(err);
  }
});

featureFlagsRouter.patch(
  '/:key',
  requirePermission('feature_flags.manage'),
  validate({ body: featureFlagSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const key = String(req.params.key);
      const body = req.body as z.infer<typeof featureFlagSchema>;

      const flag = await prisma.featureFlag.upsert({
        where: { key },
        update: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          enabled: body.enabled,
          updatedById: req.admin.userId
        },
        create: {
          key,
          name: body.name ?? key,
          description: body.description,
          enabled: body.enabled,
          updatedById: req.admin.userId
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'FEATURE_FLAG_UPDATED',
        resourceType: 'FeatureFlag',
        resourceId: key,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { enabled: body.enabled }
      });

      sendSuccess(res, flag);
    } catch (err) {
      next(err);
    }
  }
);

featureFlagsRouter.delete('/:key', requirePermission('feature_flags.manage'), async (req, res, next) => {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const key = String(req.params.key);
    await prisma.featureFlag.deleteMany({ where: { key } });

    await recordAuditLog({
      actorId: req.admin.userId,
      actorRole: req.admin.roleSlug,
      action: 'FEATURE_FLAG_DELETED',
      resourceType: 'FeatureFlag',
      resourceId: key,
      correlationId: req.requestId,
      ipAddress: req.ip
    });

    sendSuccess(res, { deleted: true, key });
  } catch (err) {
    next(err);
  }
});

export const integrationsRouter = Router();
integrationsRouter.use(requireAuth);

integrationsRouter.get('/', requirePermission('integrations.view'), async (_req, res, next) => {
  try {
    const [emailReady, pushReady, storageReady, storageCfg, paymentProvider, mapsProvider] =
      await Promise.all([
        isEmailConfigured(),
        isPushConfigured(),
        isR2Configured(),
        getStorageConfig(),
        getConfigString('payments.provider'),
        getConfigString('maps.provider')
      ]);

    sendSuccess(res, [
      {
        id: 'direct_p2p',
        name: 'Direct P2P Payments (0% Fee)',
        status: 'configured',
        provider: 'direct_p2p'
      },
      {
        id: 'payments',
        name: 'Merchant Payment Gateway (Optional)',
        status: paymentProvider ? 'configured' : 'not_configured',
        provider: paymentProvider || null
      },
      {
        id: 'storage',
        name: 'Object Storage (R2 / Supabase S3)',
        status: storageReady ? 'configured' : 'not_configured',
        provider: storageCfg.provider
      },
      {
        id: 'smtp',
        name: 'Email SMTP Provider',
        status: emailReady ? 'configured' : 'not_configured'
      },
      {
        id: 'firebase',
        name: 'Firebase Cloud Messaging (HTTP v1)',
        status: pushReady ? 'configured' : 'not_configured'
      },
      {
        id: 'maps',
        name: 'Maps / Geocoding Provider',
        status: mapsProvider ? 'configured' : 'not_configured',
        provider: mapsProvider || 'osm'
      },
      {
        id: 'nlp',
        name: 'Sentiment Analysis (local in-process)',
        status: 'configured',
        endpoint: 'in-process'
      },
      {
        id: 'redis',
        name: 'Redis Cache & Queues',
        status: env.REDIS_URL ? 'configured' : 'not_configured'
      },
      {
        id: 'encryption',
        name: 'Credential Vault Encryption (AES-256-GCM)',
        status: isEncryptionConfigured() ? 'configured' : 'not_configured'
      }
    ]);
  } catch (err) {
    next(err);
  }
});

integrationsRouter.get('/config', requirePermission('integrations.view'), async (_req, res, next) => {
  try {
    const fields = await listIntegrationSettingsForAdmin();
    sendSuccess(res, {
      encryptionConfigured: isEncryptionConfigured(),
      runtimeStatus: {
        nodeEnv: env.NODE_ENV,
        cookieSecure: env.COOKIE_SECURE,
        corsOrigins: env.CORS_ORIGINS,
        databaseConfigured: Boolean(env.DATABASE_URL),
        redisConfigured: Boolean(env.REDIS_URL),
        jwtConfigured: Boolean(env.JWT_ACCESS_SECRET && env.JWT_REFRESH_SECRET)
      },
      fields
    });
  } catch (err) {
    next(err);
  }
});

integrationsRouter.patch(
  '/config',
  requirePermission('integrations.manage'),
  validate({ body: batchConfigSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const { updates } = req.body as z.infer<typeof batchConfigSchema>;

      const updatedKeys: string[] = [];
      for (const item of updates) {
        const spec = getFieldSpec(item.key);
        if (!spec) {
          throw new ValidationError(`Unknown integration setting key: ${item.key}`);
        }

        // Write-only blank secret preserves the existing stored value
        if (spec.isSecret && (item.value === '' || item.value === null || item.value === undefined)) {
          continue;
        }

        if (spec.isSecret && !isEncryptionConfigured()) {
          throw new AppError(
            503,
            'ENCRYPTION_KEY_MISSING',
            'SETTINGS_ENCRYPTION_KEY is not set in backend environment. Refusing to store secrets unencrypted.'
          );
        }

        const storedValue = wrapValueForStorage(item.value, spec.isSecret);
        await prisma.platformSetting.upsert({
          where: { key: spec.key },
          update: {
            category: spec.category,
            valueJson: storedValue,
            isSecret: spec.isSecret,
            updatedById: req.admin.userId
          },
          create: {
            key: spec.key,
            category: spec.category,
            valueJson: storedValue,
            isSecret: spec.isSecret,
            updatedById: req.admin.userId
          }
        });
        updatedKeys.push(spec.key);
      }

      invalidateAllRuntimeCaches();

      if (updatedKeys.length > 0) {
        await recordAuditLog({
          actorId: req.admin.userId,
          actorRole: req.admin.roleSlug,
          action: 'INTEGRATION_CONFIG_UPDATED',
          resourceType: 'PlatformSetting',
          resourceId: updatedKeys.join(',').slice(0, 120),
          correlationId: req.requestId,
          ipAddress: req.ip,
          metadata: { updatedKeys }
        });
      }

      const fields = await listIntegrationSettingsForAdmin();
      sendSuccess(res, { updatedKeys, encryptionConfigured: isEncryptionConfigured(), fields });
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.post(
  '/reveal',
  requirePermission('integrations.manage'),
  validate({ body: revealSecretSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const { key, password } = req.body as z.infer<typeof revealSecretSchema>;
      const spec = getFieldSpec(key);
      if (!spec || !spec.isSecret) {
        throw new ValidationError('Requested key is not a revealable secret setting.');
      }

      const adminUser = await prisma.user.findUnique({ where: { id: req.admin.userId } });
      if (!adminUser) throw new UnauthorizedError();
      const ok = await bcrypt.compare(password, adminUser.passwordHash);
      if (!ok) {
        throw new ForbiddenError('Incorrect admin password.');
      }

      const value = await getConfigString(key);

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'INTEGRATION_SECRET_REVEALED',
        resourceType: 'PlatformSetting',
        resourceId: key,
        correlationId: req.requestId,
        ipAddress: req.ip
      });

      sendSuccess(res, { key, value });
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.post(
  '/test/smtp',
  requirePermission('integrations.manage'),
  validate({ body: testEmailSchema.optional() }),
  async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Partial<z.infer<typeof testEmailSchema>>;
      if (body.to) {
        const result = await sendEmail({
          to: body.to,
          subject: 'Pak-Labour SMTP Test Email',
          text: 'Your Pak-Labour SMTP email configuration is working correctly!'
        });
        sendSuccess(res, { ok: result.sent, message: result.sent ? `Test email sent to ${body.to}` : result.reason });
        return;
      }
      const check = await verifySmtpConnection();
      sendSuccess(res, check);
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.post('/test/storage', requirePermission('integrations.manage'), async (_req, res, next) => {
  try {
    const check = await verifyStorageConnection();
    sendSuccess(res, check);
  } catch (err) {
    next(err);
  }
});

integrationsRouter.post(
  '/test/push',
  requirePermission('integrations.manage'),
  validate({ body: testPushSchema }),
  async (req, res, next) => {
    try {
      if (!(await isPushConfigured())) {
        sendSuccess(res, {
          ok: false,
          message: 'Firebase Admin (FCM HTTP v1) is not configured or push is disabled.'
        });
        return;
      }
      const input = req.body as z.infer<typeof testPushSchema>;
      let targetUserId = input.userId;
      if (!targetUserId && input.email) {
        const found = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
        targetUserId = found?.id;
      }
      if (!targetUserId) {
        sendSuccess(res, { ok: false, message: 'Provide a user email or user ID with a registered mobile device.' });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          fcmToken: true,
          deviceTokens: { where: { isActive: true }, select: { token: true } }
        }
      });
      const tokens = new Set<string>(user?.deviceTokens.map((d) => d.token) ?? []);
      if (user?.fcmToken) tokens.add(user.fcmToken);
      if (tokens.size === 0) {
        sendSuccess(res, {
          ok: false,
          message: 'No active FCM device token found for that user. Open the mobile app and log in first.'
        });
        return;
      }

      const result = await sendMulticastPushNotification({
        tokens: [...tokens],
        title: input.title,
        body: input.body,
        data: { type: 'ADMIN_TEST_PUSH', deepLink: '/notifications' }
      });

      if (result.invalidTokens.length > 0) {
        await prisma.deviceToken.updateMany({
          where: { token: { in: result.invalidTokens } },
          data: { isActive: false }
        });
      }

      sendSuccess(res, {
        ok: result.sentCount > 0,
        sentCount: result.sentCount,
        failedCount: result.failedCount,
        message:
          result.sentCount > 0
            ? `Test push sent to ${result.sentCount} device(s).`
            : 'Push delivery failed. Verify Firebase Service Account JSON and device token.'
      });
    } catch (err) {
      next(err);
    }
  }
);

export const scheduledReportsRouter = Router();
scheduledReportsRouter.use(requireAuth);

scheduledReportsRouter.get('/', requirePermission('analytics.view'), async (_req, res, next) => {
  try {
    const reports = await prisma.scheduledReport.findMany({ orderBy: { createdAt: 'desc' } });
    sendSuccess(res, reports);
  } catch (err) {
    next(err);
  }
});

scheduledReportsRouter.post(
  '/',
  requirePermission('analytics.export'),
  validate({ body: scheduledReportSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof scheduledReportSchema>;
      const created = await prisma.scheduledReport.create({
        data: {
          ...input,
          createdById: req.admin.userId
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SCHEDULED_REPORT_CREATED',
        resourceType: 'ScheduledReport',
        resourceId: created.id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }
);

scheduledReportsRouter.delete('/:id', requirePermission('analytics.export'), async (req, res, next) => {
  try {
    await prisma.scheduledReport.deleteMany({ where: { id: String(req.params.id) } });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});
