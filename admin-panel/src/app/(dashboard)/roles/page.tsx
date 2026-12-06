'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, ShieldCheck } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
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
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';
import type { PermissionRecord, RoleRecord } from '@/types/api';

const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
  description: z.string().trim().max(300).optional()
});

export default function RolesAndPermissionsPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'roles.manage');
  const queryClient = useQueryClient();

  const [selectedRoleId, setSelectedRoleId] = React.useState<string | null>(null);
  const [draftPerms, setDraftPerms] = React.useState<Set<string>>(new Set());
  const [confirmSaveOpen, setConfirmSaveOpen] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiRequest<RoleRecord[]>('/admin/roles')
  });

  const permissionsQuery = useQuery({
    queryKey: ['admin-permissions'],
    queryFn: () => apiRequest<PermissionRecord[]>('/admin/permissions'),
    enabled: hasPermission(user, 'permissions.view')
  });

  const roles = React.useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data]);
  const activeRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;

  React.useEffect(() => {
    if (activeRole) {
      setDraftPerms(new Set(activeRole.permissions));
    }
  }, [activeRole]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<z.infer<typeof createRoleSchema>>({
    resolver: zodResolver(createRoleSchema)
  });

  const createRoleMutation = useMutation({
    mutationFn: (payload: { name: string; description?: string }) =>
      apiRequest<RoleRecord>('/admin/roles', {
        method: 'POST',
        body: JSON.stringify({ ...payload, permissionKeys: [] })
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      reset();
      setSelectedRoleId(res.data.id);
      void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err: Error) => setActionError(err.message)
  });

  const savePermissionsMutation = useMutation({
    mutationFn: ({ roleId, keys }: { roleId: string; keys: string[] }) =>
      apiRequest(`/admin/roles/${roleId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionKeys: keys })
      }),
    onSuccess: () => {
      setConfirmSaveOpen(false);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err: Error) => {
      setConfirmSaveOpen(false);
      setActionError(err.message);
    }
  });

  const groupedPermissions = React.useMemo(() => {
    const groups = new Map<string, PermissionRecord[]>();
    for (const perm of permissionsQuery.data?.data ?? []) {
      const list = groups.get(perm.module) ?? [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return Array.from(groups.entries());
  }, [permissionsQuery.data]);

  const togglePerm = (key: string) => {
    setDraftPerms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <PermissionGate permission="roles.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Roles & Permissions</h1>
            <p className="text-sm text-muted-foreground">
              Configure granular RBAC permissions enforced on every backend API endpoint.
            </p>
          </div>
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Custom Role
            </Button>
          ) : null}
        </div>

        {actionError ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {actionError}
          </div>
        ) : null}

        {rolesQuery.isLoading || permissionsQuery.isLoading ? (
          <LoadingState label="Loading RBAC matrix..." />
        ) : rolesQuery.isError ? (
          <ErrorState message={rolesQuery.error.message} onRetry={() => void rolesQuery.refetch()} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle className="text-base">Administrative Roles</CardTitle>
                <CardDescription>Select a role to inspect or update permissions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {roles.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`w-full rounded-md border p-3 text-left transition-colors ${
                      activeRole?.id === role.id
                        ? 'border-primary bg-accent/60'
                        : 'hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{role.name}</span>
                      <Badge variant={role.isSystem ? 'secondary' : 'outline'}>
                        {role.isSystem ? 'System' : 'Custom'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {role.permissions.length} permissions · {role.staffCount ?? 0} staff
                    </p>
                  </button>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    {activeRole?.name}
                  </CardTitle>
                  <CardDescription>{activeRole?.description || 'Custom administrative role'}</CardDescription>
                </div>
                {canManage && activeRole && activeRole.slug !== 'super-admin' ? (
                  <Button size="sm" onClick={() => setConfirmSaveOpen(true)}>
                    Save Permissions
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-5">
                {activeRole?.slug === 'super-admin' ? (
                  <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                    Super Admin retains full platform permissions and cannot be restricted.
                  </p>
                ) : null}

                {groupedPermissions.map(([moduleName, perms]) => (
                  <div key={moduleName} className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {moduleName}
                    </h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {perms.map((perm) => {
                        const checked = draftPerms.has(perm.key);
                        const disabled = !canManage || activeRole?.slug === 'super-admin';
                        return (
                          <label
                            key={perm.key}
                            className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs hover:bg-muted/30"
                          >
                            <Checkbox
                              checked={checked}
                              disabled={disabled}
                              onCheckedChange={() => !disabled && togglePerm(perm.key)}
                            />
                            <div>
                              <div className="font-mono font-medium text-foreground">{perm.key}</div>
                              <div className="text-muted-foreground">{perm.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Custom Role</DialogTitle>
              <DialogDescription>Create a new administrative role, then assign permissions.</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={handleSubmit((vals) => createRoleMutation.mutate(vals))}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="role-name">Role Name</Label>
                <Input id="role-name" placeholder="Regional Verification Lead" {...register('name')} />
                {errors.name ? <p className="text-xs text-destructive">{errors.name.message}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="role-desc">Description</Label>
                <Input id="role-desc" placeholder="Scope of responsibilities" {...register('description')} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting || createRoleMutation.isPending}>
                  Create Role
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={confirmSaveOpen}
          onOpenChange={setConfirmSaveOpen}
          title="Confirm Permission Update"
          description={`Apply ${draftPerms.size} permission(s) to "${activeRole?.name}"? This action is recorded in the audit log and takes effect immediately.`}
          confirmLabel="Save Permissions"
          loading={savePermissionsMutation.isPending}
          onConfirm={() =>
            activeRole &&
            savePermissionsMutation.mutate({
              roleId: activeRole.id,
              keys: Array.from(draftPerms)
            })
          }
        />
      </div>
    </PermissionGate>
  );
}
