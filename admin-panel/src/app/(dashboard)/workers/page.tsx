'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, XCircle } from 'lucide-react';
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
import { ConfirmDialog } from '@/components/dialogs/confirm-dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface WorkerRecord {
  id: string;
  experienceYears: number;
  averageRating: number;
  totalReviews: number;
  completedJobsCount: number;
  verificationStatus: string;
  availability: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    city: string | null;
    status: string;
  };
  skills: Array<{ skill: { id: string; name: string } }>;
}

export default function WorkersPage() {
  const user = useAuthStore((s) => s.user);
  const canVerify = hasPermission(user, 'workers.verify');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [verifyFilter, setVerifyFilter] = React.useState('');
  const [approveTarget, setApproveTarget] = React.useState<WorkerRecord | null>(null);
  const [rejectTarget, setRejectTarget] = React.useState<WorkerRecord | null>(null);
  const [rejectReason, setRejectReason] = React.useState('');

  const workersQuery = useQuery({
    queryKey: ['admin-workers', page, search, verifyFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) p.set('search', search);
      if (verifyFilter) p.set('verificationStatus', verifyFilter);
      return apiRequest<WorkerRecord[]>(`/admin/workers?${p.toString()}`);
    }
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/workers/${id}/verify`, { method: 'POST' }),
    onSuccess: () => {
      setApproveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-workers'] });
    }
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/admin/workers/${id}/reject-verification`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    onSuccess: () => {
      setRejectTarget(null);
      setRejectReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-workers'] });
    }
  });

  const columns: DataColumn<WorkerRecord>[] = [
    {
      key: 'name',
      header: 'Worker',
      render: (row) => (
        <div>
          <div className="font-medium">{row.user.fullName}</div>
          <div className="text-xs text-muted-foreground">
            {row.skills.map((s) => s.skill.name).join(', ') || 'No skills listed'}
          </div>
        </div>
      )
    },
    { key: 'experience', header: 'Experience', render: (row) => `${row.experienceYears} yrs` },
    { key: 'location', header: 'Location', render: (row) => row.user.city || '—' },
    {
      key: 'rating',
      header: 'Rating',
      render: (row) => `${row.averageRating.toFixed(1)} (${row.totalReviews})`
    },
    { key: 'completed', header: 'Completed', render: (row) => row.completedJobsCount },
    {
      key: 'verification',
      header: 'Verification',
      render: (row) => <StatusBadge status={row.verificationStatus} />
    },
    { key: 'availability', header: 'Availability', render: (row) => <StatusBadge status={row.availability} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/workers/${row.id}`}>
              <Eye className="h-3.5 w-3.5" />
            </Link>
          </Button>
          {canVerify && ['PENDING', 'UNDER_REVIEW'].includes(row.verificationStatus) ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setApproveTarget(row)}>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => setRejectTarget(row)}>
                <XCircle className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </>
          ) : null}
        </div>
      )
    }
  ];

  return (
    <PermissionGate permission="workers.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Worker Management & Verification</h1>
          <p className="text-sm text-muted-foreground">
            Inspect construction worker profiles, skills, portfolios, and document verification requests.
          </p>
        </div>

        <DataTable
          columns={columns}
          data={workersQuery.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={workersQuery.isLoading}
          error={workersQuery.isError ? workersQuery.error.message : null}
          onRetry={() => void workersQuery.refetch()}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search workers..."
          page={workersQuery.data?.meta?.page ?? 1}
          totalPages={workersQuery.data?.meta?.totalPages ?? 1}
          totalItems={workersQuery.data?.meta?.total}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={verifyFilter}
              onChange={(e) => {
                setVerifyFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by verification status"
              className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
            >
              <option value="">All Verification Statuses</option>
              <option value="NOT_SUBMITTED">Not Submitted</option>
              <option value="PENDING">Pending</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>
          }
        />

        <ConfirmDialog
          open={Boolean(approveTarget)}
          onOpenChange={(o) => !o && setApproveTarget(null)}
          title="Approve Worker Verification"
          description={`Mark ${approveTarget?.user.fullName} as Verified?`}
          confirmLabel="Approve Verification"
          loading={approveMutation.isPending}
          onConfirm={() => approveTarget && approveMutation.mutate(approveTarget.id)}
        />

        <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject Worker Verification</DialogTitle>
              <DialogDescription>Provide a clear reason for {rejectTarget?.user.fullName} to re-submit.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="reject-reason">Rejection Reason</Label>
              <Input
                id="reject-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Blurry CNIC image or mismatched name"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRejectTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={rejectReason.trim().length < 5 || rejectMutation.isPending}
                onClick={() =>
                  rejectTarget &&
                  rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() })
                }
              >
                Reject Verification
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
