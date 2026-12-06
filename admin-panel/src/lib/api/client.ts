import { useAuthStore } from '@/stores/auth-store';
import type { AdminUser, ApiResponse } from '@/types/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, string[]>;

  constructor(status: number, code: string, message: string, details?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/admin/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        if (!res.ok) {
          useAuthStore.getState().clearSession();
          return null;
        }
        const json = (await res.json()) as ApiResponse<{ accessToken: string; user: AdminUser }>;
        if (json.success && json.data?.accessToken) {
          useAuthStore.getState().setSession(json.data.accessToken, json.data.user);
          return json.data.accessToken;
        }
        useAuthStore.getState().clearSession();
        return null;
      } catch {
        useAuthStore.getState().clearSession();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  timeoutMs?: number;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { skipAuth = false, timeoutMs = 15000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const buildHeaders = (token: string | null): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(token && !skipAuth ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers ?? {})
  });

  try {
    const token = useAuthStore.getState().accessToken;
    let res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: 'include',
      headers: buildHeaders(token),
      signal: controller.signal
    });

    if (res.status === 401 && !skipAuth && !path.includes('/admin/auth/login')) {
      const nextToken = await attemptTokenRefresh();
      if (nextToken) {
        res = await fetch(`${API_BASE_URL}${path}`, {
          ...rest,
          credentials: 'include',
          headers: buildHeaders(nextToken),
          signal: controller.signal
        });
      }
    }

    const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;

    if (!res.ok || !payload?.success) {
      throw new ApiClientError(
        res.status,
        payload?.error?.code ?? 'REQUEST_FAILED',
        payload?.error?.message ?? `Request failed with status ${res.status}`,
        payload?.error?.details
      );
    }

    return payload;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(408, 'REQUEST_TIMEOUT', 'Request timed out');
    }
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach Pak-Labour backend API');
  } finally {
    clearTimeout(timer);
  }
}

export { attemptTokenRefresh, API_BASE_URL };
