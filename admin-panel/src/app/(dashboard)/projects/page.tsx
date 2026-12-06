'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { apiRequest } from '@/lib/api/client';

interface ProjectRecord {
  id: string;
  agreedAmountPkr: string;
  status: string;
  expectedEndDate: string | null;
  isOverdue: boolean;
  job: { id: string; title: string; city: string };
  customer: { user: { fullName: string } };
  worker: { user: { fullName: string } };
}

export default function ProjectsPage() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-projects', page, search],
    queryFn: () =>
      apiRequest<ProjectRecord[]>(
        `/admin/projects?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const columns: DataColumn<ProjectRecord>[] = [
    { key: 'job', header: 'Project / Job', render: (r) => <span className="font-medium">{r.job.title}</span> },
    { key: 'customer', header: 'Customer', render: (r) => r.customer.user.fullName },
    { key: 'worker', header: 'Worker', render: (r) => r.worker.user.fullName },
    { key: 'amount', header: 'Agreed (PKR)', render: (r) => Number(r.agreedAmountPkr).toLocaleString() },
    {
      key: 'due',
      header: 'Expected Completion',
      render: (r) => (
        <span className={r.isOverdue ? 'font-semibold text-destructive' : ''}>
          {r.expectedEndDate ? format(new Date(r.expectedEndDate), 'PP') : '—'}
          {r.isOverdue ? ' (Overdue)' : ''}
        </span>
      )
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> }
  ];

  return (
    <PermissionGate permission="projects.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Project Monitoring</h1>
          <p className="text-sm text-muted-foreground">Track active construction contracts, progress updates, and overdue flags.</p>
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
          searchPlaceholder="Search projects..."
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          totalItems={query.data?.meta?.total}
          onPageChange={setPage}
        />
      </div>
    </PermissionGate>
  );
}
