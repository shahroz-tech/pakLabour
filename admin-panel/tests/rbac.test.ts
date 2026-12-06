import { describe, expect, it } from 'vitest';
import { hasAnyPermission, hasPermission } from '@/lib/permissions/rbac';
import type { AdminUser } from '@/types/api';

const analystUser: AdminUser = {
  id: 'u1',
  fullName: 'Analyst User',
  email: 'analyst@paklabour.pk',
  avatarUrl: null,
  department: 'BI',
  mfaEnabled: false,
  role: { id: 'r1', name: 'Analyst', slug: 'analyst' },
  permissions: ['dashboard.view', 'analytics.view']
};

const superAdminUser: AdminUser = {
  ...analystUser,
  id: 'u0',
  role: { id: 'r0', name: 'Super Admin', slug: 'super-admin' },
  permissions: []
};

describe('Frontend RBAC permission helpers', () => {
  it('returns false when user is null', () => {
    expect(hasPermission(null, 'dashboard.view')).toBe(false);
  });

  it('allows super-admin for any permission', () => {
    expect(hasPermission(superAdminUser, 'roles.manage')).toBe(true);
    expect(hasAnyPermission(superAdminUser, ['payments.refund'])).toBe(true);
  });

  it('enforces explicit permission grants for regular staff', () => {
    expect(hasPermission(analystUser, 'dashboard.view')).toBe(true);
    expect(hasPermission(analystUser, 'staff.manage')).toBe(false);
    expect(hasAnyPermission(analystUser, ['payments.view', 'analytics.view'])).toBe(true);
    expect(hasAnyPermission(analystUser, ['payments.view', 'staff.manage'])).toBe(false);
  });
});
