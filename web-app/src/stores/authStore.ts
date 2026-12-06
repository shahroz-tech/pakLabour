import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ActiveRole, AuthUser } from '@/types/api';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  language: 'en' | 'ur';
  setSession: (payload: { user: AuthUser; accessToken: string; refreshToken: string }) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: AuthUser) => void;
  setActiveRole: (role: ActiveRole) => void;
  setLanguage: (lang: 'en' | 'ur') => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      language: 'en',
      setSession: ({ user, accessToken, refreshToken }) =>
        set({
          user,
          accessToken,
          refreshToken,
          language: user.preferredLanguage === 'ur' ? 'ur' : 'en'
        }),
      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
      setUser: (user) => set({ user }),
      setActiveRole: (activeRole) =>
        set((state) => ({
          user: state.user ? { ...state.user, activeRole } : null
        })),
      setLanguage: (language) => set({ language }),
      clearSession: () => set({ user: null, accessToken: null, refreshToken: null })
    }),
    {
      name: 'paklabour-web-auth',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        language: state.language
      })
    }
  )
);
