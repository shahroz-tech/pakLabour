'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Gavel,
  HardHat,
  RefreshCw,
  ShieldCheck,
  Star,
  UserCheck,
  Users
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/charts/stat-card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { apiRequest } from '@/lib/api/client';

interface OverviewResponse {
  status: 'ok' | 'unavailable';
  metrics: {
    totalUsers: number;
    totalCustomers: number;
    totalWorkers: number;
    verifiedWorkers: number;
    pendingWorkerVerifications: number;
    activeJobs: number;
    completedJobs: number;
    openJobs: number;
    pendingBids: number;
    acceptedBids: number;
    totalTransactions: number;
    successfulPayments: number;
    pendingPayments: number;
    reportedUsers: number;
    openComplaints: number;
    averageWorkerRating: number;
  };
}

interface AnalyticsResponse {
  timeline: Array<{
    date: string;
    customers: number;
    workers: number;
    jobsPosted: number;
    jobsCompleted: number;
    bidsSubmitted: number;
    bidsAccepted: number;
    transactionVolumePkr: number;
  }>;
  popularCategories: Array<{ id: string; name: string; jobCount: number }>;
  sentimentDistribution: Array<{ label: string; count: number }>;
  geographicJobs: Array<{ city: string; count: number }>;
}

interface ActivityResponse {
  recentRegistrations: Array<{ id: string; fullName: string; accountType: string; status: string }>;
  recentJobs: Array<{ id: string; title: string; city: string; status: string }>;
  pendingVerifications: Array<{
    id: string;
    documentType: string;
    status: string;
    worker: { user: { fullName: string } };
  }>;
  pendingReports: Array<{ id: string; category: string; priority: string; status: string }>;
}

const SENTIMENT_COLORS = ['#047857', '#dc2626', '#64748b', '#d97706'];

