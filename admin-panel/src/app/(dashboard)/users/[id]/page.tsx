'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api/client';

interface UserDetailResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountType: string;
  status: string;
  city: string | null;
  province: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  adminNotesTarget: Array<{ id: string; note: string; createdAt: string; author: { fullName: string } }>;
  timeline: Array<{ id: string; source: 'USER' | 'ADMIN'; type: string; description: string; timestamp: string }>;
}

export default function UserDetailPage() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [noteText, setNoteText] = React.useState('');

  const detailQuery = useQuery({
    queryKey: ['admin-user-detail', params.id],
    queryFn: () => apiRequest<UserDetailResponse>(`/admin/users/${params.id}`)
  });

  const addNoteMutation = useMutation({
    mutationFn: (note: string) =>
      apiRequest(`/admin/users/${params.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note })
      }),
    onSuccess: () => {
      setNoteText('');
      void queryClient.invalidateQueries({ queryKey: ['admin-user-detail', params.id] });
    }
  });

  return (
    <PermissionGate permission="users.view">
      {detailQuery.isLoading ? (
        <LoadingState />
      ) : detailQuery.isError ? (
        <ErrorState message={detailQuery.error.message} onRetry={() => void detailQuery.refetch()} />
      ) : detailQuery.data ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{detailQuery.data.data.fullName}</h1>
              <p className="text-sm text-muted-foreground">{detailQuery.data.data.email}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={detailQuery.data.data.accountType} />
              <StatusBadge status={detailQuery.data.data.status} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Account Metadata</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-muted-foreground">Phone</span>
                  <p className="font-medium">{detailQuery.data.data.phone || '—'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Location</span>
                  <p className="font-medium">
                    {detailQuery.data.data.city || '—'} {detailQuery.data.data.province ?? ''}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Registered</span>
                  <p className="font-medium">{format(new Date(detailQuery.data.data.createdAt), 'PPp')}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Last Login</span>
                  <p className="font-medium">
                    {detailQuery.data.data.lastLoginAt
                      ? format(new Date(detailQuery.data.data.lastLoginAt), 'PPp')
                      : 'Never'}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Administrative Notes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add internal note..."
                  />
                  <Button
                    size="sm"
                    disabled={noteText.trim().length < 2 || addNoteMutation.isPending}
                    onClick={() => addNoteMutation.mutate(noteText.trim())}
                  >
                    Save
                  </Button>
                </div>
                <div className="space-y-2">
                  {detailQuery.data.data.adminNotesTarget.map((n) => (
                    <div key={n.id} className="rounded border p-2.5 text-xs">
                      <p>{n.note}</p>
                      <p className="mt-1 text-muted-foreground">
                        {n.author.fullName} · {format(new Date(n.createdAt), 'PPp')}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Unified Activity Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {detailQuery.data.data.timeline.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded border px-3 py-2 text-xs">
                  <div>
                    <StatusBadge status={item.source} />
                    <span className="ml-2 font-medium">{item.description}</span>
                  </div>
                  <span className="text-muted-foreground">{format(new Date(item.timestamp), 'PPp')}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </PermissionGate>
  );
}
