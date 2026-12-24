'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Eye, RefreshCw, ShieldCheck, Wallet, XCircle } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/charts/stat-card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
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
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface DirectPaymentRecord {
  id: string;
  projectId: string;
  milestoneId: string | null;
  amountPkr: string | number;
  method: string;
  transactionRef: string | null;
  proofImageUrl: string | null;
  note: string | null;
  status: string;
  disputeReason: string | null;
  reportedAt: string;
  confirmedAt: string | null;
  project: {
    id: string;
    orderRef: string | null;
    job: { id: string; title: string };
    customer: { user: { id: string; fullName: string; phone: string | null } };
    worker: { user: { id: string; fullName: string; phone: string | null } };
  };
  milestone: { id: string; title: string; sequenceNumber: number } | null;
  paymentMethod: {
    id: string;
    method: string;
    accountTitle: string;
    accountNumber: string;
    bankName: string | null;
    qrImageUrl: string | null;
  } | null;
  auditLogs: Array<{
    id: string;
    actorRole: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
}

interface SummaryResponse {
  platformFeePercent: number;
  counts: { reported: number; confirmed: number; disputed: number; cancelled: number };
  totalConfirmedVolumePkr: number;
}

export default function DirectPaymentsPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'payments.manage');
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = React.useState('');
  const [methodFilter, setMethodFilter] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [selected, setSelected] = React.useState<DirectPaymentRecord | null>(null);
  const [resolveNote, setResolveNote] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['admin-direct-payments-summary'],
    queryFn: () => apiRequest<SummaryResponse>('/admin/direct-payments/summary')
  });

  const listQuery = useQuery({
    queryKey: ['admin-direct-payments', statusFilter, methodFilter, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: '1', limit: '30' });
      if (statusFilter) params.set('status', statusFilter);
      if (methodFilter) params.set('method', methodFilter);
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<DirectPaymentRecord[]>(`/admin/direct-payments?${params.toString()}`);
    }
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: 'RESET_TO_UNPAID' | 'MARK_CONFIRMED' | 'CANCEL'; note: string }) =>
      apiRequest(`/admin/direct-payments/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action, note })
      }),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Direct payment dispute resolved and parties notified.' });
      setSelected(null);
      setResolveNote('');
      void queryClient.invalidateQueries({ queryKey: ['admin-direct-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-direct-payments-summary'] });
    },
    onError: (err: Error) => {
      setFeedback({ type: 'error', text: err.message });
    }
  });

  const summary = summaryQuery.data?.data;

  return (
    <PermissionGate permission="payments.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Direct P2P Payments &amp; Proof Review</h1>
            <p className="text-sm text-muted-foreground">
              Review peer-to-peer JazzCash, Easypaisa, Raast, Bank, and Cash payment reports, receipt screenshots, and disputes. <strong>0% platform fee.</strong>
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void listQuery.refetch();
              void summaryQuery.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {summaryQuery.isError ? (
          <ErrorState message={summaryQuery.error.message} onRetry={() => void summaryQuery.refetch()} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Confirmed P2P Volume"
              value={`PKR ${Number(summary?.totalConfirmedVolumePkr ?? 0).toLocaleString()}`}
              icon={Wallet}
              hint="100% paid directly to workers"
            />
            <StatCard
              title="Awaiting Confirmation"
              value={String(summary?.counts.reported ?? 0)}
              icon={Clock}
              hint="Customer marked paid"
            />
            <StatCard
              title="Disputed Payments"
              value={String(summary?.counts.disputed ?? 0)}
              icon={AlertTriangle}
              hint="Requires support review"
            />
            <StatCard
              title="Platform Fee"
              value="0%"
              icon={ShieldCheck}
              hint="Free Direct P2P model"
            />
          </div>
        )}

        {feedback ? (
          <div
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <Card>
          <CardHeader className="flex flex-wrap gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Reported Transactions</CardTitle>
              <CardDescription>Click Review to inspect TID, receipt screenshot, worker account, and audit log.</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Search TID, job, user..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-48"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-card px-2 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="PAYMENT_REPORTED">Reported</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="DISPUTED">Disputed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-card px-2 text-xs"
              >
                <option value="">All Methods</option>
                <option value="JAZZCASH">JazzCash</option>
                <option value="EASYPAISA">Easypaisa</option>
                <option value="RAAST">Raast</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {listQuery.isLoading ? (
              <LoadingState />
            ) : listQuery.isError ? (
              <ErrorState message={listQuery.error.message} onRetry={() => void listQuery.refetch()} />
            ) : (listQuery.data?.data.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No direct P2P payment reports found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Job / Order</th>
                      <th className="py-2 pr-3">Customer → Worker</th>
                      <th className="py-2 pr-3">Method &amp; TID</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Proof</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(listQuery.data?.data ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-3">
                          <div className="font-medium">{item.project.job.title}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {item.milestone?.title ?? item.project.orderRef ?? item.projectId}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <div>{item.project.customer.user.fullName}</div>
                          <div className="text-muted-foreground">→ {item.project.worker.user.fullName}</div>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-medium">{item.method}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {item.transactionRef || 'No TID'}
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-semibold">
                          PKR {Number(item.amountPkr).toLocaleString()}
                        </td>
                        <td className="py-3 pr-3">
                          {item.proofImageUrl ? (
                            <span className="text-emerald-700 font-medium">Attached</span>
                          ) : (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelected(item);
                              setResolveNote('');
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Review
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Review Direct P2P Payment</DialogTitle>
              <DialogDescription>
                {selected?.project.job.title} — PKR {Number(selected?.amountPkr ?? 0).toLocaleString()} ({selected?.method})
              </DialogDescription>
            </DialogHeader>
            {selected ? (
              <div className="space-y-4 text-xs">
                <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-muted-foreground">Customer</p>
                    <p>{selected.project.customer.user.fullName}</p>
                    <p className="text-muted-foreground">{selected.project.customer.user.phone || '—'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">Worker</p>
                    <p>{selected.project.worker.user.fullName}</p>
                    <p className="text-muted-foreground">{selected.project.worker.user.phone || '—'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">Transaction ID (TID)</p>
                    <p className="font-mono">{selected.transactionRef || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">Current Status</p>
                    <StatusBadge status={selected.status} />
                  </div>
                </div>

                {selected.paymentMethod ? (
                  <div className="rounded-md border p-3">
                    <p className="mb-1 font-semibold text-muted-foreground">Worker Receiving Account</p>
                    <p>{selected.paymentMethod.method} — {selected.paymentMethod.accountTitle}</p>
                    <p className="font-mono">{selected.paymentMethod.accountNumber}</p>
                    {selected.paymentMethod.bankName ? <p>{selected.paymentMethod.bankName}</p> : null}
                  </div>
                ) : null}

                {selected.note ? (
                  <div className="rounded-md border p-3">
                    <p className="mb-1 font-semibold text-muted-foreground">Customer Note</p>
                    <p>{selected.note}</p>
                  </div>
                ) : null}

                {selected.disputeReason ? (
                  <div className="rounded-md border border-red-200 bg-red-50 p-3 text-red-900">
                    <p className="mb-1 font-semibold">Dispute Reason</p>
                    <p>{selected.disputeReason}</p>
                  </div>
                ) : null}

                {selected.proofImageUrl ? (
                  <div className="space-y-2 rounded-md border p-3">
                    <p className="font-semibold text-muted-foreground">Receipt Screenshot</p>
                    <a
                      href={selected.proofImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      Open full receipt image
                    </a>
                  </div>
                ) : null}

                <div className="rounded-md border p-3">
                  <p className="mb-2 font-semibold text-muted-foreground">Audit Timeline</p>
                  <div className="space-y-1.5">
                    {selected.auditLogs.map((log) => (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-1 last:border-0">
                        <span>
                          <strong>{log.actorRole}</strong>: {log.fromStatus ?? '—'} → <strong>{log.toStatus}</strong>
                          {log.note ? ` (${log.note})` : ''}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {canManage && selected.status !== 'CONFIRMED' && selected.status !== 'CANCELLED' ? (
                  <div className="space-y-2 rounded-md border border-dashed p-3">
                    <Label htmlFor="resolve-note">Admin Resolution Note (required)</Label>
                    <Input
                      id="resolve-note"
                      placeholder="Explain decision (e.g. Verified TID matches / Invalid proof, reset to unpaid)"
                      value={resolveNote}
                      onChange={(e) => setResolveNote(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        disabled={resolveNote.trim().length < 3 || resolveMutation.isPending}
                        onClick={() =>
                          resolveMutation.mutate({
                            id: selected.id,
                            action: 'RESET_TO_UNPAID',
                            note: resolveNote.trim()
                          })
                        }
                      >
                        Reset to Unpaid
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={resolveNote.trim().length < 3 || resolveMutation.isPending}
                        onClick={() =>
                          resolveMutation.mutate({
                            id: selected.id,
                            action: 'MARK_CONFIRMED',
                            note: resolveNote.trim()
                          })
                        }
                      >
                        Mark Confirmed
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setSelected(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
