'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Eye, ShieldBan, ShieldCheck } from 'lucide-react';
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
import { apiRequest, API_BASE_URL } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface UserListItem {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountType: string;
  status: string;
  city: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function UsersPage() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.accessToken);
  const canSuspend = hasPermission(user, 'users.suspend');
  const canExport = hasPermission(user, 'users.export');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [modTarget, setModTarget] = React.useState<{ user: UserListItem; action: 'suspend' | 'reactivate' } | null>(
    null
  );
  const [reason, setReason] = React.useState('');
  const [actionError, setActionError] = React.useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin-users', page, search, typeFilter, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) p.set('search', search);
      if (typeFilter) p.set('accountType', typeFilter);
      if (statusFilter) p.set('status', statusFilter);
      return apiRequest<UserListItem[]>(`/admin/users?${p.toString()}`);
    }
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, action, reasonText }: { id: string; action: 'suspend' | 'reactivate'; reasonText: string }) =>
      apiRequest(`/admin/users/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reason: reasonText })
      }),
    onSuccess: () => {
      setModTarget(null);
      setReason('');
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setActionError(err.message)
  });

  const handleExport = async () => {
    const res = await fetch(`${API_BASE_URL}/admin/users/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: 'include'
    });
    if (!res.ok) return;
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pak-labour-users.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: DataColumn<UserListItem>[] = [
    {
      key: 'fullName',
      header: 'User',
      sortable: true,
      render: (row) => (
        <div>
          <div className="font-medium">{row.fullName}</div>
          <div className="text-xs text-muted-foreground">{row.email}</div>
        </div>
      )
    },
    { key: 'accountType', header: 'Type', render: (row) => <StatusBadge status={row.accountType} /> },
    { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'city', header: 'Location', render: (row) => row.city || '—' },
    {
      key: 'createdAt',
      header: 'Registered',
      render: (row) => format(new Date(row.createdAt), 'PP')
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/users/${row.id}`}>
              <Eye className="h-3.5 w-3.5" />
              View
            </Link>
          </Button>
          {canSuspend ? (
            row.status === 'ACTIVE' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModTarget({ user: row, action: 'suspend' })}
              >
                <ShieldBan className="h-3.5 w-3.5 text-destructive" />
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModTarget({ user: row, action: 'reactivate' })}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              </Button>
            )
          ) : null}
        </div>
      )
    }
  ];

  return (
    <PermissionGate permission="users.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">User Management</h1>
          <p className="text-sm text-muted-foreground">
            Inspect, moderate, and audit platform customers, workers, and staff accounts.
          </p>
        </div>

        <DataTable
          columns={columns}
          data={usersQuery.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={usersQuery.isLoading}
          error={usersQuery.isError ? usersQuery.error.message : null}
          onRetry={() => void usersQuery.refetch()}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search by name, email, or phone..."
          page={usersQuery.data?.meta?.page ?? 1}
          totalPages={usersQuery.data?.meta?.totalPages ?? 1}
          totalItems={usersQuery.data?.meta?.total}
          onPageChange={setPage}
          onExportCsv={canExport ? handleExport : undefined}
          toolbarExtra={
            <div className="flex items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by account type"
                className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
              >
                <option value="">All Types</option>
                <option value="CUSTOMER">Customers</option>
                <option value="WORKER">Workers</option>
                <option value="ADMIN">Admins</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="RESTRICTED">Restricted</option>
              </select>
            </div>
          }
        />

        <Dialog open={Boolean(modTarget)} onOpenChange={(o) => !o && setModTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {modTarget?.action === 'suspend' ? 'Suspend User Account' : 'Reactivate User Account'}
              </DialogTitle>
              <DialogDescription>
                Record a mandatory administrative reason for {modTarget?.user.fullName}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {actionError ? <p className="text-xs text-destructive">{actionError}</p> : null}
              <div className="space-y-1.5">
                <Label htmlFor="mod-reason">Reason</Label>
                <Input
                  id="mod-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide clear moderation justification (min 5 chars)"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setModTarget(null)}>
                Cancel
              </Button>
              <Button
                variant={modTarget?.action === 'suspend' ? 'destructive' : 'default'}
                disabled={reason.trim().length < 5 || moderateMutation.isPending}
                onClick={() =>
                  modTarget &&
                  moderateMutation.mutate({
                    id: modTarget.user.id,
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
