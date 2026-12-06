'use client';

import type { ReactNode } from 'react';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';
import { ForbiddenState } from '@/components/feedback/state-views';

export function PermissionGate({
  permission,
  children
}: {
  permission: string;
  children: ReactNode;
}) {
  const user = useAuthStore((s) => s.user);
  if (!hasPermission(user, permission)) {
    return <ForbiddenState />;
  }
  return <>{children}</>;
}
