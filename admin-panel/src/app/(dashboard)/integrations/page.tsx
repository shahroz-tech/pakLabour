'use client';

import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api/client';

interface IntegrationItem {
  id: string;
  name: string;
  status: string;
  endpoint?: string;
  provider?: string | null;
}

export default function IntegrationsPage() {
  const query = useQuery({
    queryKey: ['admin-integrations'],
    queryFn: () => apiRequest<IntegrationItem[]>('/admin/integrations')
  });

  return (
    <PermissionGate permission="integrations.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Third-Party Integrations</h1>
            <p className="text-sm text-muted-foreground">
              Honest configuration status of external services; API keys and secrets remain masked on the backend.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {(query.data?.data ?? []).map((item) => (
              <Card key={item.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm">{item.name}</CardTitle>
                    <StatusBadge status={item.status} />
                  </div>
                  <CardDescription>
                    {item.provider
                      ? `Provider: ${item.provider}`
                      : item.endpoint
                        ? `Endpoint: ${item.endpoint}`
                        : 'Configure via backend environment variables'}
                  </CardDescription>
                </CardHeader>
                <CardContent />
              </Card>
            ))}
          </div>
        )}
      </div>
    </PermissionGate>
  );
}
