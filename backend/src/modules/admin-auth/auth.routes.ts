import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import {
  forgotPasswordController,
  listSessionsController,
  loginController,
  logoutController,
  meController,
  refreshController,
  resetPasswordController,
  revokeSessionController
} from './auth.controller';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  sessionParamsSchema
} from './auth.schemas';

export const adminAuthRouter = Router();

adminAuthRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);
adminAuthRouter.post('/refresh', authRateLimiter, validate({ body: refreshSchema }), refreshController);
adminAuthRouter.post('/logout', requireAuth, logoutController);
adminAuthRouter.post(
  '/forgot-password',
  authRateLimiter,
  validate({ body: forgotPasswordSchema }),
  forgotPasswordController
);
adminAuthRouter.post(
  '/reset-password',
  authRateLimiter,
  validate({ body: resetPasswordSchema }),
  resetPasswordController
);
adminAuthRouter.get('/me', requireAuth, meController);
adminAuthRouter.get('/sessions', requireAuth, listSessionsController);
adminAuthRouter.delete(
  '/sessions/:sessionId',
  requireAuth,
  validate({ params: sessionParamsSchema }),
  revokeSessionController
);
