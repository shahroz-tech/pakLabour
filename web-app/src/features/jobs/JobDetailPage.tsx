import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, MapPin, MessageSquare, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { commsService, marketplaceService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function JobDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [chatErr, setChatErr] = useState<string | null>(null);

  const { data: job, isLoading, isError, error } = useQuery({
    queryKey: ['job-detail', id],
    queryFn: () => marketplaceService.getJobDetail(id),
    enabled: Boolean(id)
  });

  const handleOpenChat = async () => {
    if (!job) return;
    setChatErr(null);
    try {
      const conv = await commsService.openConversation(job.id);
      navigate(`/messages?conversationId=${conv.id}`);
    } catch (err) {
      setChatErr(getApiErrorMessage(err));
    }
  };

  if (isLoading) return <LoadingState label="Loading job details..." />;
  if (isError || !job) return <div className="mx-auto max-w-4xl p-6"><FeedbackBanner type="error" message={getApiErrorMessage(error, 'Job not found')} /></div>;

  const isOwner = Boolean(user && job.customer?.user?.id === user.id);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      {chatErr && <FeedbackBanner type="error" message={chatErr} />}

      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{job.title}</h1>
                <StatusBadge status={job.status} />
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Posted by {job.customer?.user.fullName || 'Customer'} · {job.category?.name || 'Construction'}
              </p>
            </div>
            <p className="text-2xl font-extrabold text-navy">{formatPkr(job.budgetPkr)}</p>
          </div>

          <div className="flex flex-wrap gap-4 border-y border-slate-100 py-3 text-sm text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-slate-500" />
              {job.city}{job.area ? `, ${job.area}` : ''}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 text-slate-500" />
              {job.workersNeeded} worker(s) needed
            </span>
            {job.estimatedDurationDays && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-500" />
                Est. {job.estimatedDurationDays} days
              </span>
            )}
          </div>

          <div>
            <h2 className="text-base font-bold text-slate-900">Work Description</h2>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">{job.description}</p>
          </div>

          {job.skills && job.skills.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {job.skills.map((s) => (
                <span key={s.skill.id} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                  {s.skill.name}
                </span>
              ))}
            </div>
          )}

          {job.imageUrls && job.imageUrls.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-bold text-slate-900">Site Photographs</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {job.imageUrls.map((url, idx) => (
                  <a key={url + idx} href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">
                    <img src={url} alt={`Site ${idx + 1}`} className="h-32 w-full object-cover" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            {isOwner ? (
              <>
                <Button asChild variant="accent">
                  <Link to={`/customer/jobs/${job.id}/bids`}>
                    Compare Worker Prices ({job._count?.bids ?? 0})
                  </Link>
                </Button>
                {job.project && (
                  <Button asChild>
                    <Link to={`/orders/${job.project.id}`}>Open Active Order</Link>
                  </Button>
                )}
              </>
            ) : user ? (
              <>
                {job.status === 'OPEN' && (
                  <Button asChild variant="accent">
                    <Link to={`/worker/jobs/${job.id}/propose`}>Send Your Price</Link>
                  </Button>
                )}
                <Button variant="outline" onClick={handleOpenChat}>
                  <MessageSquare className="h-4 w-4" /> Message Customer
                </Button>
              </>
            ) : (
              <Button asChild variant="accent">
                <Link to="/login">Sign In to Send Your Price</Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Milestone Payment Protection</CardTitle></CardHeader>
        <CardContent className="text-sm text-slate-700">
          When sending a price on Pak-Labour, workers split the total PKR amount into clear milestones so each stage is
          funded before work starts and reviewed upon completion.
        </CardContent>
      </Card>
    </div>
  );
}
