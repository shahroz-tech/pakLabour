'use client';

import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';

interface HealthPayload {
  api: { status: string };
  database: { status: string };
  redis: { status: string; latencyMs?: number };
  nlpService: { status: string };
  integrations: Record<string, string>;
  checkedAt: string;
}

export default function SystemHealthPage() {
  const healthQuery = useQuery({
    queryKey: ['system-health-detail'],
    queryFn: () => apiRequest<HealthPayload>('/admin/health')
  });

  return (
    <PermissionGate permission="system_health.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">System Health & Integrations</h1>
            <p className="text-sm text-muted-foreground">
              Live infrastructure connectivity and honest third-party provider configuration status.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void healthQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {healthQuery.isLoading ? (
          <LoadingState label="Probing platform dependencies..." />
        ) : healthQuery.isError ? (
          <ErrorState message={healthQuery.error.message} onRetry={() => void healthQuery.refetch()} />
        ) : healthQuery.data ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Core Infrastructure</CardTitle>
                <CardDescription>Last checked: {new Date(healthQuery.data.data.checkedAt).toLocaleString()}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-sm font-medium">Express Backend API</span>
                  <StatusBadge status={healthQuery.data.data.api.status} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-sm font-medium">PostgreSQL + PostGIS</span>
                  <StatusBadge status={healthQuery.data.data.database.status} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <span className="text-sm font-medium">Redis (Cache & BullMQ)</span>
                    {typeof healthQuery.data.data.redis.latencyMs === 'number' ? (
                      <p className="text-xs text-muted-foreground">
                        Latency: {healthQuery.data.data.redis.latencyMs}ms
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge status={healthQuery.data.data.redis.status} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-sm font-medium">Sentiment Analysis (in-process)</span>
                  <StatusBadge status={healthQuery.data.data.nlpService.status} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">External Integrations</CardTitle>
                <CardDescription>Secrets remain redacted on the backend.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {Object.entries(healthQuery.data.data.integrations).map(([key, status]) => (
                  <div key={key} className="flex items-center justify-between rounded-md border p-3">
                    <span className="text-sm font-medium capitalize">
                      {key.replace(/([A-Z])/g, ' $1').trim()}
                    </span>
                    <StatusBadge status={status} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </PermissionGate>
  );
}
