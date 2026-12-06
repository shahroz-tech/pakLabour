import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { marketplaceService, ordersService } from '@/services/apiServices';

export function CustomerProjectsPage() {
  const qc = useQueryClient();
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const jobsQuery = useQuery({ queryKey: ['my-jobs'], queryFn: marketplaceService.getMyJobs });
  const ordersQuery = useQuery({ queryKey: ['my-orders'], queryFn: ordersService.getOrders });

  const handlePublishDraft = async (jobId: string) => {
    setActionMsg(null);
    try {
      await marketplaceService.updateJob(jobId, { isDraft: false });
      await qc.invalidateQueries({ queryKey: ['my-jobs'] });
      setActionMsg({ type: 'success', text: 'Draft job published to local workers.' });
    } catch (err) {
      setActionMsg({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setActionMsg(null);
    try {
      await marketplaceService.deleteJob(jobId);
      await qc.invalidateQueries({ queryKey: ['my-jobs'] });
      setActionMsg({ type: 'success', text: 'Job cancelled.' });
    } catch (err) {
      setActionMsg({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  if (jobsQuery.isLoading || ordersQuery.isLoading) return <LoadingState label="Loading your jobs & projects..." />;

  const jobs = jobsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Jobs &amp; Projects</h1>
          <p className="text-sm text-slate-600">Manage drafts, compare worker proposals, and track milestone orders.</p>
        </div>
        <Button asChild variant="accent">
          <Link to="/customer/post-job">Post a Job</Link>
        </Button>
      </div>

      {actionMsg && <FeedbackBanner type={actionMsg.type} message={actionMsg.text} />}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Active &amp; Past Orders ({orders.length})</h2>
        {orders.length === 0 ? (
          <EmptyState title="No orders yet" description="Accept a worker's bid to start an order with milestones." />
        ) : (
          orders.map((ord) => (
            <Card key={ord.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{ord.job?.title || ord.orderRef}</span>
                    <StatusBadge status={ord.orderStatus} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Ref: {ord.orderRef || ord.id} · Worker: {ord.worker?.user.fullName} · Agreed: {formatPkr(ord.agreedAmountPkr)}
                  </p>
                </div>
                <Button asChild>
                  <Link to={`/orders/${ord.id}`}>Manage Milestones</Link>
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Job Postings ({jobs.length})</h2>
        {jobs.map((job) => (
          <Card key={job.id}>
            <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{job.title}</span>
                  <StatusBadge status={job.isDraft ? 'DRAFT' : job.status} />
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {job.city} · {formatPkr(job.budgetPkr)} · {job._count?.bids ?? 0} price(s) received
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {job.isDraft ? (
                  <Button size="sm" variant="accent" onClick={() => handlePublishDraft(job.id)}>
                    Publish Draft
                  </Button>
                ) : (
                  <Button asChild size="sm">
                    <Link to={`/customer/jobs/${job.id}/bids`}>Compare Bids</Link>
                  </Button>
                )}
                {job.status === 'OPEN' && (
                  <Button size="sm" variant="outline" onClick={() => handleCancelJob(job.id)}>
                    Cancel Job
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
