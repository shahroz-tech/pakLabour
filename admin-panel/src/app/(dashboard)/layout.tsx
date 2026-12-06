import type { ReactNode } from 'react';
import { AuthGuard } from '@/features/authentication/components/auth-guard';
import { AdminShell } from '@/components/layout/admin-shell';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <AdminShell>{children}</AdminShell>
    </AuthGuard>
  );
}
