'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { KeyRound, Plus, UserX } from 'lucide-react';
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
import type { RoleRecord, StaffMemberRecord } from '@/types/api';

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Valid email is required'),
  department: z.string().trim().optional(),
  roleId: z.string().min(1, 'Select a role'),
  password: z
    .string()
    .min(10, 'Minimum 10 characters')
    .regex(/[A-Z]/, 'Include uppercase letter')
    .regex(/[a-z]/, 'Include lowercase letter')
    .regex(/[0-9]/, 'Include number')
    .regex(/[^A-Za-z0-9]/, 'Include special character')
});

export default function StaffManagementPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'staff.manage');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [revokeTarget, setRevokeTarget] = React.useState<StaffMemberRecord | null>(null);
  const [toggleTarget, setToggleTarget] = React.useState<StaffMemberRecord | null>(null);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  const staffQuery = useQuery({
    queryKey: ['admin-staff', page, search],
    queryFn: () =>
      apiRequest<StaffMemberRecord[]>(
        `/admin/staff?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const rolesQuery = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiRequest<RoleRecord[]>('/admin/roles'),
    enabled: canManage
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<z.infer<typeof createStaffSchema>>({
    resolver: zodResolver(createStaffSchema),
    defaultValues: { fullName: '', email: '', department: '', roleId: '', password: '' }
  });

  const createMutation = useMutation({
    mutationFn: (payload: z.infer<typeof createStaffSchema>) =>
      apiRequest('/admin/staff', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setErrorBanner(null);
      reset();
      void queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
    },
    onError: (err: Error) => setErrorBanner(err.message)
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/admin/staff/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive })
      }),
    onSuccess: () => {
      setToggleTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
    },
    onError: (err: Error) => {
      setToggleTarget(null);
      setErrorBanner(err.message);
    }
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/staff/${id}/revoke-sessions`, { method: 'POST' }),
    onSuccess: () => setRevokeTarget(null),
    onError: (err: Error) => {
      setRevokeTarget(null);
      setErrorBanner(err.message);
    }
  });

  const columns: DataColumn<StaffMemberRecord>[] = [
    {
      key: 'fullName',
      header: 'Staff Member',
      sortable: true,
      render: (row) => (
        <div>
          <div className="font-medium text-foreground">{row.fullName}</div>
          <div className="text-xs text-muted-foreground">{row.email}</div>
        </div>
      )
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <span className="text-sm">{row.role?.name ?? 'Unassigned'}</span>
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => <span className="text-sm text-muted-foreground">{row.department || '—'}</span>
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.isActive ? 'ACTIVE' : 'SUSPENDED'} />
    },
    {
      key: 'lastLoginAt',
      header: 'Last Login',
      render: (row) =>
        row.lastLoginAt ? format(new Date(row.lastLoginAt), 'PPp') : <span className="text-muted-foreground">Never</span>
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) =>
        canManage ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRevokeTarget(row)}
              title="Revoke all sessions"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={row.id === user?.id}
              onClick={() => setToggleTarget(row)}
            >
              <UserX className="h-3.5 w-3.5" />
              {row.isActive ? 'Deactivate' : 'Activate'}
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Read-only</span>
        )
    }
  ];

  return (
    <PermissionGate permission="staff.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Staff & Team Management</h1>
            <p className="text-sm text-muted-foreground">
              Manage administrative staff accounts, least-privilege roles, and active sessions.
            </p>
          </div>
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Staff Member
            </Button>
          ) : null}
        </div>

        {errorBanner ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {errorBanner}
          </div>
        ) : null}

        <DataTable
          columns={columns}
          data={staffQuery.data?.data ?? []}
          rowKey={(row) => row.id}
          isLoading={staffQuery.isLoading}
          error={staffQuery.isError ? staffQuery.error.message : null}
          onRetry={() => void staffQuery.refetch()}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search staff by name or email..."
          page={staffQuery.data?.meta?.page ?? 1}
          totalPages={staffQuery.data?.meta?.totalPages ?? 1}
          totalItems={staffQuery.data?.meta?.total}
          onPageChange={setPage}
        />

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Staff Account</DialogTitle>
              <DialogDescription>
                Assign an administrative role. Staff members cannot grant privileges exceeding their own.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="staff-name">Full Name</Label>
                <Input id="staff-name" {...register('fullName')} />
                {errors.fullName ? <p className="text-xs text-destructive">{errors.fullName.message}</p> : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-email">Email</Label>
                <Input id="staff-email" type="email" {...register('email')} />
                {errors.email ? <p className="text-xs text-destructive">{errors.email.message}</p> : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-dept">Department</Label>
                <Input id="staff-dept" placeholder="Operations, Finance, Support..." {...register('department')} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-role">Role</Label>
                <select
                  id="staff-role"
                  className="flex h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm"
                  {...register('roleId')}
                >
                  <option value="">Select a role...</option>
                  {(rolesQuery.data?.data ?? []).map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
                {errors.roleId ? <p className="text-xs text-destructive">{errors.roleId.message}</p> : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-password">Temporary Password</Label>
                <Input id="staff-password" type="password" {...register('password')} />
                {errors.password ? <p className="text-xs text-destructive">{errors.password.message}</p> : null}
              </div>
              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting || createMutation.isPending}>
                  Create Staff
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={Boolean(toggleTarget)}
          onOpenChange={(open) => !open && setToggleTarget(null)}
          title={toggleTarget?.isActive ? 'Deactivate Staff Account' : 'Activate Staff Account'}
          description={`Are you sure you want to ${toggleTarget?.isActive ? 'deactivate' : 'activate'} ${toggleTarget?.fullName}?`}
          confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
          destructive={Boolean(toggleTarget?.isActive)}
          loading={toggleStatusMutation.isPending}
          onConfirm={() =>
            toggleTarget &&
            toggleStatusMutation.mutate({ id: toggleTarget.id, isActive: !toggleTarget.isActive })
          }
        />

        <ConfirmDialog
          open={Boolean(revokeTarget)}
          onOpenChange={(open) => !open && setRevokeTarget(null)}
          title="Revoke All Sessions"
          description={`Immediately terminate all active sessions for ${revokeTarget?.fullName}?`}
          confirmLabel="Revoke Sessions"
          destructive
          loading={revokeMutation.isPending}
          onConfirm={() => revokeTarget && revokeMutation.mutate(revokeTarget.id)}
        />
      </div>
    </PermissionGate>
  );
}
