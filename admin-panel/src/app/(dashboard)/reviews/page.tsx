'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { EyeOff, RotateCcw } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface ReviewRecord {
  id: string;
  rating: number;
  comment: string;
  moderationStatus: string;
  createdAt: string;
  customer: { user: { fullName: string } };
  worker: { user: { fullName: string } };
  sentiment: { label: string | null; confidence: number | null } | null;
}

export default function ReviewsPage() {
  const user = useAuthStore((s) => s.user);
  const canModerate = hasPermission(user, 'reviews.moderate');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [modTarget, setModTarget] = React.useState<{ review: ReviewRecord; action: 'HIDE' | 'RESTORE' } | null>(null);
  const [reason, setReason] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-reviews', page, search],
    queryFn: () =>
      apiRequest<ReviewRecord[]>(
        `/admin/reviews?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, action, reasonText }: { id: string; action: 'HIDE' | 'RESTORE'; reasonText: string }) =>
      apiRequest(`/admin/reviews/${id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: reasonText })
      }),
    onSuccess: () => {
      setModTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    }
  });

  const columns: DataColumn<ReviewRecord>[] = [
    { key: 'parties', header: 'Customer → Worker', render: (r) => `${r.customer.user.fullName} → ${r.worker.user.fullName}` },
    { key: 'rating', header: 'Rating', render: (r) => `${r.rating} / 5` },
    { key: 'comment', header: 'Review Text', render: (r) => <span className="line-clamp-2 max-w-xs text-xs">{r.comment}</span> },
    {
      key: 'sentiment',
      header: 'NLP Sentiment',
      render: (r) => (r.sentiment?.label ? <StatusBadge status={r.sentiment.label} /> : <StatusBadge status="PENDING" />)
    },
    { key: 'moderation', header: 'Moderation', render: (r) => <StatusBadge status={r.moderationStatus} /> },
    { key: 'date', header: 'Date', render: (r) => format(new Date(r.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canModerate ? (
          r.moderationStatus === 'HIDDEN' ? (
            <Button variant="outline" size="sm" onClick={() => setModTarget({ review: r, action: 'RESTORE' })}>
              <RotateCcw className="h-3.5 w-3.5" /> Restore
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setModTarget({ review: r, action: 'HIDE' })}>
              <EyeOff className="h-3.5 w-3.5" /> Hide
            </Button>
          )
        ) : null
    }
  ];

  return (
    <PermissionGate permission="reviews.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reviews & Reputation Moderation</h1>
          <p className="text-sm text-muted-foreground">
            Customer review text and ratings are immutable; policy violations are hidden with audited reasons.
          </p>
        </div>

        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search review content..."
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          totalItems={query.data?.meta?.total}
          onPageChange={setPage}
        />

        <Dialog open={Boolean(modTarget)} onOpenChange={(o) => !o && setModTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{modTarget?.action === 'HIDE' ? 'Hide Review' : 'Restore Review'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-1">
              <Label htmlFor="rev-reason">Moderation Reason</Label>
              <Input id="rev-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setModTarget(null)}>Cancel</Button>
              <Button
                disabled={reason.trim().length < 5 || moderateMutation.isPending}
                onClick={() =>
                  modTarget &&
                  moderateMutation.mutate({
                    id: modTarget.review.id,
                    action: modTarget.action,
                    reasonText: reason.trim()
                  })
                }
              >
                Confirm
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
