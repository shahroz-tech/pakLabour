import { create } from 'zustand';
import type { AdminUser } from '@/types/api';

interface AuthState {
  accessToken: string | null;
  user: AdminUser | null;
  initialized: boolean;
  setSession: (accessToken: string, user: AdminUser) => void;
  setUser: (user: AdminUser | null) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  initialized: false,
  setSession: (accessToken, user) => set({ accessToken, user, initialized: true }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ accessToken: null, user: null, initialized: true }),
  setInitialized: (initialized) => set({ initialized })
}));
