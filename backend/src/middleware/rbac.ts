import { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (req.admin.roleSlug === 'super-admin') {
      next();
      return;
    }

    const granted = new Set(req.admin.permissions);
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));
    if (missing.length > 0) {
      next(
        new ForbiddenError(
          `Missing required permission(s): ${missing.join(', ')}`,
          'INSUFFICIENT_PERMISSIONS'
        )
      );
      return;
    }

    next();
  };
}

export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (req.admin.roleSlug === 'super-admin') {
      next();
      return;
    }

    const granted = new Set(req.admin.permissions);
    const hasOne = permissions.some((perm) => granted.has(perm));
    if (!hasOne) {
      next(new ForbiddenError('Insufficient permissions for this resource', 'INSUFFICIENT_PERMISSIONS'));
      return;
    }

    next();
  };
}
