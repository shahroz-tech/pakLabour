'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';

interface WorkerDetail {
  id: string;
  headline: string | null;
  bio: string | null;
  experienceYears: number;
  averageRating: number;
  totalReviews: number;
  completedJobsCount: number;
  recommendationScore: number;
  verificationStatus: string;
  availability: string;
  user: { fullName: string; email: string; city: string | null; status: string };
  skills: Array<{ skill: { id: string; name: string } }>;
  verifications: Array<{ id: string; documentType: string; status: string; rejectionReason: string | null }>;
  reviews: Array<{ id: string; rating: number; comment: string; sentiment: { label: string | null } | null }>;
}

export default function WorkerDetailPage() {
  const params = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['admin-worker-detail', params.id],
    queryFn: () => apiRequest<WorkerDetail>(`/admin/workers/${params.id}`)
  });

  return (
    <PermissionGate permission="workers.view">
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{query.data.data.user.fullName}</h1>
              <p className="text-sm text-muted-foreground">{query.data.data.headline || query.data.data.user.email}</p>
            </div>
            <div className="flex gap-2">
              <StatusBadge status={query.data.data.verificationStatus} />
              <StatusBadge status={query.data.data.availability} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Experience</p><p className="text-xl font-bold">{query.data.data.experienceYears} yrs</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Avg. Rating</p><p className="text-xl font-bold">{query.data.data.averageRating.toFixed(2)}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Completed Jobs</p><p className="text-xl font-bold">{query.data.data.completedJobsCount}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Rule Score</p><p className="text-xl font-bold">{query.data.data.recommendationScore.toFixed(1)}</p></CardContent></Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Verification History & Documents</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {query.data.data.verifications.map((v) => (
                <div key={v.id} className="flex items-center justify-between rounded border p-2.5">
                  <span>{v.documentType}</span>
                  <StatusBadge status={v.status} />
                </div>
              ))}
              {query.data.data.verifications.length === 0 ? (
                <p className="text-xs text-muted-foreground">No verification submissions yet.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Reviews & Sentiment</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {query.data.data.reviews.map((r) => (
                <div key={r.id} className="rounded border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Rating: {r.rating}/5</span>
                    {r.sentiment?.label ? <StatusBadge status={r.sentiment.label} /> : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{r.comment}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </PermissionGate>
  );
}
