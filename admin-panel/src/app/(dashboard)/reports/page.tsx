'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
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

interface ReportRecord {
  id: string;
  category: string;
  description: string;
  priority: string;
  status: string;
  createdAt: string;
  reporter: { fullName: string };
  reportedUser: { fullName: string } | null;
}

export default function ReportsPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'reports.manage');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [target, setTarget] = React.useState<ReportRecord | null>(null);
  const [status, setStatus] = React.useState('UNDER_REVIEW');
  const [resolutionSummary, setResolutionSummary] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-reports', page],
    queryFn: () => apiRequest<ReportRecord[]>(`/admin/reports?page=${page}&limit=20`)
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/admin/reports/${target!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionSummary: resolutionSummary.trim() || undefined })
      }),
    onSuccess: () => {
      setTarget(null);
      setResolutionSummary('');
      void queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
    }
  });

  const columns: DataColumn<ReportRecord>[] = [
    { key: 'category', header: 'Category', render: (r) => <span className="font-medium">{r.category}</span> },
    { key: 'reporter', header: 'Reporter', render: (r) => r.reporter.fullName },
    { key: 'reported', header: 'Reported User', render: (r) => r.reportedUser?.fullName || 'Content / Job' },
    { key: 'priority', header: 'Priority', render: (r) => <StatusBadge status={r.priority} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Submitted', render: (r) => format(new Date(r.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Manage',
      render: (r) =>
        canManage ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setTarget(r);
              setStatus(r.status);
            }}
          >
            Update
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="reports.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Complaints Center</h1>
          <p className="text-sm text-muted-foreground">Investigate user reports, assign cases, and record resolution outcomes.</p>
        </div>
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          totalItems={query.data?.meta?.total}
          onPageChange={setPage}
        />

        <Dialog open={Boolean(target)} onOpenChange={(o) => !o && setTarget(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Update Report Status</DialogTitle></DialogHeader>
            {target ? (
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-semibold text-muted-foreground">Report Description</p>
                <p className="mt-1 whitespace-pre-wrap">{target.description}</p>
              </div>
            ) : null}
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="rep-status">Status</Label>
                <select
                  id="rep-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  <option value="OPEN">Open</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="AWAITING_INFO">Awaiting Information</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="ESCALATED">Escalated</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rep-res">Resolution / Investigation Notes</Label>
                <Input id="rep-res" value={resolutionSummary} onChange={(e) => setResolutionSummary(e.target.value)} />
              </div>
              {updateMutation.isError ? (
                <p className="text-xs text-destructive">{updateMutation.error.message}</p>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
              <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
