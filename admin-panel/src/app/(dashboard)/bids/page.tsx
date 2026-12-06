'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { apiRequest } from '@/lib/api/client';

interface BidRecord {
  id: string;
  proposedAmountPkr: string;
  estimatedDurationDays: number;
  status: string;
  createdAt: string;
  job: { id: string; title: string; customer: { user: { fullName: string } } };
  worker: { id: string; averageRating: number; user: { fullName: string } };
}

export default function BidsPage() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-bids', page, search],
    queryFn: () =>
      apiRequest<BidRecord[]>(
        `/admin/bids?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const columns: DataColumn<BidRecord>[] = [
    { key: 'job', header: 'Job', render: (r) => <span className="font-medium">{r.job.title}</span> },
    { key: 'customer', header: 'Customer', render: (r) => r.job.customer.user.fullName },
    { key: 'worker', header: 'Worker', render: (r) => r.worker.user.fullName },
    { key: 'amount', header: 'Proposed (PKR)', render: (r) => Number(r.proposedAmountPkr).toLocaleString() },
    { key: 'duration', header: 'Duration', render: (r) => `${r.estimatedDurationDays} days` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'createdAt', header: 'Submitted', render: (r) => format(new Date(r.createdAt), 'PP') }
  ];

  return (
    <PermissionGate permission="bids.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bidding Monitoring</h1>
          <p className="text-sm text-muted-foreground">
            Monitor worker bids across open construction jobs without interfering in normal customer-worker decisions.
          </p>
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
          searchPlaceholder="Search by job or worker..."
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          totalItems={query.data?.meta?.total}
          onPageChange={setPage}
        />
      </div>
    </PermissionGate>
  );
}
