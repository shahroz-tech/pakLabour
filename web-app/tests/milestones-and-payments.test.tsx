import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRouter } from '@/app/router/AppRouter';
import { directPaymentsService, marketplaceService, ordersService, paymentsService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

vi.mock('@/services/apiServices', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    switchRole: vi.fn()
  },
  marketplaceService: {
    getJobDetail: vi.fn(),
    getCategories: vi.fn(),
    getSkills: vi.fn(),
    getMyJobs: vi.fn(),
    getRecommendedWorkers: vi.fn()
  },
  ordersService: {
    getOrders: vi.fn(),
    getOrderDetail: vi.fn(),
    approveMilestone: vi.fn(),
    startMilestone: vi.fn(),
    submitBid: vi.fn(),
    getMyBids: vi.fn()
  },
  paymentsService: {
    initiateMilestonePayment: vi.fn(),
    verifyPayment: vi.fn(),
    getWorkerEarnings: vi.fn(),
    getWithdrawals: vi.fn(),
    requestWithdrawal: vi.fn()
  },
  directPaymentsService: {
    getWorkerPaymentMethods: vi.fn().mockResolvedValue([]),
    getOrderPaymentMethods: vi.fn().mockResolvedValue({ workerName: 'Ustad Tariq', methods: [] }),
    getOrderPayments: vi.fn().mockResolvedValue([]),
    reportOrderPayment: vi.fn(),
    confirmOrderPayment: vi.fn(),
    disputeOrderPayment: vi.fn(),
    cancelOrderPayment: vi.fn()
  },
  commsService: {
    getNotifications: vi.fn().mockResolvedValue([]),
    getConversations: vi.fn().mockResolvedValue([])
  }
}));

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Pak-Labour Milestones, Bids & Payments Workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prevents worker proposal submission when milestone sum != total price', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'w-u1',
        fullName: 'Ustad Tariq',
        email: 'tariq@paklabour.pk',
        accountType: 'WORKER',
        activeRole: 'WORKER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(marketplaceService.getJobDetail).mockResolvedValue({
      id: 'job-1',
      title: 'Brick Boundary Wall',
      description: 'Construct boundary wall',
      budgetPkr: 40000,
      workersNeeded: 1,
      experienceMinYears: 2,
      city: 'Lahore',
      status: 'OPEN',
      isDraft: false,
      createdAt: new Date().toISOString()
    });

    const user = userEvent.setup();
    renderAt('/worker/jobs/job-1/propose');

    const [totalInput] = await screen.findAllByDisplayValue('40000');
    await user.clear(totalInput);
    await user.type(totalInput, '50000');

    await user.click(screen.getByRole('button', { name: 'Send Your Price' }));
    expect(await screen.findByText(/must add up exactly to your total price/i)).toBeInTheDocument();
  });

  it('allows customer to approve submitted milestone and displays updated progress', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'c-u1',
        fullName: 'Bilal Customer',
        email: 'bilal@paklabour.pk',
        accountType: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });

    vi.mocked(ordersService.getOrderDetail).mockResolvedValue({
      id: 'ord-1',
      orderRef: 'PL-2026-001',
      jobId: 'job-1',
      agreedAmountPkr: 30000,
      platformCommissionPkr: 1500,
      orderStatus: 'IN_PROGRESS',
      createdAt: new Date().toISOString(),
      job: { id: 'job-1', title: 'Bathroom Renovation' },
      customer: { id: 'c1', user: { id: 'c-u1', fullName: 'Bilal Customer' } },
      worker: { id: 'w1', user: { id: 'w-u1', fullName: 'Ustad Tariq' } },
      milestones: [
        {
          id: 'ms-1',
          projectId: 'ord-1',
          sequenceNumber: 1,
          title: 'Plumbing Piping',
          description: 'Install concealed hot & cold pipes',
          amountPkr: 30000,
          status: 'SUBMITTED',
          revisionCount: 0,
          maxRevisions: 3,
          submissions: [{ id: 'sub-1', notes: 'Pressure tested cleanly', photoUrls: [], createdAt: new Date().toISOString() }]
        }
      ]
    });
    vi.mocked(ordersService.approveMilestone).mockResolvedValue({ ok: true });

    const user = userEvent.setup();
    renderAt('/orders/ord-1');

    expect(await screen.findByText('1. Plumbing Piping')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Approve Completed Work/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Approve Completed Work/i }));

    await waitFor(() => {
      expect(ordersService.approveMilestone).toHaveBeenCalledWith('ord-1', 'ms-1');
    });
  });

  it('displays honest error banner if Easypaisa/JazzCash gateway is unconfigured (503)', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'c-u1',
        fullName: 'Bilal Customer',
        email: 'bilal@paklabour.pk',
        accountType: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(paymentsService.initiateMilestonePayment).mockRejectedValue(
      new Error('JazzCash merchant credentials are not configured.')
    );

    const user = userEvent.setup();
    renderAt('/payments/milestone/ms-1');

    await user.click(screen.getByText('JazzCash'));
    await user.click(screen.getByRole('button', { name: /Pay with JAZZCASH/i }));

    expect(await screen.findByText(/JazzCash merchant credentials are not configured/i)).toBeInTheDocument();
  });

  it('renders WorkerEarningsPage wallet totals and opens Withdraw Money dialog', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'w-u1',
        fullName: 'Ustad Tariq',
        email: 'tariq@paklabour.pk',
        accountType: 'WORKER',
        activeRole: 'WORKER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(paymentsService.getWorkerEarnings).mockResolvedValue({
      wallet: {
        totalEarnedPkr: 50000,
        pendingEarningsPkr: 15000,
        availableBalancePkr: 28500,
        withdrawnAmountPkr: 21500,
        platformCommissionTotalPkr: 2500
      },
      ledger: [
        { id: 'l1', type: 'MILESTONE_RELEASE', amountPkr: 28500, description: 'Brickwork approved', createdAt: new Date().toISOString() }
      ]
    });
    vi.mocked(paymentsService.getWithdrawals).mockResolvedValue([]);

    const user = userEvent.setup();
    renderAt('/worker/earnings');

    expect((await screen.findAllByText('PKR 28,500')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Withdraw Money' }));
    expect(await screen.findByText(/Mobile Wallet Number/i)).toBeInTheDocument();
  });

  it('allows customer to open direct JazzCash/Easypaisa modal and report Payment Sent', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'c-u1',
        fullName: 'Bilal Customer',
        email: 'bilal@paklabour.pk',
        accountType: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(ordersService.getOrderDetail).mockResolvedValue({
      id: 'ord-direct-1',
      orderRef: 'PL-ORD-99',
      jobId: 'j1',
      orderStatus: 'IN_PROGRESS',
      agreedAmountPkr: 1000,
      platformCommissionPkr: 0,
      createdAt: new Date().toISOString(),
      job: { id: 'j1', title: 'Electrician Work' },
      customer: { id: 'c1', user: { id: 'c-u1', fullName: 'Bilal Customer' } },
      worker: { id: 'w1', user: { id: 'w-u1', fullName: 'Ustad Tariq' } },
      milestones: [
        {
          id: 'ms-dir-1',
          projectId: 'ord-direct-1',
          sequenceNumber: 1,
          title: 'Complete Project Work',
          description: 'Wiring & switchboard',
          amountPkr: 1000,
          status: 'APPROVED',
          paymentStatus: 'UNPAID',
          revisionCount: 0,
          maxRevisions: 3
        }
      ]
    });
    vi.mocked(directPaymentsService.getOrderPaymentMethods).mockResolvedValue({
      workerName: 'Ustad Tariq',
      methods: [
        {
          id: 'pm-1',
          method: 'JAZZCASH',
          accountTitle: 'Muhammad Tariq',
          accountNumber: '03001234567',
          isDefault: true,
          ownershipConfirmed: true
        }
      ]
    });
    vi.mocked(directPaymentsService.getOrderPayments).mockResolvedValue([]);
    vi.mocked(directPaymentsService.reportOrderPayment).mockResolvedValue({
      id: 'dp-1',
      projectId: 'ord-direct-1',
      milestoneId: 'ms-dir-1',
      method: 'JAZZCASH',
      amountPkr: 1000,
      status: 'PAYMENT_REPORTED',
      createdAt: new Date().toISOString()
    });

    const user = userEvent.setup();
    renderAt('/orders/ord-direct-1');

    const payBtn = await screen.findByRole('button', { name: /Pay PKR 1,000 Directly/i });
    await user.click(payBtn);

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('03001234567')).toBeInTheDocument();
    await user.type(within(dialog).getByPlaceholderText(/TID 1234567890/i), 'TID-998877');
    await user.click(within(dialog).getByRole('button', { name: /Payment Sent/i }));

    await waitFor(() => {
      expect(directPaymentsService.reportOrderPayment).toHaveBeenCalledWith(
        'ord-direct-1',
        expect.objectContaining({
          milestoneId: 'ms-dir-1',
          method: 'JAZZCASH',
          transactionRef: 'TID-998877'
        })
      );
    });
  });

  it('allows worker to confirm receipt or report payment not received on OrderDetailMilestonesPage', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 'w-u1',
        fullName: 'Ustad Tariq',
        email: 'tariq@paklabour.pk',
        accountType: 'WORKER',
        activeRole: 'WORKER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(ordersService.getOrderDetail).mockResolvedValue({
      id: 'ord-direct-2',
      orderRef: 'PL-ORD-100',
      jobId: 'j2',
      orderStatus: 'IN_PROGRESS',
      agreedAmountPkr: 2500,
      platformCommissionPkr: 0,
      createdAt: new Date().toISOString(),
      job: { id: 'j2', title: 'Plumbing Repair' },
      customer: { id: 'c1', user: { id: 'c-u1', fullName: 'Bilal Customer' } },
      worker: { id: 'w1', user: { id: 'w-u1', fullName: 'Ustad Tariq' } },
      milestones: [
        {
          id: 'ms-dir-2',
          projectId: 'ord-direct-2',
          sequenceNumber: 1,
          title: 'Sink Valve Replacement',
          description: 'Replace main valve',
          amountPkr: 2500,
          status: 'APPROVED',
          paymentStatus: 'PAYMENT_REPORTED',
          revisionCount: 0,
          maxRevisions: 3
        }
      ]
    });
    vi.mocked(directPaymentsService.getOrderPayments).mockResolvedValue([
      {
        id: 'dp-2',
        projectId: 'ord-direct-2',
        milestoneId: 'ms-dir-2',
        method: 'EASYPAISA',
        amountPkr: 2500,
        status: 'PAYMENT_REPORTED',
        transactionRef: 'EP-55511',
        createdAt: new Date().toISOString()
      }
    ]);
    vi.mocked(directPaymentsService.confirmOrderPayment).mockResolvedValue({
      id: 'dp-2',
      projectId: 'ord-direct-2',
      milestoneId: 'ms-dir-2',
      method: 'EASYPAISA',
      amountPkr: 2500,
      status: 'CONFIRMED',
      createdAt: new Date().toISOString()
    });
    vi.mocked(directPaymentsService.disputeOrderPayment).mockResolvedValue({
      id: 'dp-2',
      projectId: 'ord-direct-2',
      milestoneId: 'ms-dir-2',
      method: 'EASYPAISA',
      amountPkr: 2500,
      status: 'DISPUTED',
      disputeReason: 'No SMS or balance received',
      createdAt: new Date().toISOString()
    });

    const user = userEvent.setup();
    renderAt('/orders/ord-direct-2');

    const confirmBtn = await screen.findByRole('button', { name: /Confirm Payment Received/i });
    await user.click(confirmBtn);
    await waitFor(() => {
      expect(directPaymentsService.confirmOrderPayment).toHaveBeenCalledWith('ord-direct-2', 'dp-2');
    });

    await user.click(screen.getByRole('button', { name: /Report Payment Not Received/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'No SMS or balance received');
    await user.click(within(dialog).getByRole('button', { name: /Report Not Received/i }));

    await waitFor(() => {
      expect(directPaymentsService.disputeOrderPayment).toHaveBeenCalledWith(
        'ord-direct-2',
        'dp-2',
        'No SMS or balance received'
      );
    });
  });
});
