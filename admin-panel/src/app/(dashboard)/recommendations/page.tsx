'use client';

import { useQuery } from '@tanstack/react-query';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';

interface RecommendationsResponse {
  methodology: string;
  factors: Array<{ factor: string; weightPct: number }>;
  topWorkers: Array<{
    id: string;
    recommendationScore: number;
    averageRating: number;
    completedJobsCount: number;
    experienceYears: number;
    availability: string;
    user: { id: string; fullName: string; city: string | null };
  }>;
}

export default function RecommendationsPage() {
  const query = useQuery({
    queryKey: ['recommendations-analytics'],
    queryFn: () => apiRequest<RecommendationsResponse>('/admin/recommendations/analytics')
  });

  const columns: DataColumn<RecommendationsResponse['topWorkers'][number]>[] = [
    { key: 'name', header: 'Worker', render: (r) => <span className="font-medium">{r.user.fullName}</span> },
    { key: 'city', header: 'City', render: (r) => r.user.city || '—' },
    { key: 'score', header: 'Rule Score', render: (r) => r.recommendationScore.toFixed(1) },
    { key: 'rating', header: 'Avg Rating', render: (r) => r.averageRating.toFixed(2) },
    { key: 'completed', header: 'Completed Jobs', render: (r) => r.completedJobsCount },
    { key: 'availability', header: 'Availability', render: (r) => <StatusBadge status={r.availability} /> }
  ];

  return (
    <PermissionGate permission="recommendations.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Worker Recommendation Analytics</h1>
          <p className="text-sm text-muted-foreground">
            {query.data?.data.methodology || 'Transparent rule-based worker ranking weights.'}
          </p>
        </div>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : query.data ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Scoring Factor Weights (Rule-Based)</CardTitle>
                <CardDescription>Explainable weighting used to rank eligible workers for customer jobs.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {query.data.data.factors.map((f) => (
                  <div key={f.factor} className="rounded border p-3">
                    <div className="text-xs text-muted-foreground">{f.factor}</div>
                    <div className="mt-1 text-xl font-bold text-primary">{f.weightPct}%</div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <DataTable
              columns={columns}
              data={query.data.data.topWorkers}
              rowKey={(r) => r.id}
            />
          </>
        ) : null}
      </div>
    </PermissionGate>
  );
}
