'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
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

interface SkillRecord {
  id: string;
  name: string;
  isActive: boolean;
  category: { id: string; name: string } | null;
  _count: { workers: number; jobs: number };
}

export default function SkillsPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'skills.manage');
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-skills'],
    queryFn: () => apiRequest<SkillRecord[]>('/admin/skills')
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/admin/skills', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() })
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['admin-skills'] });
    }
  });

  const filtered = (query.data?.data ?? []).filter((s) =>
    s.name.toLowerCase().includes(search.toLowerCase())
  );

  const columns: DataColumn<SkillRecord>[] = [
    { key: 'name', header: 'Skill', sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'category', header: 'Category', render: (r) => r.category?.name || 'General' },
    { key: 'workers', header: 'Workers', render: (r) => r._count.workers },
    { key: 'jobs', header: 'Jobs', render: (r) => r._count.jobs },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'DEACTIVATED'} /> }
  ];

  return (
    <PermissionGate permission="skills.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Worker Skills</h1>
            <p className="text-sm text-muted-foreground">Manage marketplace construction skills and category mappings.</p>
          </div>
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Skill
            </Button>
          ) : null}
        </div>
        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search skills..."
        />
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Add Worker Skill</DialogTitle></DialogHeader>
            <div className="space-y-1">
              <Label htmlFor="skill-name">Skill Name</Label>
              <Input id="skill-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tile Grouting" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button disabled={name.trim().length < 2 || createMutation.isPending} onClick={() => createMutation.mutate()}>
                Create Skill
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
