'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/dialogs/confirm-dialog';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { authService } from '@/features/authentication/services/auth.service';
import { useAuthStore } from '@/stores/auth-store';
import type { AdminSessionItem } from '@/types/api';

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [revokeTarget, setRevokeTarget] = React.useState<AdminSessionItem | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['admin-sessions'],
    queryFn: () => authService.getSessions()
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) => authService.revokeSession(sessionId),
    onSuccess: () => {
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Profile & Sessions</h1>
        <p className="text-sm text-muted-foreground">
          Review your administrative identity, role assignment, and active login sessions.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Administrator Account
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Full Name</p>
            <p className="text-sm font-medium">{user?.fullName}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Email</p>
            <p className="text-sm font-medium">{user?.email}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Role</p>
            <p className="text-sm font-medium">{user?.role.name}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">MFA Status</p>
            <Badge variant={user?.mfaEnabled ? 'success' : 'secondary'}>
              {user?.mfaEnabled ? 'Enabled' : 'Not Configured'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MonitorSmartphone className="h-4 w-4 text-primary" />
            Device & Session History
          </CardTitle>
          <CardDescription>Revoke any unrecognized or stale administrator sessions immediately.</CardDescription>
        </CardHeader>
        <CardContent>
          {sessionsQuery.isLoading ? (
            <LoadingState label="Loading session history..." />
          ) : sessionsQuery.isError ? (
            <ErrorState
              message={sessionsQuery.error.message}
              onRetry={() => void sessionsQuery.refetch()}
            />
          ) : (
            <div className="space-y-3">
              {(sessionsQuery.data?.data ?? []).map((sess) => (
                <div
                  key={sess.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{sess.deviceLabel || 'Browser Session'}</span>
                      {sess.isCurrent ? <Badge variant="success">Current</Badge> : null}
                      {sess.revokedAt ? <Badge variant="secondary">Revoked</Badge> : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      IP: {sess.ipAddress || 'Unknown'} · Last activity:{' '}
                      {format(new Date(sess.lastActivityAt), 'PPp')}
                    </p>
                  </div>
                  {!sess.revokedAt && !sess.isCurrent ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRevokeTarget(sess)}
                    >
                      Revoke Session
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke Administrator Session"
        description={`Revoke session on "${revokeTarget?.deviceLabel || 'Unknown device'}"? That device will be logged out immediately.`}
        confirmLabel="Revoke Session"
        destructive
        loading={revokeMutation.isPending}
        onConfirm={() => revokeTarget && revokeMutation.mutate(revokeTarget.id)}
      />
    </div>
  );
}