export default function DashboardOverviewPage() {
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const qs = React.useMemo(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    const str = params.toString();
    return str ? `?${str}` : '';
  }, [fromDate, toDate]);

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview', qs],
    queryFn: () => apiRequest<OverviewResponse>(`/admin/dashboard/overview${qs}`)
  });

  const analyticsQuery = useQuery({
    queryKey: ['dashboard-analytics', qs],
    queryFn: () => apiRequest<AnalyticsResponse>(`/admin/dashboard/analytics${qs}`)
  });

  const activityQuery = useQuery({
    queryKey: ['dashboard-activity'],
    queryFn: () => apiRequest<ActivityResponse>('/admin/dashboard/activity')
  });

  const metrics = overviewQuery.data?.data.metrics;
  const unavailable = overviewQuery.isError;

  const exportOverviewJson = () => {
    if (!overviewQuery.data) return;
    const blob = new Blob([JSON.stringify(overviewQuery.data.data, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pak-labour-overview-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PermissionGate permission="dashboard.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Executive Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Real-time Pak-Labour marketplace metrics, trends, and operational queues.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 w-36 text-xs"
              aria-label="Filter start date"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 w-36 text-xs"
              aria-label="Filter end date"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void overviewQuery.refetch();
                void analyticsQuery.refetch();
                void activityQuery.refetch();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportOverviewJson} disabled={!overviewQuery.data}>
              <Download className="h-3.5 w-3.5" />
              Export Summary
            </Button>
          </div>
        </div>

        {overviewQuery.isError ? (
          <ErrorState
            title="Metrics Unavailable"
            message={overviewQuery.error.message}
            onRetry={() => void overviewQuery.refetch()}
          />
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="Total Users" value={metrics?.totalUsers ?? 0} unavailable={unavailable} href="/users" icon={Users} />
          <StatCard title="Total Customers" value={metrics?.totalCustomers ?? 0} unavailable={unavailable} href="/customers" icon={UserCheck} />
          <StatCard title="Construction Workers" value={metrics?.totalWorkers ?? 0} unavailable={unavailable} href="/workers" icon={HardHat} />
          <StatCard title="Verified Workers" value={metrics?.verifiedWorkers ?? 0} unavailable={unavailable} href="/workers" icon={ShieldCheck} />
          <StatCard title="Pending Verifications" value={metrics?.pendingWorkerVerifications ?? 0} unavailable={unavailable} href="/workers" icon={Clock} />
          <StatCard title="Active Jobs" value={metrics?.activeJobs ?? 0} unavailable={unavailable} href="/jobs" icon={Briefcase} />
          <StatCard title="Completed Jobs" value={metrics?.completedJobs ?? 0} unavailable={unavailable} href="/jobs" icon={CheckCircle2} />
          <StatCard title="Open Jobs" value={metrics?.openJobs ?? 0} unavailable={unavailable} href="/jobs" icon={Briefcase} />
          <StatCard title="Pending Bids" value={metrics?.pendingBids ?? 0} unavailable={unavailable} href="/bids" icon={Gavel} />
          <StatCard title="Accepted Bids" value={metrics?.acceptedBids ?? 0} unavailable={unavailable} href="/bids" icon={Gavel} />
          <StatCard title="Total Transactions" value={metrics?.totalTransactions ?? 0} unavailable={unavailable} href="/transactions" icon={CreditCard} />
          <StatCard title="Successful Payments" value={metrics?.successfulPayments ?? 0} unavailable={unavailable} href="/payments" icon={CreditCard} />
          <StatCard title="Pending Payments" value={metrics?.pendingPayments ?? 0} unavailable={unavailable} href="/payments" icon={Clock} />
          <StatCard title="Reported Users" value={metrics?.reportedUsers ?? 0} unavailable={unavailable} href="/reports" icon={AlertTriangle} />
          <StatCard title="Open Complaints" value={metrics?.openComplaints ?? 0} unavailable={unavailable} href="/reports" icon={AlertTriangle} />
          <StatCard title="Avg. Worker Rating" value={metrics?.averageWorkerRating ?? 0} unavailable={unavailable} href="/reviews" icon={Star} hint="Out of 5.0" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Customer vs. Worker Registrations</CardTitle>
              <CardDescription>Daily registration trajectory across the selected window.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {analyticsQuery.isLoading ? (
                <LoadingState />
              ) : analyticsQuery.isError ? (
                <ErrorState message={analyticsQuery.error.message} />
              ) : (analyticsQuery.data?.data.timeline.length ?? 0) === 0 ? (
                <p className="pt-16 text-center text-sm text-muted-foreground">No registration activity in range.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analyticsQuery.data?.data.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="customers" stroke="#0f766e" fill="#99f6e4" name="Customers" />
                    <Area type="monotone" dataKey="workers" stroke="#1d4ed8" fill="#bfdbfe" name="Workers" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Popular Construction Categories</CardTitle>
              <CardDescription>Job count across configured marketplace categories.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {analyticsQuery.isLoading ? (
                <LoadingState />
              ) : analyticsQuery.isError ? (
                <ErrorState message={analyticsQuery.error.message} />
              ) : (analyticsQuery.data?.data.popularCategories.length ?? 0) === 0 ? (
                <p className="pt-16 text-center text-sm text-muted-foreground">No categories recorded yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analyticsQuery.data?.data.popularCategories}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="jobCount" fill="#047857" radius={[4, 4, 0, 0]} name="Jobs" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Jobs Posted vs. Completed</CardTitle>
              <CardDescription>Marketplace fulfillment trend over time.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {analyticsQuery.isLoading ? (
                <LoadingState />
              ) : analyticsQuery.isError ? (
                <ErrorState message={analyticsQuery.error.message} />
              ) : (analyticsQuery.data?.data.timeline.length ?? 0) === 0 ? (
                <p className="pt-16 text-center text-sm text-muted-foreground">No job activity in range.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analyticsQuery.data?.data.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="jobsPosted" fill="#2563eb" name="Posted" />
                    <Bar dataKey="jobsCompleted" fill="#047857" name="Completed" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Review Sentiment Distribution</CardTitle>
              <CardDescription>In-process sentiment analysis across English customer reviews.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {analyticsQuery.isLoading ? (
                <LoadingState />
              ) : analyticsQuery.isError ? (
                <ErrorState message={analyticsQuery.error.message} />
              ) : (analyticsQuery.data?.data.sentimentDistribution.length ?? 0) === 0 ? (
                <p className="pt-16 text-center text-sm text-muted-foreground">No analyzed reviews yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analyticsQuery.data?.data.sentimentDistribution}
                      dataKey="count"
                      nameKey="label"
                      outerRadius={80}
                      label
                    >
                      {(analyticsQuery.data?.data.sentimentDistribution ?? []).map((_, idx) => (
                        <Cell key={idx} fill={SENTIMENT_COLORS[idx % SENTIMENT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Registrations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {activityQuery.isLoading ? (
                <LoadingState />
              ) : (
                <>
                  {(activityQuery.data?.data.recentRegistrations ?? []).map((u) => (
                    <div key={u.id} className="flex items-center justify-between rounded border px-3 py-2">
                      <div>
                        <span className="font-medium">{u.fullName}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{u.accountType}</span>
                      </div>
                      <StatusBadge status={u.status} />
                    </div>
                  ))}
                  {(activityQuery.data?.data.recentRegistrations.length ?? 0) === 0 ? (
                    <p className="text-xs text-muted-foreground">No recent registrations.</p>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending Verifications & Open Reports</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {activityQuery.isLoading ? (
                <LoadingState />
              ) : (
                <>
                  {(activityQuery.data?.data.pendingVerifications ?? []).map((v) => (
                    <div key={v.id} className="flex items-center justify-between rounded border px-3 py-2">
                      <div>
                        <span className="font-medium">{v.worker.user.fullName}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{v.documentType}</span>
                      </div>
                      <StatusBadge status={v.status} />
                    </div>
                  ))}
                  {(activityQuery.data?.data.pendingReports ?? []).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded border px-3 py-2">
                      <span className="font-medium">Report: {r.category}</span>
                      <StatusBadge status={r.status} />
                    </div>
                  ))}
                  {(activityQuery.data?.data.pendingVerifications.length ?? 0) === 0 &&
                  (activityQuery.data?.data.pendingReports.length ?? 0) === 0 ? (
                    <p className="text-xs text-muted-foreground">No pending verification or report items.</p>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PermissionGate>
  );
}
