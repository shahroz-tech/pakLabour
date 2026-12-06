'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ShieldAlert } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/api/client';
import type { AuditLogRecord } from '@/types/api';

interface SecurityAlertsPayload {
  windowHours: number;
  failedLoginsCount: number;
  recentSecurityEvents: AuditLogRecord[];
}

export default function AuditLogsPage() {
  const [page, setPage] = React.useState(1);
  const [actionFilter, setActionFilter] = React.useState('');

  const logsQuery = useQuery({
    queryKey: ['admin-audit-logs', page, actionFilter],
    queryFn: () =>
      apiRequest<AuditLogRecord[]>(
        `/admin/audit-logs?page=${page}&limit=25${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ''}`
      )
  });

  const alertsQuery = useQuery({
    queryKey: ['admin-security-alerts'],
    queryFn: () => apiRequest<SecurityAlertsPayload>('/admin/audit-logs/security-alerts')
  });

  const columns: DataColumn<AuditLogRecord>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (row) => <span className="text-xs">{format(new Date(row.createdAt), 'PPpp')}</span>
    },
    {
      key: 'action',
      header: 'Action',
      sortable: true,
      render: (row) => <span className="font-mono text-xs font-semibold">{row.action}</span>
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (row) => (
        <div className="text-xs">
          <div className="font-medium">{row.actor?.fullName || 'System / Unauthenticated'}</div>
          <div className="text-muted-foreground">{row.actorRole || '—'}</div>
        </div>
      )
    },
    {
      key: 'resourceType',
      header: 'Resource',
      render: (row) => (
        <span className="text-xs">
          {row.resourceType}
          {row.resourceId ? ` (${row.resourceId})` : ''}
        </span>
      )
    },
    {
      key: 'ipAddress',
      header: 'IP Address',
      render: (row) => <span className="font-mono text-xs">{row.ipAddress || '—'}</span>
    }
  ];

  return (
    <PermissionGate permission="audit_logs.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Logs & Security Monitoring</h1>
          <p className="text-sm text-muted-foreground">
            Append-only administrative audit records with automatic secret redaction.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              24-Hour Security Monitoring Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-muted-foreground">Failed Login Attempts (24h): </span>
              <span className="font-semibold">
                {alertsQuery.isLoading ? '...' : alertsQuery.data?.data.failedLoginsCount ?? 0}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Recent Security Events: </span>
              <span className="font-semibold">
                {alertsQuery.isLoading ? '...' : alertsQuery.data?.data.recentSecurityEvents.length ?? 0}
              </span>
            </div>
          </CardContent>
        </Card>

        <DataTable
          columns={columns}
          data={logsQuery.data?.data ?? []}
          rowKey={(row) => row.id}
          isLoading={logsQuery.isLoading}
          error={logsQuery.isError ? logsQuery.error.message : null}
          onRetry={() => void logsQuery.refetch()}
          searchValue={actionFilter}
          onSearchChange={(val) => {
            setActionFilter(val);
            setPage(1);
          }}
          searchPlaceholder="Filter by action (e.g. AUTH_LOGIN, ROLE_)..."
          page={logsQuery.data?.meta?.page ?? 1}
          totalPages={logsQuery.data?.meta?.totalPages ?? 1}
          totalItems={logsQuery.data?.meta?.total}
          onPageChange={setPage}
        />
      </div>
    </PermissionGate>
  );
}
