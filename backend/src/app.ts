import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { logger } from './config/logger';
import { swaggerSpec } from './config/swagger';
import { requestIdMiddleware } from './middleware/requestId';
import { adminApiRateLimiter, mobileApiRateLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { AppError, NotFoundError } from './utils/errors';
import { adminHealthRouter, healthRouter } from './modules/health/health.routes';
import { adminAuthRouter } from './modules/admin-auth/auth.routes';
import { permissionsRouter, rolesRouter } from './modules/roles/roles.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { auditLogsRouter } from './modules/audit-logs/audit.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { usersRouter } from './modules/users/users.routes';
import { workersRouter } from './modules/workers/workers.routes';
import { customersRouter } from './modules/customers/customers.routes';
import { jobsRouter } from './modules/jobs/jobs.routes';
import { categoriesRouter } from './modules/categories/categories.routes';
import { skillsRouter } from './modules/skills/skills.routes';
import { bidsRouter } from './modules/bids/bids.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import { paymentsRouter } from './modules/payments/payments.routes';
import { directPaymentsAdminRouter } from './modules/payments/direct-payments-admin.routes';
import { reviewsRouter } from './modules/reviews/reviews.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { disputesRouter } from './modules/disputes/disputes.routes';
import { nlpRouter, recommendationsRouter } from './modules/nlp/nlp.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { supportRouter } from './modules/support/support.routes';
import { contentRouter } from './modules/content/content.routes';
import {
  featureFlagsRouter,
  integrationsRouter,
  scheduledReportsRouter,
  settingsRouter
} from './modules/settings/settings.routes';
import { mobileAuthRouter } from './modules/mobile/mobile-auth.routes';
import { mobileMarketplaceRouter } from './modules/mobile/mobile-marketplace.routes';
import { mobileOrdersRouter } from './modules/mobile/mobile-orders.routes';
import { mobilePaymentsRouter } from './modules/mobile/mobile-payments.routes';
import { mobileDirectPaymentsRouter } from './modules/mobile/mobile-direct-payments.routes';
import { mobileSafetyRouter } from './modules/mobile/mobile-safety.routes';
import { mobileCommsRouter } from './modules/mobile/mobile-comms.routes';
import { adminStorageRouter, mobileStorageRouter } from './modules/storage/storage.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin not allowed by CORS'));
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.requestId
      })
    );
  }

  // OpenAPI documentation (disabled in production to avoid exposing API surface)
  if (env.NODE_ENV !== 'production') {
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  }

  // Public & health endpoints
  app.use('/api/v1', healthRouter);

  // Admin API routes (mounted before mobile routers so /api/v1/admin/* stays isolated)
  const adminRouter = express.Router();
  adminRouter.use(adminApiRateLimiter);
  adminRouter.use('/auth', adminAuthRouter);
  adminRouter.use('/roles', rolesRouter);
  adminRouter.use('/permissions', permissionsRouter);
  adminRouter.use('/staff', staffRouter);
  adminRouter.use('/audit-logs', auditLogsRouter);
  adminRouter.use('/dashboard', dashboardRouter);
  adminRouter.use('/users', usersRouter);
  adminRouter.use('/workers', workersRouter);
  adminRouter.use('/customers', customersRouter);
  adminRouter.use('/jobs', jobsRouter);
  adminRouter.use('/categories', categoriesRouter);
  adminRouter.use('/skills', skillsRouter);
  adminRouter.use('/bids', bidsRouter);
  adminRouter.use('/projects', projectsRouter);
  adminRouter.use('/contracts', projectsRouter);
  adminRouter.use('/payments', paymentsRouter);
  adminRouter.use('/direct-payments', directPaymentsAdminRouter);
  adminRouter.use('/reviews', reviewsRouter);
  adminRouter.use('/reports', reportsRouter);
  adminRouter.use('/disputes', disputesRouter);
  adminRouter.use('/nlp', nlpRouter);
  adminRouter.use('/recommendations', recommendationsRouter);
  adminRouter.use('/analytics', analyticsRouter);
  adminRouter.use('/notifications', notificationsRouter);
  adminRouter.use('/support', supportRouter);
  adminRouter.use('/content', contentRouter);
  adminRouter.use('/settings', settingsRouter);
  adminRouter.use('/feature-flags', featureFlagsRouter);
  adminRouter.use('/integrations', integrationsRouter);
  adminRouter.use('/scheduled-reports', scheduledReportsRouter);
  adminRouter.use('/', adminStorageRouter);
  adminRouter.use('/', adminHealthRouter);
  adminRouter.use((_req, _res, next) => {
    next(new NotFoundError('Admin API endpoint not found', 'ROUTE_NOT_FOUND'));
  });

  app.use('/api/v1/admin', adminRouter);

  // Mobile Customer & Worker Marketplace API routes (/api/v1/*)
  app.use('/api/v1', mobileApiRateLimiter);
  app.use('/api/v1/auth', mobileAuthRouter);
  app.use('/api/v1', mobileMarketplaceRouter);
  app.use('/api/v1', mobilePaymentsRouter);
  app.use('/api/v1', mobileDirectPaymentsRouter);
  app.use('/api/v1', mobileSafetyRouter);
  app.use('/api/v1', mobileOrdersRouter);
  app.use('/api/v1', mobileCommsRouter);
  app.use('/api/v1', mobileStorageRouter);

  app.use((_req, _res, next) => {
    next(new NotFoundError('API endpoint not found', 'ROUTE_NOT_FOUND'));
  });

  app.use(errorHandler);

  return app;
}
