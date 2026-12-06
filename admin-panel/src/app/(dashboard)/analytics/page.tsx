'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Briefcase, CalendarClock, CheckCircle2, Plus, Users } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/charts/stat-card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface PlatformAnalytics {
  activeUsers30d: number;
  totalJobs: number;
  completedJobs: number;
  totalBids: number;
  acceptedBids: number;
  bidAcceptanceRate: number;
  jobCompletionRate: number;
  openTickets: number;
  resolvedTickets: number;
  categoryDemand: Array<{ name: string; jobs: number }>;
}

interface ScheduledReportRecord {
  id: string;
  name: string;
  reportType: string;
  cronExpr: string;
  format: string;
  recipients: string[];
  isActive: boolean;
}

export default function PlatformAnalyticsPage() {
  const user = useAuthStore((s) => s.user);
  const canExport = hasPermission(user, 'analytics.export');
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [reportType, setReportType] = React.useState('WEEKLY_SUMMARY');
  const [cronExpr, setCronExpr] = React.useState('0 8 * * 1');
  const [recipients, setRecipients] = React.useState('');

  const analyticsQuery = useQuery({
    queryKey: ['platform-analytics'],
    queryFn: () => apiRequest<PlatformAnalytics>('/admin/analytics/platform')
  });

  const schedulesQuery = useQuery({
    queryKey: ['scheduled-reports'],
    queryFn: () => apiRequest<ScheduledReportRecord[]>('/admin/scheduled-reports')
  });

  const createSchedule = useMutation({
    mutationFn: () =>
      apiRequest('/admin/scheduled-reports', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          reportType,
          cronExpr: cronExpr.trim(),
          format: 'CSV',
          recipients: recipients.split(',').map((s) => s.trim()).filter(Boolean)
        })
      }),
    onSuccess: () => {
      setDialogOpen(false);
      setName('');
      setRecipients('');
      void queryClient.invalidateQueries({ queryKey: ['scheduled-reports'] });
    }
  });

  const d = analyticsQuery.data?.data;

  return (
    <PermissionGate permission="analytics.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Platform Analytics & Scheduled Reports</h1>
            <p className="text-sm text-muted-foreground">Conversion funnels, category demand, and automated report schedules.</p>
          </div>
          {canExport ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Schedule Report
            </Button>
          ) : null}
        </div>

        {analyticsQuery.isLoading ? (
          <LoadingState />
        ) : analyticsQuery.isError ? (
          <ErrorState message={analyticsQuery.error.message} onRetry={() => void analyticsQuery.refetch()} />
        ) : d ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard title="Active Users (30d)" value={d.activeUsers30d} icon={Users} />
              <StatCard title="Bid Acceptance Rate" value={`${d.bidAcceptanceRate}%`} icon={CheckCircle2} />
              <StatCard title="Job Completion Rate" value={`${d.jobCompletionRate}%`} icon={Briefcase} />
              <StatCard title="Support Open / Resolved" value={`${d.openTickets} / ${d.resolvedTickets}`} icon={CalendarClock} />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Category Demand</CardTitle>
                <CardDescription>Total job postings per active construction category.</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {d.categoryDemand.length === 0 ? (
                  <p className="pt-20 text-center text-sm text-muted-foreground">No category data yet.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.categoryDemand}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="jobs" fill="#047857" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </>
        ) : null}

        <Card>
          <CardHeader><CardTitle className="text-base">Configured Scheduled Reports</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(schedulesQuery.data?.data ?? []).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between rounded border p-3">
                <div>
                  <span className="font-medium">{r.name}</span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">{r.cronExpr}</span>
                </div>
                <StatusBadge status={r.isActive ? 'ACTIVE' : 'DEACTIVATED'} />
              </div>
            ))}
            {(schedulesQuery.data?.data.length ?? 0) === 0 ? (
              <p className="text-xs text-muted-foreground">No scheduled reports configured.</p>
            ) : null}
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Configure Scheduled Report</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1"><Label>Report Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1">
                <Label>Type</Label>
                <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
                  <option value="DAILY_SUMMARY">Daily Summary</option>
                  <option value="WEEKLY_SUMMARY">Weekly Summary</option>
                  <option value="MONTHLY_REPORT">Monthly Report</option>
                  <option value="PAYMENTS">Payments Summary</option>
                  <option value="USER_GROWTH">User Growth</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Cron Expression</Label><Input value={cronExpr} onChange={(e) => setCronExpr(e.target.value)} /></div>
              <div className="space-y-1"><Label>Recipients (comma-separated emails)</Label><Input value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="ops@paklabour.pk" /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button disabled={name.trim().length < 3 || !recipients.trim() || createSchedule.isPending} onClick={() => createSchedule.mutate()}>Save Schedule</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
