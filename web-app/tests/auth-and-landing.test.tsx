import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRouter } from '@/app/router/AppRouter';
import { applyDocumentLanguage } from '@/locales/i18n';
import { authService, marketplaceService, ordersService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

vi.mock('@/services/apiServices', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
    updateMe: vi.fn(),
    switchRole: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn()
  },
  marketplaceService: {
    getCategories: vi.fn(),
    getSkills: vi.fn(),
    searchWorkers: vi.fn(),
    getWorkerProfile: vi.fn(),
    getRecommendedWorkers: vi.fn(),
    searchJobs: vi.fn(),
    getJobDetail: vi.fn(),
    getMyJobs: vi.fn(),
    getRecommendedJobs: vi.fn()
  },
  ordersService: {
    getOrders: vi.fn(),
    getMyBids: vi.fn(),
    getJobBids: vi.fn(),
    getOrderDetail: vi.fn(),
    submitBid: vi.fn()
  },
  paymentsService: {
    getWorkerEarnings: vi.fn(),
    getWithdrawals: vi.fn()
  },
  commsService: {
    getNotifications: vi.fn().mockResolvedValue([]),
    getConversations: vi.fn().mockResolvedValue([])
  }
}));

function renderRoute(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Pak-Labour Web Auth, Localization & Landing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearSession();
    applyDocumentLanguage('en');
  });

  it('renders public landing page with live categories and switches to Urdu RTL cleanly', async () => {
    vi.mocked(marketplaceService.getCategories).mockResolvedValue([
      { id: 'cat-1', name: 'Tile Installation', slug: 'tile-installation' }
    ]);
    vi.mocked(marketplaceService.getRecommendedWorkers).mockResolvedValue({
      source: 'rule_based_ranking',
      workers: []
    });

    const user = userEvent.setup();
    renderRoute('/');

    expect(await screen.findByText('Find Skilled Construction Workers Near You')).toBeInTheDocument();
    expect(await screen.findByText('Tile Installation')).toBeInTheDocument();

    const langBtn = screen.getByRole('button', { name: 'Toggle language' });
    await user.click(langBtn);

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByText('اپنے قریب ماہر مزدور اور مستری تلاش کریں')).toBeInTheDocument();
  });

  it('validates login fields and signs in customer to dashboard', async () => {
    vi.mocked(authService.login).mockResolvedValue({
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: {
        id: 'u-1',
        fullName: 'Bilal Customer',
        email: 'bilal@paklabour.pk',
        accountType: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        preferredLanguage: 'en',
        city: 'Lahore'
      }
    });
    vi.mocked(marketplaceService.getMyJobs).mockResolvedValue([]);
    vi.mocked(ordersService.getOrders).mockResolvedValue([]);
    vi.mocked(marketplaceService.getRecommendedWorkers).mockResolvedValue({ source: 'rule', workers: [] });

    const user = userEvent.setup();
    renderRoute('/login');

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText(/Enter your email address or mobile number/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email or Mobile Number/i), '03001234567');
    await user.type(screen.getByLabelText(/^Password$/i), 'Secret123!');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByText('Welcome, Bilal Customer')).toBeInTheDocument();
    });
  });

  it('validates Pakistani mobile number format on registration', async () => {
    const user = userEvent.setup();
    renderRoute('/register');

    await user.type(screen.getByPlaceholderText('e.g. Tariq Mahmood'), 'Ustad Tariq');
    await user.type(screen.getByPlaceholderText('03001234567'), '12345');
    await user.type(screen.getByPlaceholderText('name@example.com'), 'tariq@paklabour.pk');

    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText(/Enter a valid Pakistani mobile number/i)).toBeInTheDocument();
  });
});
