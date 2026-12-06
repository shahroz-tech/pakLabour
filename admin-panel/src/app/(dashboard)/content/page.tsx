'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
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

interface CmsRecord {
  id: string;
  slug: string;
  type: string;
  title: string;
  status: string;
  version: number;
  updatedAt: string;
}

export default function ContentManagementPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'content.manage');
  const queryClient = useQueryClient();

  const [open, setOpen] = React.useState(false);
  const [slug, setSlug] = React.useState('');
  const [type, setType] = React.useState('ANNOUNCEMENT');
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [status, setStatus] = React.useState('DRAFT');

  const query = useQuery({
    queryKey: ['admin-content'],
    queryFn: () => apiRequest<CmsRecord[]>('/admin/content')
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/admin/content', {
        method: 'POST',
        body: JSON.stringify({ slug: slug.trim(), type, title: title.trim(), body: body.trim(), status })
      }),
    onSuccess: () => {
      setOpen(false);
      setSlug('');
      setTitle('');
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['admin-content'] });
    }
  });

  const columns: DataColumn<CmsRecord>[] = [
    { key: 'title', header: 'Title', render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'type', header: 'Type', render: (r) => <StatusBadge status={r.type} /> },
    { key: 'version', header: 'Version', render: (r) => `v${r.version}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'updatedAt', header: 'Last Updated', render: (r) => format(new Date(r.updatedAt), 'PP') }
  ];

  return (
    <PermissionGate permission="content.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">CMS & Platform Content</h1>
            <p className="text-sm text-muted-foreground">Manage announcements, FAQs, Terms of Use, Privacy Policy, and Community Guidelines.</p>
          </div>
          {canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              New Content Entry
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
        />

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Create CMS Entry</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1"><Label>Slug</Label><Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="e.g. worker-safety-guidelines" /></div>
              <div className="space-y-1">
                <Label>Type</Label>
                <select value={type} onChange={(e) => setType(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
                  <option value="ANNOUNCEMENT">Announcement</option>
                  <option value="FAQ">FAQ</option>
                  <option value="HELP_ARTICLE">Help Article</option>
                  <option value="TERMS">Terms & Conditions</option>
                  <option value="PRIVACY_POLICY">Privacy Policy</option>
                  <option value="GUIDELINES">Community Guidelines</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-1"><Label>Body</Label><Input value={body} onChange={(e) => setBody(e.target.value)} /></div>
              <div className="space-y-1">
                <Label>Status</Label>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
                  <option value="DRAFT">Draft</option>
                  <option value="PUBLISHED">Published</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button disabled={slug.trim().length < 2 || title.trim().length < 3 || body.trim().length < 5 || createMutation.isPending} onClick={() => createMutation.mutate()}>
                Save Entry
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
