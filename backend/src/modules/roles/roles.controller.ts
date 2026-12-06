import { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import {
  createRole,
  listPermissions,
  listRoles,
  setRolePermissions,
  updateRole
} from './roles.service';

export async function listRolesController(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const roles = await listRoles();
    sendSuccess(res, roles);
  } catch (err) {
    next(err);
  }
}

export async function listPermissionsController(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const perms = await listPermissions();
    sendSuccess(res, perms);
  } catch (err) {
    next(err);
  }
}

export async function createRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const role = await createRole(req.body, {
      userId: req.admin.userId,
      roleSlug: req.admin.roleSlug,
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, role, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const role = await updateRole(String(req.params.id), req.body, {
      userId: req.admin.userId,
      roleSlug: req.admin.roleSlug,
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, role);
  } catch (err) {
    next(err);
  }
}

export async function setRolePermissionsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const updated = await setRolePermissions(String(req.params.id), req.body.permissionKeys, {
      userId: req.admin.userId,
      roleSlug: req.admin.roleSlug,
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
