import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import {
  createRoleController,
  listPermissionsController,
  listRolesController,
  setRolePermissionsController,
  updateRoleController
} from './roles.controller';
import {
  createRoleSchema,
  roleParamsSchema,
  updateRolePermissionsSchema,
  updateRoleSchema
} from './roles.schemas';

export const rolesRouter = Router();

rolesRouter.use(requireAuth);

rolesRouter.get('/', requirePermission('roles.view'), listRolesController);
rolesRouter.post('/', requirePermission('roles.manage'), validate({ body: createRoleSchema }), createRoleController);
rolesRouter.patch(
  '/:id',
  requirePermission('roles.manage'),
  validate({ params: roleParamsSchema, body: updateRoleSchema }),
  updateRoleController
);
rolesRouter.put(
  '/:id/permissions',
  requirePermission('roles.manage'),
  validate({ params: roleParamsSchema, body: updateRolePermissionsSchema }),
  setRolePermissionsController
);

export const permissionsRouter = Router();
permissionsRouter.get('/', requireAuth, requirePermission('permissions.view'), listPermissionsController);
