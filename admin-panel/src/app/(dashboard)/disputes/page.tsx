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

interface DisputeRecord {
  id: string;
  type: string;
  summary: string;
  status: string;
  createdAt: string;
  project: { id: string; agreedAmountPkr: string; job: { title: string } };
}

export default function DisputesPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'disputes.manage');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [target, setTarget] = React.useState<DisputeRecord | null>(null);
  const [status, setStatus] = React.useState('UNDER_REVIEW');
  const [resolutionSummary, setResolutionSummary] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-disputes', page],
    queryFn: () => apiRequest<DisputeRecord[]>(`/admin/disputes?page=${page}&limit=20`)
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/admin/disputes/${target!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionSummary: resolutionSummary.trim() || undefined })
      }),
    onSuccess: () => {
      setTarget(null);
      setResolutionSummary('');
      void queryClient.invalidateQueries({ queryKey: ['admin-disputes'] });
    }
  });

  const columns: DataColumn<DisputeRecord>[] = [
    { key: 'project', header: 'Project', render: (r) => <span className="font-medium">{r.project.job.title}</span> },
    { key: 'type', header: 'Dispute Type', render: (r) => <StatusBadge status={r.type} /> },
    { key: 'amount', header: 'Amount (PKR)', render: (r) => Number(r.project.agreedAmountPkr).toLocaleString() },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'createdAt', header: 'Opened', render: (r) => format(new Date(r.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Actions',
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
            Investigate
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="disputes.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dispute Management</h1>
          <p className="text-sm text-muted-foreground">
            Administrative case records for completion, payment, conduct, and contract disputes.
          </p>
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
            <DialogHeader><DialogTitle>Update Dispute Case</DialogTitle></DialogHeader>
            {target ? (
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-semibold text-muted-foreground">Dispute Summary</p>
                <p className="mt-1 whitespace-pre-wrap">{target.summary}</p>
              </div>
            ) : null}
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="disp-status">Status</Label>
                <select
                  id="disp-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  <option value="OPEN">Open</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="AWAITING_INFO">Awaiting Information</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="ESCALATED">Escalated</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="disp-res">Administrative Case Notes</Label>
                <Input id="disp-res" value={resolutionSummary} onChange={(e) => setResolutionSummary(e.target.value)} />
              </div>
              {updateMutation.isError ? (
                <p className="text-xs text-destructive">{updateMutation.error.message}</p>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
              <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>Update Case</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
