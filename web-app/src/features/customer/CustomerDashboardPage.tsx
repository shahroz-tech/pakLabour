import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, CheckCircle2, ClipboardList, PlusCircle, Search, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { marketplaceService, ordersService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function CustomerDashboardPage() {
  const user = useAuthStore((s) => s.user);

  const jobsQuery = useQuery({ queryKey: ['my-jobs'], queryFn: marketplaceService.getMyJobs });
  const ordersQuery = useQuery({ queryKey: ['my-orders'], queryFn: ordersService.getOrders });
  const workersQuery = useQuery({
    queryKey: ['rec-workers', user?.city],
    queryFn: () => marketplaceService.getRecommendedWorkers(user?.city || undefined)
  });

  if (jobsQuery.isLoading || ordersQuery.isLoading) {
    return <LoadingState label="Loading your customer dashboard..." />;
  }

  const jobs = jobsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const activeOrders = orders.filter((o) => !['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(o.orderStatus));
  const completedOrders = orders.filter((o) => o.orderStatus === 'COMPLETED');
  const totalBidsReceived = jobs.reduce((acc, j) => acc + (j._count?.bids ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl bg-navy p-6 text-white sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold">Welcome, {user?.fullName}</h1>
          <p className="mt-1 text-sm text-slate-200">
            Post a construction job, compare worker prices, and manage milestone approvals safely.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="accent">
            <Link to="/customer/post-job">
              <PlusCircle className="h-4 w-4" /> Post a Job
            </Link>
          </Button>
          <Button asChild variant="outline" className="border-slate-500 bg-white/10 text-white hover:bg-white/20">
            <Link to="/workers">
              <Search className="h-4 w-4" /> Find Workers
            </Link>
          </Button>
        </div>
      </div>

      {(jobsQuery.isError || ordersQuery.isError) && (
        <FeedbackBanner type="error" message={getApiErrorMessage(jobsQuery.error || ordersQuery.error)} />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Posted Jobs</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{jobs.length}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Bids Received</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{totalBidsReceived}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Active Orders</p>
          <p className="mt-1 text-2xl font-extrabold text-navy">{activeOrders.length}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs font-bold uppercase text-slate-500">Completed Projects</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{completedOrders.length}</p>
        </CardContent></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-navy" /> Active Orders &amp; Milestones
            </CardTitle>
            <Link to="/customer/projects" className="text-xs font-bold text-navy hover:underline">Manage All</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {orders.length === 0 ? (
              <EmptyState title="No active orders yet" description="Accept a worker's bid on a job to start tracking milestones." />
            ) : (
              orders.slice(0, 5).map((ord) => (
                <div key={ord.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5">
                  <div>
                    <p className="font-bold text-slate-900">{ord.job?.title || ord.orderRef}</p>
                    <p className="text-xs text-slate-600">
                      Worker: {ord.worker?.user.fullName} · {formatPkr(ord.agreedAmountPkr)}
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

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-amber-600" /> Your Recent Jobs &amp; Bids
            </CardTitle>
            <Link to="/customer/post-job" className="text-xs font-bold text-navy hover:underline">+ New Job</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {jobs.length === 0 ? (
              <EmptyState
                title="No jobs posted yet"
                description="Post your first construction job to compare prices from workers nearby."
                action={<Button asChild size="sm" variant="accent"><Link to="/customer/post-job">Post a Job</Link></Button>}
              />
            ) : (
              jobs.slice(0, 5).map((job) => (
                <div key={job.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5">
                  <div>
                    <p className="font-bold text-slate-900">{job.title}</p>
                    <p className="text-xs text-slate-600">
                      {job.city} · {formatPkr(job.budgetPkr)} · {job._count?.bids ?? 0} bid(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={job.isDraft ? 'DRAFT' : job.status} />
                    <Button asChild size="sm">
                      <Link to={`/customer/jobs/${job.id}/bids`}>View Bids</Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Recommended Workers Near {user?.city || 'You'}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workersQuery.data?.workers.slice(0, 3).map((w) => (
            <div key={w.id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900">{w.user.fullName}</p>
                <StatusBadge status={w.verificationStatus} />
              </div>
              <p className="mt-1 text-xs text-slate-600">{w.headline || 'Construction Worker'}</p>
              <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 text-amber-500" /> {Number(w.averageRating).toFixed(1)}
                </span>
                <Link to={`/workers/${w.id}`} className="text-navy hover:underline">View Profile →</Link>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
