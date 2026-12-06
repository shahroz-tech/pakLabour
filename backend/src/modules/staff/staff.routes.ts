import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import {
  createStaffController,
  listStaffController,
  revokeStaffSessionsController,
  updateStaffController
} from './staff.controller';
import {
  createStaffSchema,
  staffParamsSchema,
  staffQuerySchema,
  updateStaffSchema
} from './staff.schemas';

export const staffRouter = Router();

staffRouter.use(requireAuth);

staffRouter.get('/', requirePermission('staff.view'), validate({ query: staffQuerySchema }), listStaffController);
staffRouter.post('/', requirePermission('staff.manage'), validate({ body: createStaffSchema }), createStaffController);
staffRouter.patch(
  '/:id',
  requirePermission('staff.manage'),
  validate({ params: staffParamsSchema, body: updateStaffSchema }),
  updateStaffController
);
staffRouter.post(
  '/:id/revoke-sessions',
  requirePermission('staff.manage'),
  validate({ params: staffParamsSchema }),
  revokeStaffSessionsController
);
