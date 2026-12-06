import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardOverviewPage from '@/app/(dashboard)/dashboard/page';
import { useAuthStore } from '@/stores/auth-store';

const mockApiRequest = vi.fn();
vi.mock('@/lib/api/client', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args)
}));

describe('Phase 5 Executive Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok', {
      id: 'u1',
      fullName: 'Super Admin',
      email: 'super@paklabour.pk',
      avatarUrl: null,
      department: 'Exec',
      mfaEnabled: false,
      role: { id: 'r1', name: 'Super Admin', slug: 'super-admin' },
      permissions: ['dashboard.view']
    });
  });

  it('renders real KPI values including explicit 0s from backend', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/admin/dashboard/overview')) {
        return {
          success: true,
          data: {
            status: 'ok',
            metrics: {
              totalUsers: 42,
              totalCustomers: 25,
              totalWorkers: 17,
              verifiedWorkers: 10,
              pendingWorkerVerifications: 0,
              activeJobs: 5,
              completedJobs: 12,
              openJobs: 8,
              pendingBids: 14,
              acceptedBids: 9,
              totalTransactions: 11,
              successfulPayments: 10,
              pendingPayments: 1,
              reportedUsers: 0,
              openComplaints: 0,
              averageWorkerRating: 4.5
            }
          }
        };
      }
      if (path.startsWith('/admin/dashboard/analytics')) {
        return {
          success: true,
          data: {
            timeline: [],
            popularCategories: [],
            sentimentDistribution: [],
            geographicJobs: []
          }
        };
      }
      return {
        success: true,
        data: {
          recentRegistrations: [],
          recentJobs: [],
          pendingVerifications: [],
          pendingReports: []
        }
      };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <DashboardOverviewPage />
      </QueryClientProvider>
    );

    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(await screen.findByText('4.5')).toBeInTheDocument();
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument();
  });

  it('shows explicit Unavailable state when overview API fails', async () => {
    mockApiRequest.mockRejectedValue(new Error('Database unreachable'));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <DashboardOverviewPage />
      </QueryClientProvider>
    );

    expect(await screen.findByText('Metrics Unavailable')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  });
});
