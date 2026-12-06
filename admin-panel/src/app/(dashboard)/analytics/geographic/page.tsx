'use client';

import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';

interface GeoRegion {
  city: string;
  province: string | null;
  jobCount: number;
  workerCount: number;
}

interface GeoPayload {
  privacyNotice: string;
  regions: GeoRegion[];
}

export default function GeographicAnalyticsPage() {
  const query = useQuery({
    queryKey: ['geo-analytics'],
    queryFn: () => apiRequest<GeoPayload>('/admin/analytics/geographic')
  });

  const columns: DataColumn<GeoRegion>[] = [
    { key: 'city', header: 'City', sortable: true, render: (r) => <span className="font-medium">{r.city}</span> },
    { key: 'province', header: 'Province', render: (r) => r.province || '—' },
    { key: 'jobCount', header: 'Jobs Posted', render: (r) => r.jobCount },
    { key: 'workerCount', header: 'Registered Workers', render: (r) => r.workerCount }
  ];

  return (
    <PermissionGate permission="analytics.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Geographic Analytics</h1>
          <p className="text-sm text-muted-foreground">
            {query.data?.data.privacyNotice || 'Aggregated city/region demand without exposing private coordinates.'}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Supply vs. Demand by City</CardTitle>
            <CardDescription>Job demand alongside available worker supply per Pakistani city.</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {query.isLoading ? (
              <LoadingState />
            ) : query.isError ? (
              <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
            ) : (query.data?.data.regions.length ?? 0) === 0 ? (
              <p className="pt-20 text-center text-sm text-muted-foreground">No geographic data recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={query.data?.data.regions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="jobCount" fill="#047857" name="Jobs" />
                  <Bar dataKey="workerCount" fill="#2563eb" name="Workers" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <DataTable
          columns={columns}
          data={query.data?.data.regions ?? []}
          rowKey={(r) => r.city}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
        />
      </div>
    </PermissionGate>
  );
}
