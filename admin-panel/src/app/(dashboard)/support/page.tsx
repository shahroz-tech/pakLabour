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

interface TicketRecord {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  requester: { fullName: string; email: string };
}

export default function SupportPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'support.manage');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [target, setTarget] = React.useState<TicketRecord | null>(null);
  const [status, setStatus] = React.useState('IN_PROGRESS');
  const [replyBody, setReplyBody] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-support-tickets', page],
    queryFn: () => apiRequest<TicketRecord[]>(`/admin/support/tickets?page=${page}&limit=20`)
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      await apiRequest(`/admin/support/tickets/${target!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      if (replyBody.trim().length >= 2) {
        await apiRequest(`/admin/support/tickets/${target!.id}/replies`, {
          method: 'POST',
          body: JSON.stringify({ body: replyBody.trim(), isInternal: false })
        });
      }
    },
    onSuccess: () => {
      setTarget(null);
      setReplyBody('');
      void queryClient.invalidateQueries({ queryKey: ['admin-support-tickets'] });
    }
  });

  const columns: DataColumn<TicketRecord>[] = [
    { key: 'ticketNumber', header: 'Ticket #', render: (r) => <span className="font-mono text-xs">{r.ticketNumber}</span> },
    { key: 'subject', header: 'Subject', render: (r) => <span className="font-medium">{r.subject}</span> },
    { key: 'requester', header: 'Requester', render: (r) => r.requester.fullName },
    { key: 'priority', header: 'Priority', render: (r) => <StatusBadge status={r.priority} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'createdAt', header: 'Created', render: (r) => format(new Date(r.createdAt), 'PP') },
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
            Respond
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="support.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customer Support Tickets</h1>
          <p className="text-sm text-muted-foreground">Manage support queues, agent replies, internal notes, and resolution SLAs.</p>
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
          onPageChange={setPage}
        />

        <Dialog open={Boolean(target)} onOpenChange={(o) => !o && setTarget(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Update Ticket {target?.ticketNumber}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Status</Label>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
                  <option value="OPEN">Open</option>
                  <option value="ASSIGNED">Assigned</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="AWAITING_USER">Awaiting User</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Reply Message (optional)</Label>
                <Input value={replyBody} onChange={(e) => setReplyBody(e.target.value)} placeholder="Write reply to user..." />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
              <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>Save Update</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
