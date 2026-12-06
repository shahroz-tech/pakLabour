import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '@/app/(auth)/login/page';
import { useAuthStore } from '@/stores/auth-store';
import { ApiClientError } from '@/lib/api/client';

const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() })
}));

const mockLogin = vi.fn();
vi.mock('@/features/authentication/services/auth.service', () => ({
  authService: {
    login: (...args: unknown[]) => mockLogin(...args)
  }
}));

describe('Admin Login Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearSession();
  });

  it('shows validation errors for invalid email and empty password', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/valid administrator email/i)).toBeInTheDocument();
    expect(await screen.findByText(/password is required/i)).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('displays server error message when credentials fail', async () => {
    const user = userEvent.setup();
    mockLogin.mockRejectedValue(new ApiClientError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));

    render(<LoginPage />);
    await user.type(screen.getByLabelText(/email address/i), 'admin@paklabour.pk');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass!123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('stores session and redirects to /dashboard on valid login', async () => {
    const user = userEvent.setup();
    mockLogin.mockResolvedValue({
      success: true,
      data: {
        accessToken: 'jwt-token',
        sessionId: 'sess-1',
        user: {
          id: 'u1',
          fullName: 'Super Admin',
          email: 'super@paklabour.pk',
          avatarUrl: null,
          department: 'Exec',
          mfaEnabled: false,
          role: { id: 'r1', name: 'Super Admin', slug: 'super-admin' },
          permissions: ['dashboard.view']
        }
      }
    });

    render(<LoginPage />);
    await user.type(screen.getByLabelText(/email address/i), 'super@paklabour.pk');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass!2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/dashboard'));
    expect(useAuthStore.getState().accessToken).toBe('jwt-token');
  });
});
