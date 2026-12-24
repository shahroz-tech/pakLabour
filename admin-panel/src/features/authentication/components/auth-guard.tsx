'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { attemptTokenRefresh } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { LoadingState } from '@/components/feedback/state-views';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { accessToken, user, initialized, setInitialized } = useAuthStore();
  const refreshAttemptedRef = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    async function bootstrap() {
      if (accessToken && user) {
        if (!initialized) setInitialized(true);
        return;
      }
      if (refreshAttemptedRef.current) {
        router.replace('/login');
        return;
      }
      refreshAttemptedRef.current = true;
      const nextToken = await attemptTokenRefresh();
      if (!active) return;
      if (!nextToken) {
        router.replace('/login');
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [accessToken, user, initialized, setInitialized, router]);

  if (!initialized || !accessToken || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label="Verifying administrator session..." />
      </div>
    );
  }

  return <>{children}</>;
}
