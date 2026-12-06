'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Banknote, CreditCard, RotateCcw } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';
import { StatCard } from '@/components/charts/stat-card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { apiRequest, API_BASE_URL } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface PaymentAnalytics {
  providerConfigured: boolean;
  providerName: string | null;
  totalPayments: number;
  succeeded: number;
  pending: number;
  failed: number;
  refunded: number;
  cashPayments: number;
  onlinePayments: number;
  grossTransactionVolumePkr: number;
  platformFeeRevenuePkr: number;
}

interface PaymentRecord {
  id: string;
  receiptNumber: string | null;
  amountPkr: string;
  platformFeePkr: string;
  method: string;
  provider: string | null;
  status: string;
  createdAt: string;
  project: { id: string; job: { title: string } };
  customer: { user: { fullName: string } };
  worker: { user: { fullName: string } };
}

export default function PaymentsPage() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.accessToken);
  const canManage = hasPermission(user, 'payments.manage');
  const canRefund = hasPermission(user, 'payments.refund');
  const canExport = hasPermission(user, 'payments.export');
  const queryClient = useQueryClient();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [cashOpen, setCashOpen] = React.useState(false);
  const [projectId, setProjectId] = React.useState('');
  const [amountPkr, setAmountPkr] = React.useState('');
  const [refundTarget, setRefundTarget] = React.useState<PaymentRecord | null>(null);
  const [refundReason, setRefundReason] = React.useState('');
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  const analyticsQuery = useQuery({
    queryKey: ['payment-analytics'],
    queryFn: () => apiRequest<PaymentAnalytics>('/admin/payments/analytics')
  });

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments', page, search, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      return apiRequest<PaymentRecord[]>(`/admin/payments?${p.toString()}`);
    }
  });

  const cashMutation = useMutation({
    mutationFn: () =>
      apiRequest('/admin/payments/cash', {
        method: 'POST',
        body: JSON.stringify({
          projectId: projectId.trim(),
          amountPkr: Number(amountPkr),
          idempotencyKey: `cash-${projectId.trim()}-${Date.now()}`
        })
      }),
    onSuccess: () => {
      setCashOpen(false);
      setProjectId('');
      setAmountPkr('');
      setErrorBanner(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['payment-analytics'] });
    },
    onError: (err: Error) => setErrorBanner(err.message)
  });

  const refundMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/admin/payments/${id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    onSuccess: () => {
      setRefundTarget(null);
      setRefundReason('');
      setErrorBanner(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['payment-analytics'] });
    },
    onError: (err: Error) => {
      setRefundTarget(null);
      setErrorBanner(err.message);
    }
  });

  const handleExport = async () => {
    const res = await fetch(`${API_BASE_URL}/admin/payments/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: 'include'
    });
    if (!res.ok) return;
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pak-labour-payments.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const a = analyticsQuery.data?.data;

  const columns: DataColumn<PaymentRecord>[] = [
    {
      key: 'receipt',
      header: 'Receipt / Ref',
      render: (r) => <span className="font-mono text-xs">{r.receiptNumber || r.id.slice(0, 10)}</span>
    },
    { key: 'project', header: 'Project', render: (r) => r.project.job.title },
    { key: 'parties', header: 'Customer → Worker', render: (r) => `${r.customer.user.fullName} → ${r.worker.user.fullName}` },
    { key: 'amount', header: 'Amount (PKR)', render: (r) => Number(r.amountPkr).toLocaleString() },
    { key: 'method', header: 'Method', render: (r) => <StatusBadge status={r.method} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'createdAt', header: 'Date', render: (r) => format(new Date(r.createdAt), 'PP') },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canRefund && r.status === 'SUCCEEDED' ? (
          <Button variant="outline" size="sm" onClick={() => setRefundTarget(r)}>
            <RotateCcw className="h-3.5 w-3.5" />
            Refund
          </Button>
        ) : null
    }
  ];

  return (
    <PermissionGate permission="payments.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Payments & Financial Operations</h1>
            <p className="text-sm text-muted-foreground">
              Provider status:{' '}
              <StatusBadge status={a?.providerConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED'} />
            </p>
          </div>
          {canManage ? (
            <Button onClick={() => setCashOpen(true)}>
              <Banknote className="h-4 w-4" />
              Record Cash Payment
            </Button>
          ) : null}
        </div>

        {errorBanner ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorBanner}</div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Gross Transaction Volume"
            value={`PKR ${(a?.grossTransactionVolumePkr ?? 0).toLocaleString()}`}
            icon={CreditCard}
            hint="Total succeeded payment volume (GMV)"
          />
          <StatCard
            title="Platform Fee Revenue"
            value={`PKR ${(a?.platformFeeRevenuePkr ?? 0).toLocaleString()}`}
            icon={Banknote}
            hint="Separate from gross volume"
          />
          <StatCard title="Succeeded / Pending" value={`${a?.succeeded ?? 0} / ${a?.pending ?? 0}`} icon={CreditCard} />
          <StatCard title="Cash / Online" value={`${a?.cashPayments ?? 0} / ${a?.onlinePayments ?? 0}`} icon={CreditCard} />
        </div>

        <DataTable
          columns={columns}
          data={paymentsQuery.data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={paymentsQuery.isLoading}
          error={paymentsQuery.isError ? paymentsQuery.error.message : null}
          onRetry={() => void paymentsQuery.refetch()}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search receipts, customer, or worker..."
          page={paymentsQuery.data?.meta?.page ?? 1}
          totalPages={paymentsQuery.data?.meta?.totalPages ?? 1}
          totalItems={paymentsQuery.data?.meta?.total}
          onPageChange={setPage}
          onExportCsv={canExport ? handleExport : undefined}
          toolbarExtra={
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by payment status"
              className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="SUCCEEDED">Succeeded</option>
              <option value="FAILED">Failed</option>
              <option value="REFUNDED">Refunded</option>
            </select>
          }
        />

        <Dialog open={cashOpen} onOpenChange={setCashOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Verified Cash Payment</DialogTitle>
              <DialogDescription>Idempotent ledger entry with immutable payment audit trail.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cash-proj">Project ID</Label>
                <Input id="cash-proj" value={projectId} onChange={(e) => setProjectId(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cash-amt">Amount (PKR)</Label>
                <Input id="cash-amt" type="number" value={amountPkr} onChange={(e) => setAmountPkr(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCashOpen(false)}>Cancel</Button>
              <Button
                disabled={!projectId.trim() || Number(amountPkr) <= 0 || cashMutation.isPending}
                onClick={() => cashMutation.mutate()}
              >
                Record Payment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(refundTarget)} onOpenChange={(o) => !o && setRefundTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Process Authorized Refund</DialogTitle>
              <DialogDescription>
                Refund PKR {Number(refundTarget?.amountPkr ?? 0).toLocaleString()} ({refundTarget?.method}).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1">
              <Label htmlFor="refund-reason">Refund Reason</Label>
              <Input
                id="refund-reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Required financial audit reason (min 5 chars)"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRefundTarget(null)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={refundReason.trim().length < 5 || refundMutation.isPending}
                onClick={() =>
                  refundTarget && refundMutation.mutate({ id: refundTarget.id, reason: refundReason.trim() })
                }
              >
                Confirm Refund
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
