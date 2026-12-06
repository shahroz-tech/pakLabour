import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Sidebar } from '@/components/layout/sidebar';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { useAuthStore } from '@/stores/auth-store';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard'
}));

describe('Permission-based UI rendering', () => {
  beforeEach(() => {
    useAuthStore.getState().setSession('token', {
      id: 'u2',
      fullName: 'Support Agent',
      email: 'support@paklabour.pk',
      avatarUrl: null,
      department: 'Support',
      mfaEnabled: false,
      role: { id: 'r2', name: 'Customer Support Agent', slug: 'customer-support-agent' },
      permissions: ['dashboard.view', 'support.view']
    });
  });

  it('hides unauthorized sidebar items and keeps authorized items', () => {
    render(<Sidebar />);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Support Tickets')).toBeInTheDocument();
    expect(screen.queryByText('Roles & Permissions')).not.toBeInTheDocument();
    expect(screen.queryByText('Payments')).not.toBeInTheDocument();
  });

  it('blocks unauthorized content with PermissionGate', () => {
    render(
      <PermissionGate permission="roles.view">
        <div>Secret Roles Matrix</div>
      </PermissionGate>
    );
    expect(screen.queryByText('Secret Roles Matrix')).not.toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
  });
});
