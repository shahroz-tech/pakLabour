'use client';

import { useQuery } from '@tanstack/react-query';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { apiRequest } from '@/lib/api/client';

interface ContractRecord {
  id: string;
  agreedAmountPkr: string;
  contractTerms: string | null;
  status: string;
  job: { title: string };
  customer: { user: { fullName: string } };
  worker: { user: { fullName: string } };
}

export default function ContractsPage() {
  const query = useQuery({
    queryKey: ['admin-contracts'],
    queryFn: () => apiRequest<ContractRecord[]>('/admin/contracts?page=1&limit=20')
  });

  const columns: DataColumn<ContractRecord>[] = [
    { key: 'id', header: 'Contract ID', render: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: 'job', header: 'Job', render: (r) => r.job.title },
    { key: 'parties', header: 'Customer / Worker', render: (r) => `${r.customer.user.fullName} ↔ ${r.worker.user.fullName}` },
    { key: 'amount', header: 'Agreed (PKR)', render: (r) => Number(r.agreedAmountPkr).toLocaleString() },
    { key: 'terms', header: 'Terms', render: (r) => r.contractTerms || 'Standard marketplace terms' },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> }
  ];

  return (
    <PermissionGate permission="contracts.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contracts</h1>
          <p className="text-sm text-muted-foreground">Read-only audited view of customer-worker contract agreements.</p>
        </div>
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
        />
      </div>
    </PermissionGate>
  );
}
