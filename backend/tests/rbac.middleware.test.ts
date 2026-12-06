import { describe, expect, it, vi } from 'vitest';
import { Request, Response } from 'express';
import { requireAnyPermission, requirePermission } from '../src/middleware/rbac';
import { ForbiddenError, UnauthorizedError } from '../src/utils/errors';

function makeReq(roleSlug: string, permissions: string[]): Request {
  return {
    admin: {
      userId: 'user-1',
      email: 'staff@paklabour.pk',
      fullName: 'Staff User',
      sessionId: 'sess-1',
      roleId: 'role-1',
      roleSlug,
      roleName: roleSlug,
      permissions
    }
  } as unknown as Request;
}

describe('RBAC Middleware', () => {
  it('returns UnauthorizedError when req.admin is absent', () => {
    const next = vi.fn();
    requirePermission('users.view')({} as Request, {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(UnauthorizedError);
  });

  it('allows super-admin regardless of explicit permission list', () => {
    const next = vi.fn();
    requirePermission('roles.manage')(makeReq('super-admin', []), {} as Response, next);
    expect(next).toHaveBeenCalledWith();
  });

  it('denies access with ForbiddenError when permission is missing', () => {
    const next = vi.fn();
    requirePermission('staff.manage')(makeReq('analyst', ['dashboard.view']), {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ForbiddenError);
  });

  it('allows access when all required permissions are present', () => {
    const next = vi.fn();
    requirePermission('users.view', 'users.suspend')(
      makeReq('operations-manager', ['users.view', 'users.suspend']),
      {} as Response,
      next
    );
    expect(next).toHaveBeenCalledWith();
  });

  it('supports requireAnyPermission', () => {
    const next = vi.fn();
    requireAnyPermission('payments.view', 'audit_logs.view')(
      makeReq('finance-manager', ['payments.view']),
      {} as Response,
      next
    );
    expect(next).toHaveBeenCalledWith();
  });
});
