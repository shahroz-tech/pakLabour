import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { apiClient } from '@/lib/api';
import { formatPkr } from '@/lib/utils';

interface DirectPaymentHistoryItem {
  id: string;
  projectId: string;
  amountPkr: string | number;
  method: string;
  transactionRef: string | null;
  status: string;
  reportedAt: string;
  confirmedAt: string | null;
  project: {
    id: string;
    orderRef: string | null;
    job: { title: string };
    customer: { user: { fullName: string } };
  };
  milestone: { title: string } | null;
}

interface PaymentHistoryResponse {
  platformFeePercent: number;
  mode: string;
  summary: {
    totalConfirmedPkr: number;
    awaitingConfirmationPkr: number;
    disputedPkr: number;
  };
  payments: DirectPaymentHistoryItem[];
}

export function WorkerEarningsPage() {
  const historyQ = useQuery({
    queryKey: ['worker-direct-payment-history'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaymentHistoryResponse }>('/worker/payment-history');
      return res.data.data;
    }
  });

  if (historyQ.isLoading) return <LoadingState label="Loading your payment history..." />;
  if (historyQ.isError) {
    return <FeedbackBanner type="error" message="Could not load payment history." onRetry={() => void historyQ.refetch()} />;
  }

  const data = historyQ.data;
  const summary = data?.summary ?? { totalConfirmedPkr: 0, awaitingConfirmationPkr: 0, disputedPkr: 0 };
  const payments = data?.payments ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl bg-navy p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase text-amber-300">Direct P2P Confirmed Payments</p>
          <h1 className="mt-1 text-3xl font-extrabold">{formatPkr(summary.totalConfirmedPkr)}</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            0% platform fee — 100% of every payment goes directly to your account.
          </p>
        </div>
        <Link to="/profile">
          <Button variant="accent">Manage My Payment Accounts &amp; QR</Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Confirmed Received</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{formatPkr(summary.totalConfirmedPkr)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Awaiting Your Confirmation</p>
          <p className="mt-1 text-xl font-extrabold text-amber-600">{formatPkr(summary.awaitingConfirmationPkr)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Disputed</p>
          <p className="mt-1 text-xl font-extrabold text-red-600">{formatPkr(summary.disputedPkr)}</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {payments.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No direct payments reported yet. When a customer pays you directly and marks it paid, it will appear here for your confirmation.
            </p>
          ) : (
            payments.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 text-sm last:border-0"
              >
                <div>
                  <Link to={`/orders/${p.projectId}`} className="font-bold text-navy hover:underline">
                    {p.project.job.title}
                  </Link>
                  <p className="text-xs text-slate-600">
                    {p.milestone?.title ?? 'Order Payment'} · From {p.project.customer.user.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.method} {p.transactionRef ? `· TID: ${p.transactionRef}` : ''} · {new Date(p.reportedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-end">
                  <p className="font-bold text-slate-900">{formatPkr(p.amountPkr)}</p>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
