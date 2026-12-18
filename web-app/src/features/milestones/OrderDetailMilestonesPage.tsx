import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Lock,
  MessageSquare,
  ShieldCheck,
  Star
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { commsService, directPaymentsService, ordersService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';
import type { DirectPayment, ProjectMilestone, WorkerPaymentMethod } from '@/types/api';

export function OrderDetailMilestonesPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [submitModalMs, setSubmitModalMs] = useState<ProjectMilestone | null>(null);
  const [workNotes, setWorkNotes] = useState('');
  const [workPhotosText, setWorkPhotosText] = useState('');

  const [revisionModalMs, setRevisionModalMs] = useState<ProjectMilestone | null>(null);
  const [revExplanation, setRevExplanation] = useState('');
  const [revCorrections, setRevCorrections] = useState('');

  const [approveModalMs, setApproveModalMs] = useState<ProjectMilestone | null>(null);
  const [disputeModalMs, setDisputeModalMs] = useState<ProjectMilestone | null>(null);
  const [disputeType, setDisputeType] = useState('JOB_COMPLETION');
  const [disputeSummary, setDisputeSummary] = useState('');

  // Direct JazzCash / Easypaisa payment modal state
  const [payModalMs, setPayModalMs] = useState<ProjectMilestone | null>(null);
  const [workerPayMethods, setWorkerPayMethods] = useState<WorkerPaymentMethod[]>([]);
  const [workerPayName, setWorkerPayName] = useState('');
  const [selectedPayMethod, setSelectedPayMethod] = useState<string>('JAZZCASH');
  const [payTxRef, setPayTxRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payLoadError, setPayLoadError] = useState<string | null>(null);

  // Worker "Report Payment Not Received" modal state
  const [notReceivedPayment, setNotReceivedPayment] = useState<DirectPayment | null>(null);
  const [notReceivedReason, setNotReceivedReason] = useState('');

  const { data: order, isLoading, isError, error } = useQuery({
    queryKey: ['order-detail', orderId],
    queryFn: () => ordersService.getOrderDetail(orderId),
    enabled: Boolean(orderId)
  });

  const { data: directPayments = [] } = useQuery({
    queryKey: ['order-direct-payments', orderId],
    queryFn: () => directPaymentsService.getOrderPayments(orderId),
    enabled: Boolean(orderId) && typeof directPaymentsService?.getOrderPayments === 'function'
  });

  if (isLoading) return <LoadingState label="Loading project & milestones..." />;
  if (isError || !order) {
    return <FeedbackBanner type="error" message={getApiErrorMessage(error, 'Order not found')} />;
  }

  const isCustomer = Boolean(user && order.customer?.user?.id === user.id);
  const isWorker = Boolean(user && order.worker?.user?.id === user.id);

  const totalAgreed = Number(order.agreedAmountPkr) || 0;
  const confirmedTotal = order.milestones
    .filter((m) => m.paymentStatus === 'CONFIRMED')
    .reduce((acc, m) => acc + Number(m.amountPkr), 0);
  const reportedTotal = order.milestones
    .filter((m) => m.paymentStatus === 'PAYMENT_REPORTED')
    .reduce((acc, m) => acc + Number(m.amountPkr), 0);
  const progressPct = totalAgreed > 0 ? Math.min(100, Math.round((confirmedTotal / totalAgreed) * 100)) : 0;

  const refreshOrder = async () => {
    await qc.invalidateQueries({ queryKey: ['order-detail', order.id] });
    await qc.invalidateQueries({ queryKey: ['order-direct-payments', order.id] });
  };

  const handleOpenChat = async () => {
    try {
      const conv = await commsService.openConversation(order.jobId);
      navigate(`/messages?conversationId=${conv.id}`);
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleStartMilestone = async (msId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await ordersService.startMilestone(order.id, msId);
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Work started on this milestone.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitModalMs) return;
    setBusy(true);
    setFeedback(null);
    try {
      const photoUrls = workPhotosText.split('\n').map((s) => s.trim()).filter(Boolean);
      await ordersService.submitMilestone(order.id, submitModalMs.id, { notes: workNotes.trim(), photoUrls });
      setSubmitModalMs(null);
      setWorkNotes('');
      setWorkPhotosText('');
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Completed work submitted for customer approval.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveWork = async () => {
    if (!approveModalMs) return;
    setBusy(true);
    setFeedback(null);
    try {
      await ordersService.approveMilestone(order.id, approveModalMs.id);
      setApproveModalMs(null);
      await refreshOrder();
      setFeedback({
        type: 'success',
        text: 'Work approved. You can now send payment directly to the worker via JazzCash or Easypaisa.'
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionModalMs) return;
    setBusy(true);
    setFeedback(null);
    try {
      await ordersService.requestRevision(order.id, revisionModalMs.id, {
        explanation: revExplanation.trim(),
        requiredCorrections: revCorrections.trim()
      });
      setRevisionModalMs(null);
      setRevExplanation('');
      setRevCorrections('');
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Revision request sent to worker.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const openDirectPayDialog = async (ms: ProjectMilestone) => {
    setPayModalMs(ms);
    setPayLoadError(null);
    setPayTxRef('');
    setPayNote('');
    try {
      const res = await directPaymentsService.getOrderPaymentMethods(order.id);
      setWorkerPayName(res.workerName);
      setWorkerPayMethods(res.methods);
      if (res.methods.length > 0) {
        const def = res.methods.find((m) => m.isDefault) ?? res.methods[0];
        setSelectedPayMethod(def.method);
      }
    } catch (err) {
      setPayLoadError(getApiErrorMessage(err));
    }
  };

  const handleReportDirectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalMs) return;
    setBusy(true);
    setFeedback(null);
    try {
      await directPaymentsService.reportOrderPayment(order.id, {
        milestoneId: payModalMs.id,
        method: selectedPayMethod,
        transactionRef: payTxRef.trim() || undefined,
        note: payNote.trim() || undefined,
        idempotencyKey: `web-dp-${payModalMs.id}-${Date.now()}`
      });
      setPayModalMs(null);
      await refreshOrder();
      setFeedback({
        type: 'success',
        text: 'Payment reported. The worker has been notified to check their wallet and confirm receipt.'
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDirectPayment = async (payment: DirectPayment) => {
    setBusy(true);
    setFeedback(null);
    try {
      await directPaymentsService.confirmOrderPayment(order.id, payment.id);
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Payment manually confirmed. Thank you!' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleReportNotReceived = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notReceivedPayment) return;
    setBusy(true);
    setFeedback(null);
    try {
      await directPaymentsService.disputeOrderPayment(
        order.id,
        notReceivedPayment.id,
        notReceivedReason.trim() || undefined
      );
      setNotReceivedPayment(null);
      setNotReceivedReason('');
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Payment flagged as not received / disputed.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelDirectPayment = async (payment: DirectPayment) => {
    setBusy(true);
    setFeedback(null);
    try {
      await directPaymentsService.cancelOrderPayment(order.id, payment.id);
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Payment report cancelled.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await ordersService.raiseDispute(order.id, {
        milestoneId: disputeModalMs?.id,
        type: disputeType,
        summary: disputeSummary.trim()
      });
      setDisputeModalMs(null);
      setDisputeSummary('');
      await refreshOrder();
      setFeedback({ type: 'success', text: 'Problem report opened cleanly.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl bg-navy p-6 text-white sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold">{order.job?.title || 'Construction Order'}</h1>
            <StatusBadge status={order.orderStatus} />
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Order Ref: {order.orderRef || order.id} · Customer: {order.customer?.user.fullName} · Worker: {order.worker?.user.fullName}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="border-slate-500 bg-white/10 text-white hover:bg-white/20" onClick={handleOpenChat}>
            <MessageSquare className="h-4 w-4" /> Order Chat
          </Button>
          {isCustomer && order.orderStatus === 'COMPLETED' && (
            <Button asChild variant="accent">
              <Link to={`/orders/${order.id}/review`}><Star className="h-4 w-4" /> Leave a Review</Link>
            </Button>
          )}
        </div>
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.text} />}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Total Agreed</p>
          <p className="mt-1 text-xl font-extrabold">{formatPkr(totalAgreed)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Reported (Awaiting Worker)</p>
          <p className="mt-1 text-xl font-extrabold text-amber-600">{formatPkr(reportedTotal)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Confirmed Paid</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{formatPkr(confirmedTotal)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Remaining</p>
          <p className="mt-1 text-xl font-extrabold text-navy">{formatPkr(Math.max(0, totalAgreed - confirmedTotal))}</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="mb-1.5 flex justify-between text-xs font-bold text-slate-700">
            <span>Overall Payment &amp; Work Completion</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-emerald-600 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-xl font-extrabold text-slate-900">Project Milestones ({order.milestones.length})</h2>
        {order.milestones.map((ms) => {
          const msPending = (directPayments as DirectPayment[]).filter(
            (p) => p.milestoneId === ms.id && p.status === 'PAYMENT_REPORTED'
          );
          const msHistory = (directPayments as DirectPayment[]).filter((p) => p.milestoneId === ms.id);
          const workApproved = ms.status === 'APPROVED' || ms.status === 'PAYMENT_RELEASED';
          const payStatus = ms.paymentStatus || 'UNPAID';
          const isLocked = ms.status === 'DRAFT';

          return (
            <Card key={ms.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900">{ms.sequenceNumber}. {ms.title}</h3>
                      <StatusBadge status={isLocked ? 'LOCKED' : ms.status} />
                      <StatusBadge status={workApproved && payStatus === 'UNPAID' ? 'AWAITING_PAYMENT' : payStatus} />
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{ms.description}</p>
                  </div>
                  <p className="text-xl font-extrabold text-navy">{formatPkr(ms.amountPkr)}</p>
                </div>

                {isLocked && (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-600">
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Locked until the previous milestone is work-approved and payment-confirmed.</span>
                  </div>
                )}

                {ms.status === 'AWAITING_FUNDING' && (
                  <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Legacy milestone status. Pak-Labour uses direct peer-to-peer wallet transfers after work approval (no escrow).</span>
                  </div>
                )}

                {ms.submissions && ms.submissions.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
                    <p className="font-bold text-slate-900">Latest Work Submission:</p>
                    <p className="mt-1 text-slate-700">{ms.submissions[0].notes}</p>
                  </div>
                )}

                {ms.revisions && ms.revisions.length > 0 && (
                  <div className="rounded-lg border border-orange-200 bg-orange-50 p-3.5 text-sm text-orange-950">
                    <p className="font-bold">Revision History ({ms.revisionCount}/{ms.maxRevisions}):</p>
                    <p className="mt-1">{ms.revisions[0].requiredCorrections}</p>
                  </div>
                )}

                {isWorker && msPending.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
                    <p className="font-bold">
                      Customer reported paying {formatPkr(msPending[0].amountPkr)} via {msPending[0].method}
                      {msPending[0].transactionRef ? ` (Ref: ${msPending[0].transactionRef})` : ''}.
                    </p>
                    <p className="text-xs">Check your JazzCash/Easypaisa/bank account before confirming.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="success"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleConfirmDirectPayment(msPending[0])}
                      >
                        Confirm Payment Received
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => setNotReceivedPayment(msPending[0])}
                      >
                        Report Payment Not Received
                      </Button>
                    </div>
                  </div>
                )}

                {isCustomer && payStatus === 'PAYMENT_REPORTED' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                    <span>Payment reported. Waiting for worker confirmation after they check their wallet.</span>
                    {msPending.length > 0 && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => handleCancelDirectPayment(msPending[0])}>
                        Cancel Report
                      </Button>
                    )}
                  </div>
                )}

                {payStatus === 'CONFIRMED' && (
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Manually confirmed by worker (direct wallet transfer)</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5 pt-1">
                  {isCustomer && ms.status === 'SUBMITTED' && (
                    <>
                      <Button variant="success" disabled={busy} onClick={() => setApproveModalMs(ms)}>
                        <CheckCircle2 className="h-4 w-4" /> Approve Completed Work
                      </Button>
                      {ms.revisionCount < ms.maxRevisions && (
                        <Button variant="outline" disabled={busy} onClick={() => setRevisionModalMs(ms)}>
                          Request Changes
                        </Button>
                      )}
                    </>
                  )}

                  {isCustomer && workApproved && payStatus === 'UNPAID' && (
                    <Button variant="accent" disabled={busy} onClick={() => openDirectPayDialog(ms)}>
                      <CreditCard className="h-4 w-4" /> Pay {formatPkr(ms.amountPkr)} Directly
                    </Button>
                  )}

                  {isWorker && (ms.status === 'FUNDED' || ms.status === 'REVISION_REQUESTED') && (
                    <Button variant="accent" disabled={busy} onClick={() => handleStartMilestone(ms.id)}>
                      {ms.status === 'REVISION_REQUESTED' ? 'Start Requested Corrections' : 'Start Work'}
                    </Button>
                  )}

                  {isWorker && ms.status === 'IN_PROGRESS' && (
                    <Button variant="accent" disabled={busy} onClick={() => setSubmitModalMs(ms)}>
                      Submit Completed Work
                    </Button>
                  )}

                  {['FUNDED', 'IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED'].includes(ms.status) && (
                    <Button variant="danger" size="sm" disabled={busy} onClick={() => setDisputeModalMs(ms)}>
                      Report a Problem
                    </Button>
                  )}
                </div>

                {msHistory.length > 0 && (
                  <div className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                    <p className="font-bold text-slate-700">Payment History:</p>
                    {msHistory.map((p) => (
                      <p key={p.id}>
                        {p.method} · {formatPkr(p.amountPkr)} · {p.status}
                        {p.transactionRef ? ` · Ref: ${p.transactionRef}` : ''}
                        {p.disputeReason ? ` · Issue: ${p.disputeReason}` : ''}
                      </p>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Customer Direct Payment Dialog */}
      <Dialog open={Boolean(payModalMs)} onOpenChange={(o) => !o && setPayModalMs(null)}>
        <DialogContent title={`Pay Directly: ${payModalMs?.title || ''}`}>
          <form onSubmit={handleReportDirectPayment} className="space-y-4 text-sm">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{order.job?.title} · Worker: {workerPayName || order.worker?.user.fullName}</p>
              <p className="text-lg font-extrabold text-navy">{formatPkr(payModalMs?.amountPkr)}</p>
              <p className="mt-1 text-xs text-slate-600">
                Send this amount directly from your JazzCash, Easypaisa, or bank app to the worker&apos;s account below, then click &quot;Payment Sent&quot;.
              </p>
            </div>

            {payLoadError ? (
              <FeedbackBanner type="error" message={payLoadError} />
            ) : workerPayMethods.length === 0 ? (
              <FeedbackBanner
                type="error"
                message="The worker has not added JazzCash, Easypaisa, or bank details yet. Message them to add payment details in their Profile."
              />
            ) : (
              <div className="space-y-2">
                {workerPayMethods.map((m) => (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 ${
                      selectedPayMethod === m.method ? 'border-navy bg-slate-50' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="payMethod"
                        checked={selectedPayMethod === m.method}
                        onChange={() => setSelectedPayMethod(m.method)}
                        className="mt-1"
                      />
                      <div>
                        <p className="font-bold text-slate-900">
                          {m.method} {m.bankName ? `(${m.bankName})` : ''}
                        </p>
                        <p className="text-xs text-slate-700">Holder: {m.accountTitle}</p>
                        <p className="font-mono text-xs font-bold text-navy">{m.accountNumber}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(m.accountNumber);
                        setFeedback({ type: 'success', text: `Copied ${m.accountNumber}` });
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                  </label>
                ))}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold">Transaction Reference / TID (optional)</label>
              <Input value={payTxRef} onChange={(e) => setPayTxRef(e.target.value)} placeholder="e.g. TID 1234567890" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Note (optional)</label>
              <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="e.g. Sent from 0300..." />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPayModalMs(null)}>Cancel</Button>
              <Button type="submit" variant="success" disabled={busy || workerPayMethods.length === 0}>
                Payment Sent
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Worker Report Payment Not Received Dialog */}
      <Dialog open={Boolean(notReceivedPayment)} onOpenChange={(o) => !o && setNotReceivedPayment(null)}>
        <DialogContent title="Report Payment Not Received">
          <form onSubmit={handleReportNotReceived} className="space-y-4 text-sm">
            <p className="text-slate-600">Describe why you could not confirm this payment in your wallet.</p>
            <Textarea
              value={notReceivedReason}
              onChange={(e) => setNotReceivedReason(e.target.value)}
              minLength={3}
              required
              placeholder="e.g. Checked JazzCash balance and SMS, no transfer received."
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setNotReceivedPayment(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={busy}>Report Not Received</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Worker Submit Work Dialog */}
      <Dialog open={Boolean(submitModalMs)} onOpenChange={(o) => !o && setSubmitModalMs(null)}>
        <DialogContent title={`Submit Work: ${submitModalMs?.title || ''}`}>
          <form onSubmit={handleSubmitWork} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-semibold">Completion Notes</label>
              <Textarea value={workNotes} onChange={(e) => setWorkNotes(e.target.value)} required placeholder="Describe completed work cleanly..." />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Photo URLs (optional, one per line)</label>
              <Textarea value={workPhotosText} onChange={(e) => setWorkPhotosText(e.target.value)} placeholder="https://..." />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSubmitModalMs(null)}>Cancel</Button>
              <Button type="submit" variant="accent" disabled={busy}>Submit Completed Work</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Customer Approve Dialog */}
      <Dialog open={Boolean(approveModalMs)} onOpenChange={(o) => !o && setApproveModalMs(null)}>
        <DialogContent title="Approve Completed Work?">
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              Approving <strong>{approveModalMs?.title}</strong> ({formatPkr(approveModalMs?.amountPkr)}) marks this milestone work complete. You will then pay the worker directly via JazzCash, Easypaisa, or bank transfer.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveModalMs(null)}>Cancel</Button>
              <Button variant="success" disabled={busy} onClick={handleApproveWork}>Approve Completed Work</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Customer Revision Dialog */}
      <Dialog open={Boolean(revisionModalMs)} onOpenChange={(o) => !o && setRevisionModalMs(null)}>
        <DialogContent title={`Request Changes: ${revisionModalMs?.title || ''}`}>
          <form onSubmit={handleRevision} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-semibold">What Needs Fixing?</label>
              <Textarea value={revExplanation} onChange={(e) => setRevExplanation(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Exact Required Corrections</label>
              <Textarea value={revCorrections} onChange={(e) => setRevCorrections(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRevisionModalMs(null)}>Cancel</Button>
              <Button type="submit" variant="accent" disabled={busy}>Send Revision Request</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dispute Dialog */}
      <Dialog open={Boolean(disputeModalMs)} onOpenChange={(o) => !o && setDisputeModalMs(null)}>
        <DialogContent title="Report a Problem (Open Dispute)">
          <form onSubmit={handleDispute} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-semibold">Reason</label>
              <Select value={disputeType} onChange={(e) => setDisputeType(e.target.value)}>
                <option value="JOB_COMPLETION">Work Quality / Completion Issue</option>
                <option value="PAYMENT">Payment Disagreement</option>
                <option value="WORKER_CONDUCT">Worker Conduct</option>
                <option value="CUSTOMER_CONDUCT">Customer Conduct</option>
                <option value="CONTRACT_DISAGREEMENT">Contract Disagreement</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Describe the Problem</label>
              <Textarea value={disputeSummary} onChange={(e) => setDisputeSummary(e.target.value)} minLength={10} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDisputeModalMs(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={busy}>Open Dispute</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
