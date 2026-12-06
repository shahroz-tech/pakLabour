'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Eye } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api/client';

interface CustomerRecord {
  id: string;
  userId: string;
  companyName: string | null;
  totalSpentPkr: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    city: string | null;
    status: string;
    createdAt: string;
  };
  _count: { jobs: number; projects: number; reviews: number };
}

export default function CustomersPage() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');

  const query = useQuery({
    queryKey: ['admin-customers', page, search],
    queryFn: () =>
      apiRequest<CustomerRecord[]>(
        `/admin/customers?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`
      )
  });

  const columns: DataColumn<CustomerRecord>[] = [
    {
      key: 'name',
      header: 'Customer',
      render: (r) => (
        <div>
          <div className="font-medium">{r.user.fullName}</div>
          <div className="text-xs text-muted-foreground">{r.user.email}</div>
        </div>
      )
    },
    { key: 'city', header: 'Location', render: (r) => r.user.city || '—' },
    { key: 'jobs', header: 'Posted Jobs', render: (r) => r._count.jobs },
    { key: 'projects', header: 'Projects', render: (r) => r._count.projects },
    { key: 'reviews', header: 'Reviews', render: (r) => r._count.reviews },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.user.status} /> },
    { key: 'joined', header: 'Registered', render: (r) => format(new Date(r.user.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Inspect',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/users/${r.user.id}`}>
            <Eye className="h-3.5 w-3.5" />
            Profile
          </Link>
        </Button>
      )
    }
  ];

  return (
    <PermissionGate permission="customers.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customer Management</h1>
          <p className="text-sm text-muted-foreground">Monitor homeowner and contractor accounts and job activity.</p>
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
          searchPlaceholder="Search customers..."
          page={query.data?.meta?.page ?? 1}
          totalPages={query.data?.meta?.totalPages ?? 1}
          totalItems={query.data?.meta?.total}
          onPageChange={setPage}
        />
      </div>
    </PermissionGate>
  );
}
