'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/dialogs/confirm-dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  _count: { jobs: number; skills: number };
}

export default function CategoriesPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'categories.manage');
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [deleteTarget, setDeleteTarget] = React.useState<CategoryRecord | null>(null);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiRequest<CategoryRecord[]>('/admin/categories')
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined })
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setName('');
      setDescription('');
      setErrorBanner(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    },
    onError: (err: Error) => setErrorBanner(err.message)
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/admin/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive })
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-categories'] })
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null);
      setErrorBanner(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setErrorBanner(err.message);
    }
  });

  const filtered = (query.data?.data ?? []).filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  const columns: DataColumn<CategoryRecord>[] = [
    { key: 'name', header: 'Category', sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'description', header: 'Description', render: (r) => r.description || '—' },
    { key: 'jobs', header: 'Jobs', render: (r) => r._count.jobs },
    { key: 'skills', header: 'Skills', render: (r) => r._count.skills },
    { key: 'isActive', header: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'DEACTIVATED'} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canManage ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleMutation.mutate({ id: r.id, isActive: !r.isActive })}
            >
              {r.isActive ? 'Deactivate' : 'Activate'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(r)}>
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="categories.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Job Categories</h1>
            <p className="text-sm text-muted-foreground">Dynamically configure construction trade categories.</p>
          </div>
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Category
            </Button>
          ) : null}
        </div>

        {errorBanner ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorBanner}</div>
        ) : null}

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter categories..."
        />

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Job Category</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cat-name">Category Name</Label>
                <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Electrician" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-desc">Description</Label>
                <Input id="cat-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button disabled={name.trim().length < 2 || createMutation.isPending} onClick={() => createMutation.mutate()}>
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onOpenChange={(o) => !o && setDeleteTarget(null)}
          title="Delete Category"
          description={`Attempt to delete "${deleteTarget?.name}"? Referenced categories cannot be deleted and must be deactivated instead.`}
          confirmLabel="Delete"
          destructive
          loading={deleteMutation.isPending}
          onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        />
      </div>
    </PermissionGate>
  );
}
