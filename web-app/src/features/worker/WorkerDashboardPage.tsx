import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeAlert, Briefcase, Search, Sparkles, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, LoadingState } from '@/components/shared/FeedbackBanner';
import { apiClient } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { marketplaceService, ordersService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function WorkerDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const historyQ = useQuery({
    queryKey: ['worker-direct-payment-history'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: { summary: { totalConfirmedPkr: number; awaitingConfirmationPkr: number; disputedPkr: number } };
      }>('/worker/payment-history');
      return res.data.data;
    }
  });
  const recJobsQ = useQuery({ queryKey: ['rec-jobs'], queryFn: marketplaceService.getRecommendedJobs });
  const ordersQ = useQuery({ queryKey: ['my-orders'], queryFn: ordersService.getOrders });
  const bidsQ = useQuery({ queryKey: ['my-bids'], queryFn: ordersService.getMyBids });

  if (historyQ.isLoading || recJobsQ.isLoading || ordersQ.isLoading) {
    return <LoadingState label="Loading your worker dashboard..." />;
  }

  const summary = historyQ.data?.summary ?? { totalConfirmedPkr: 0, awaitingConfirmationPkr: 0, disputedPkr: 0 };
  const recJobs = recJobsQ.data?.jobs ?? [];
  const orders = ordersQ.data ?? [];
  const pendingBids = (bidsQ.data ?? []).filter((b) => b.status === 'PENDING');

  return (
    <div className="space-y-6">
      {user?.workerVerificationStatus !== 'VERIFIED' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-center gap-2.5">
            <BadgeAlert className="h-5 w-5 text-amber-700" />
            <span>
              <strong>Verification Status: {user?.workerVerificationStatus || 'NOT_SUBMITTED'}.</strong> Upload your CNIC in Profile to build customer trust.
            </span>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to="/profile">Complete Verification</Link>
          </Button>
        </div>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-xl bg-navy p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Direct P2P Confirmed (0% Fee)</p>
          <p className="mt-1 text-3xl font-extrabold">{formatPkr(summary.totalConfirmedPkr)}</p>
          <p className="mt-1 text-xs text-slate-300">
            Awaiting Confirmation: {formatPkr(summary.awaitingConfirmationPkr)} · 100% goes directly to you
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="accent">
            <Link to="/jobs"><Search className="h-4 w-4" /> Find Jobs</Link>
          </Button>
          <Button asChild variant="outline" className="border-slate-500 bg-white/10 text-white hover:bg-white/20">
            <Link to="/worker/earnings"><Wallet className="h-4 w-4" /> Payment History</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Active Orders</p>
          <p className="mt-1 text-2xl font-extrabold text-navy">{orders.length}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Pending Sent Prices</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{pendingBids.length}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Awaiting Payment Check</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{formatPkr(summary.awaitingConfirmationPkr)}</p>
        </CardContent></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-600" /> Matched Jobs For Your Skills
            </CardTitle>
            <Link to="/jobs" className="text-xs font-bold text-navy hover:underline">Browse All →</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {recJobs.length === 0 ? (
              <EmptyState title="No open jobs available yet" description="Add your construction skills and city in Profile for better matches." />
            ) : (
              recJobs.slice(0, 5).map((job) => (
                <div key={job.id} className="rounded-lg border border-slate-200 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link to={`/jobs/${job.id}`} className="font-bold text-navy hover:underline">{job.title}</Link>
                      <p className="text-xs text-slate-600">{job.city} · Budget: {formatPkr(job.budgetPkr)}</p>
                    </div>
                    <Button asChild size="sm" variant="accent">
                      <Link to={`/worker/jobs/${job.id}/propose`}>Send Price</Link>
                    </Button>
                  </div>
                  {job.matchReasons && job.matchReasons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {job.matchReasons.map((reason) => (
                        <span key={reason} className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-navy" /> Active Orders
            </CardTitle>
            <Link to="/worker/orders" className="text-xs font-bold text-navy hover:underline">All Orders →</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {orders.length === 0 ? (
              <EmptyState title="No orders yet" description="Send clear prices with milestones on open jobs to get hired." />
            ) : (
              orders.slice(0, 5).map((ord) => (
                <div key={ord.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3.5">
                  <div>
                    <p className="font-bold text-slate-900">{ord.job?.title || ord.orderRef}</p>
                    <p className="text-xs text-slate-600">
                      Customer: {ord.customer?.user.fullName} · {formatPkr(ord.agreedAmountPkr)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ord.orderStatus} />
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/orders/${ord.id}`}>Open</Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
