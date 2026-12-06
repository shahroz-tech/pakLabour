import type { AdminUser } from '@/types/api';

export function hasPermission(user: AdminUser | null | undefined, permission?: string): boolean {
  if (!user) return false;
  if (!permission) return true;
  if (user.role?.slug === 'super-admin') return true;
  return user.permissions.includes(permission);
}

export function hasAnyPermission(user: AdminUser | null | undefined, permissions: string[]): boolean {
  if (!user) return false;
  if (user.role?.slug === 'super-admin') return true;
  return permissions.some((perm) => user.permissions.includes(perm));
}
