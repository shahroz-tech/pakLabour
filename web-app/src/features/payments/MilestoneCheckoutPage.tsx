import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { paymentsService } from '@/services/apiServices';

interface CheckoutRouteState {
  orderId?: string;
  orderRef?: string;
  orderTitle?: string;
  milestoneTitle?: string;
  amountPkr?: number;
}

export function MilestoneCheckoutPage() {
  const { milestoneId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as CheckoutRouteState | null) ?? {};

  const [provider, setProvider] = useState<'EASYPAISA' | 'JAZZCASH'>('EASYPAISA');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<string | null>(null);

  const amount = state.amountPkr ?? 0;

  const handleInitiate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await paymentsService.initiateMilestonePayment(
        milestoneId,
        provider,
        `web-pay-${milestoneId}-${Date.now()}`
      );
      setPaymentId(res.payment.id);
      setPaymentStatus(
        `Payment initiated (${res.payment.status}). Complete authorization via ${provider} and tap Verify Payment Status below.`
      );
      if (res.checkout?.checkoutUrl) {
        window.open(res.checkout.checkoutUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    if (!paymentId) return;
    setBusy(true);
    setError(null);
    try {
      const verified = await paymentsService.verifyPayment(paymentId);
      setPaymentStatus(`Server Verified Status: ${verified.status}${verified.receiptNumber ? ` (Receipt ${verified.receiptNumber})` : ''}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Fund Milestone (PKR)</h1>
        <p className="text-sm text-slate-600">Select Easypaisa or JazzCash to fund this milestone stage.</p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="space-y-1.5">
          <p className="font-bold">Direct Peer-to-Peer Payments Active</p>
          <p>
            Pak-Labour does not use a merchant payment gateway or collect funds. Pay the worker directly via JazzCash or
            Easypaisa from your Order Milestones page after approving their work.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => navigate(state.orderId ? `/orders/${state.orderId}` : '/customer/projects')}
          >
            Go to Order Milestones (Direct Payment)
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{state.milestoneTitle || 'Milestone Payment'}</CardTitle>
          <p className="text-xs text-slate-600">
            {state.orderTitle || 'Construction Order'} {state.orderRef ? `· ${state.orderRef}` : ''}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
            <div className="flex justify-between"><span>Milestone Amount</span><strong>{formatPkr(amount)}</strong></div>
            <div className="flex justify-between text-xs text-slate-600">
              <span>Platform Service Fee (5% deducted from worker payout)</span>
              <span>{formatPkr(amount * 0.05)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-navy">
              <span>Total Payable Now</span>
              <span>{formatPkr(amount)}</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setProvider('EASYPAISA')}
              className={`rounded-xl border p-4 text-left ${
                provider === 'EASYPAISA' ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20' : 'border-slate-200'
              }`}
            >
              <p className="font-bold text-slate-900">Easypaisa</p>
              <p className="text-xs text-slate-600">Mobile Account Checkout</p>
            </button>
            <button
              type="button"
              onClick={() => setProvider('JAZZCASH')}
              className={`rounded-xl border p-4 text-left ${
                provider === 'JAZZCASH' ? 'border-red-600 bg-red-50 ring-2 ring-red-500/20' : 'border-slate-200'
              }`}
            >
              <p className="font-bold text-slate-900">JazzCash</p>
              <p className="text-xs text-slate-600">JazzCash Mobile Wallet</p>
            </button>
          </div>

          {error && <FeedbackBanner type="error" message={error} />}
          {paymentStatus && <FeedbackBanner type="success" message={paymentStatus} />}

          <div className="flex flex-wrap gap-2.5">
            <Button variant="accent" className="flex-1" disabled={busy} onClick={handleInitiate}>
              {busy ? 'Connecting...' : `Pay with ${provider}`}
            </Button>
            {paymentId && (
              <Button variant="outline" disabled={busy} onClick={handleVerify}>
                <CheckCircle2 className="h-4 w-4" /> Verify Payment Status
              </Button>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 shrink-0 text-navy" />
            <span>
              Milestone becomes Funded only after server-side merchant webhook verification—never from client redirects alone.
            </span>
          </div>

          {state.orderId && (
            <Button variant="ghost" size="sm" onClick={() => navigate(`/orders/${state.orderId}`)}>
              ← Back to Order Milestones
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
