'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Send } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/dialogs/confirm-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface NotificationRecord {
  id: string;
  type: string;
  channel: string;
  title: string;
  deliveryStatus: string;
  createdAt: string;
  user: { fullName: string; accountType: string };
}

export default function NotificationsPage() {
  const user = useAuthStore((s) => s.user);
  const canSend = hasPermission(user, 'notifications.send');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [audience, setAudience] = React.useState<'ALL' | 'CUSTOMERS' | 'WORKERS'>('ALL');
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-notifications', page, search],
    queryFn: () =>
      apiRequest<NotificationRecord[]>(
        `/admin/notifications?page=${page}&limit=25${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      apiRequest('/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({ audience, channel: 'IN_APP', title: title.trim(), body: body.trim() })
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      setComposeOpen(false);
      setTitle('');
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['admin-notifications'] });
    }
  });

  const columns: DataColumn<NotificationRecord>[] = [
    { key: 'title', header: 'Title', render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'recipient', header: 'Recipient', render: (r) => `${r.user.fullName} (${r.user.accountType})` },
    { key: 'channel', header: 'Channel', render: (r) => <StatusBadge status={r.channel} /> },
    { key: 'status', header: 'Delivery', render: (r) => <StatusBadge status={r.deliveryStatus} /> },
    { key: 'createdAt', header: 'Created', render: (r) => format(new Date(r.createdAt), 'PPp') }
  ];

  return (
    <PermissionGate permission="notifications.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Notification Management</h1>
            <p className="text-sm text-muted-foreground">Inspect notification delivery history and send confirmed system notices.</p>
          </div>
          {canSend ? (
            <Button onClick={() => setComposeOpen(true)}>
              <Send className="h-4 w-4" />
              Send Broadcast
            </Button>
          ) : null}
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
          searchPlaceholder="Search notifications..."
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          onPageChange={setPage}
        />

        <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Compose System Broadcast</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Audience</Label>
                <select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
                  <option value="ALL">All Active Customers & Workers</option>
                  <option value="CUSTOMERS">Customers Only</option>
                  <option value="WORKERS">Workers Only</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-1"><Label>Message</Label><Input value={body} onChange={(e) => setBody(e.target.value)} /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setComposeOpen(false)}>Cancel</Button>
              <Button disabled={title.trim().length < 3 || body.trim().length < 5} onClick={() => setConfirmOpen(true)}>
                Review & Confirm
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Confirm Bulk Notification"
          description={`Send "${title}" to ${audience}? This action will be recorded in the audit log.`}
          confirmLabel="Send Broadcast"
          loading={sendMutation.isPending}
          onConfirm={() => sendMutation.mutate()}
        />
      </div>
    </PermissionGate>
  );
}
