'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Flag } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface JobRecord {
  id: string;
  title: string;
  budgetPkr: string;
  city: string;
  status: string;
  moderationStatus: string;
  createdAt: string;
  category: { id: string; name: string };
  customer: { user: { id: string; fullName: string } };
  _count: { bids: number };
}

export default function JobsPage() {
  const user = useAuthStore((s) => s.user);
  const canModerate = hasPermission(user, 'jobs.moderate');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [modTarget, setModTarget] = React.useState<JobRecord | null>(null);
  const [action, setAction] = React.useState<'APPROVE' | 'FLAG' | 'HIDE' | 'REMOVE' | 'RESTORE' | 'CLOSE'>('FLAG');
  const [reason, setReason] = React.useState('');

  const jobsQuery = useQuery({
    queryKey: ['admin-jobs', page, search, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      return apiRequest<JobRecord[]>(`/admin/jobs?${p.toString()}`);
    }
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, act, reasonText }: { id: string; act: string; reasonText: string }) =>
      apiRequest(`/admin/jobs/${id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ action: act, reason: reasonText })
      }),
    onSuccess: () => {
      setModTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    }
  });

  const columns: DataColumn<JobRecord>[] = [
    {
      key: 'title',
      header: 'Job',
      render: (r) => (
        <div>
          <div className="font-medium">{r.title}</div>
          <div className="text-xs text-muted-foreground">
            {r.customer.user.fullName} · {r.category.name}
          </div>
        </div>
      )
    },
    { key: 'budget', header: 'Budget (PKR)', render: (r) => Number(r.budgetPkr).toLocaleString() },
    { key: 'city', header: 'Location', render: (r) => r.city },
    { key: 'bids', header: 'Bids', render: (r) => r._count.bids },
    { key: 'status', header: 'Job Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'moderation', header: 'Moderation', render: (r) => <StatusBadge status={r.moderationStatus} /> },
    { key: 'createdAt', header: 'Posted', render: (r) => format(new Date(r.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canModerate ? (
          <Button variant="outline" size="sm" onClick={() => setModTarget(r)}>
            <Flag className="h-3.5 w-3.5" />
            Moderate
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="jobs.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Job Management & Moderation</h1>
          <p className="text-sm text-muted-foreground">Review construction job postings, bids count, and moderation state.</p>
        </div>

        <DataTable
          columns={columns}
          data={jobsQuery.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={jobsQuery.isLoading}
          error={jobsQuery.isError ? jobsQuery.error.message : null}
          onRetry={() => void jobsQuery.refetch()}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search job titles..."
          page={jobsQuery.data?.meta?.page ?? 1}
          totalPages={jobsQuery.data?.meta?.totalPages ?? 1}
          totalItems={jobsQuery.data?.meta?.total}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by job status"
              className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="CLOSED">Closed</option>
            </select>
          }
        />

        <Dialog open={Boolean(modTarget)} onOpenChange={(o) => !o && setModTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Moderate Job Posting</DialogTitle>
              <DialogDescription>{modTarget?.title}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="job-action">Moderation Action</Label>
                <select
                  id="job-action"
                  value={action}
                  onChange={(e) => setAction(e.target.value as typeof action)}
                  className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  <option value="FLAG">Flag for Review</option>
                  <option value="HIDE">Hide from Marketplace</option>
                  <option value="REMOVE">Remove Violating Job</option>
                  <option value="RESTORE">Restore Job</option>
                  <option value="CLOSE">Close Job</option>
                  <option value="APPROVE">Approve</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="job-reason">Reason</Label>
                <Input
                  id="job-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide moderation rationale (min 5 chars)"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setModTarget(null)}>
                Cancel
              </Button>
              <Button
                disabled={reason.trim().length < 5 || moderateMutation.isPending}
                onClick={() =>
                  modTarget &&
                  moderateMutation.mutate({ id: modTarget.id, act: action, reasonText: reason.trim() })
                }
              >
                Apply Action
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
