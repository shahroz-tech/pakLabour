import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const upsertSettingSchema = z.object({
  key: z.string().trim().min(2).max(100),
  category: z.enum(['general', 'marketplace', 'notifications', 'security', 'maintenance']),
  value: z.unknown(),
  isSecret: z.boolean().default(false)
});

const featureFlagSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  enabled: z.boolean()
});

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  notice: z.string().trim().max(500).default('Scheduled platform maintenance in progress.'),
  windowStart: z.string().optional(),
  windowEnd: z.string().optional()
});

const scheduledReportSchema = z.object({
  name: z.string().trim().min(3).max(120),
  reportType: z.enum(['DAILY_SUMMARY', 'WEEKLY_SUMMARY', 'MONTHLY_REPORT', 'PAYMENTS', 'USER_GROWTH']),
  cronExpr: z.string().trim().min(5).max(50),
  format: z.enum(['CSV', 'XLSX', 'PDF']).default('CSV'),
  recipients: z.array(z.string().email()).min(1)
});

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

      const saved = await prisma.platformSetting.upsert({
        where: { key: input.key },
        update: {
          category: input.category,
          valueJson: input.value as Prisma.InputJsonValue,
          isSecret: input.isSecret,
          updatedById: req.admin.userId
        },
        create: {
          key: input.key,
          category: input.category,
          valueJson: input.value as Prisma.InputJsonValue,
          isSecret: input.isSecret,
          updatedById: req.admin.userId
        }
      });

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
        valueJson: saved.isSecret ? '[REDACTED]' : saved.valueJson
      });
    } catch (err) {
      next(err);
    }
  }
);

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

export const integrationsRouter = Router();
integrationsRouter.use(requireAuth);

integrationsRouter.get('/', requirePermission('integrations.view'), (_req, res) => {
  sendSuccess(res, [
    {
      id: 'nlp',
      name: 'Python FastAPI NLP Service',
      status: env.NLP_SERVICE_URL ? 'configured' : 'not_configured',
      endpoint: env.NLP_SERVICE_URL
    },
    {
      id: 'redis',
      name: 'Redis Cache & BullMQ',
      status: env.REDIS_URL ? 'configured' : 'not_configured'
    },
    {
      id: 'payments',
      name: 'Payment Gateway',
      status: env.PAYMENT_PROVIDER ? 'configured' : 'not_configured',
      provider: env.PAYMENT_PROVIDER || null
    },
    {
      id: 'firebase',
      name: 'Firebase Cloud Messaging (Push)',
      status: env.FIREBASE_PROJECT_ID ? 'configured' : 'not_configured'
    },
    {
      id: 'smtp',
      name: 'Email SMTP Provider',
      status: env.SMTP_HOST ? 'configured' : 'not_configured'
    },
    {
      id: 'maps',
      name: 'Maps / Geocoding Provider',
      status: env.MAPS_PROVIDER ? 'configured' : 'not_configured'
    },
    {
      id: 'storage',
      name: 'Object Storage',
      status: env.STORAGE_PROVIDER ? 'configured' : 'not_configured',
      provider: env.STORAGE_PROVIDER
    }
  ]);
});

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
