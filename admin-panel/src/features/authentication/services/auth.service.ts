import { apiRequest } from '@/lib/api/client';
import type { AdminSessionItem, AdminUser } from '@/types/api';

export interface LoginPayload {
  email: string;
  password: string;
  mfaCode?: string;
}

export interface LoginResponse {
  accessToken: string;
  sessionId: string;
  user: AdminUser;
}

export const authService = {
  login: (payload: LoginPayload) =>
    apiRequest<LoginResponse>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true
    }),

  logout: () =>
    apiRequest<{ loggedOut: boolean }>('/admin/auth/logout', {
      method: 'POST'
    }),

  getMe: () => apiRequest<AdminUser>('/admin/auth/me'),

  forgotPassword: (email: string) =>
    apiRequest<{ message: string; requested: boolean; devResetToken?: string }>(
      '/admin/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuth: true
      }
    ),

  resetPassword: (token: string, newPassword: string) =>
    apiRequest<{ reset: boolean }>('/admin/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
      skipAuth: true
    }),

  getSessions: () => apiRequest<AdminSessionItem[]>('/admin/auth/sessions'),

  revokeSession: (sessionId: string) =>
    apiRequest<{ revoked: boolean; sessionId: string }>(`/admin/auth/sessions/${sessionId}`, {
      method: 'DELETE'
    })
};
