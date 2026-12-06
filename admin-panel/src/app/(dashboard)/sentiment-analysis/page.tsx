'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/charts/stat-card';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';
import { Activity, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

interface NlpSentimentResponse {
  serviceHealth: { status: string; modelVersion?: string };
  policyNote: string;
  summary: {
    totalAnalyzed: number;
    positive: number;
    negative: number;
    neutral: number;
    pending: number;
    failed: number;
    avgProcessingTimeMs: number;
  };
  recent: Array<{
    id: string;
    reviewId: string;
    label: string | null;
    confidence: number | null;
    modelVersion: string | null;
    status: string;
    review: { id: string; rating: number; comment: string; worker: { user: { fullName: string } } };
  }>;
}

export default function SentimentAnalysisPage() {
  const user = useAuthStore((s) => s.user);
  const canReprocess = hasPermission(user, 'nlp.reprocess');
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['nlp-sentiment'],
    queryFn: () => apiRequest<NlpSentimentResponse>('/admin/nlp/sentiment')
  });

  const reprocess = useMutation({
    mutationFn: (reviewId: string) => apiRequest(`/admin/nlp/reprocess/${reviewId}`, { method: 'POST' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['nlp-sentiment'] })
  });

  const d = query.data?.data;

  const columns: DataColumn<NlpSentimentResponse['recent'][number]>[] = [
    { key: 'worker', header: 'Worker', render: (r) => r.review.worker.user.fullName },
    { key: 'comment', header: 'Review', render: (r) => <span className="line-clamp-2 max-w-xs text-xs">{r.review.comment}</span> },
    { key: 'label', header: 'Sentiment', render: (r) => <StatusBadge status={r.label || 'PENDING'} /> },
    { key: 'confidence', header: 'Confidence', render: (r) => (r.confidence ? `${(r.confidence * 100).toFixed(1)}%` : '—') },
    { key: 'model', header: 'Model Version', render: (r) => <span className="font-mono text-xs">{r.modelVersion || '—'}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'Reprocess',
      render: (r) =>
        canReprocess ? (
          <Button
            variant="outline"
            size="sm"
            disabled={reprocess.isPending}
            onClick={() => reprocess.mutate(r.reviewId)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="nlp.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">NLP & Sentiment Analytics</h1>
            <p className="text-sm text-muted-foreground">
              FastAPI Service: <StatusBadge status={d?.serviceHealth.status || 'unavailable'} />{' '}
              {d?.serviceHealth.modelVersion ? `(${d.serviceHealth.modelVersion})` : ''}
            </p>
          </div>
        </div>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : d ? (
          <>
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Human-in-the-Loop Governance</CardTitle>
                <CardDescription>{d.policyNote}</CardDescription>
              </CardHeader>
            </Card>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard title="Analyzed Reviews" value={d.summary.totalAnalyzed} icon={Activity} />
              <StatCard title="Positive / Negative" value={`${d.summary.positive} / ${d.summary.negative}`} icon={CheckCircle2} />
              <StatCard title="Pending / Failed" value={`${d.summary.pending} / ${d.summary.failed}`} icon={AlertTriangle} />
              <StatCard title="Avg. Processing Time" value={`${d.summary.avgProcessingTimeMs} ms`} icon={Clock} />
            </div>

            <DataTable columns={columns} data={d.recent} rowKey={(r) => r.id} />
          </>
        ) : null}
      </div>
    </PermissionGate>
  );
}
