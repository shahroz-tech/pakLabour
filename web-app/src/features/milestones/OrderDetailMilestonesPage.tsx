import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CreditCard, MessageSquare, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { commsService, ordersService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';
import type { ProjectMilestone } from '@/types/api';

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
  const [disputeType, setDisputeType] = useState('QUALITY_ISSUE');
  const [disputeSummary, setDisputeSummary] = useState('');

  const { data: order, isLoading, isError, error } = useQuery({
    queryKey: ['order-detail', orderId],
    queryFn: () => ordersService.getOrderDetail(orderId),
    enabled: Boolean(orderId)
  });

  if (isLoading) return <LoadingState label="Loading project & milestones..." />;
  if (isError || !order) {
    return <FeedbackBanner type="error" message={getApiErrorMessage(error, 'Order not found')} />;
  }

  const isCustomer = Boolean(user && order.customer?.user?.id === user.id);
  const isWorker = Boolean(user && order.worker?.user?.id === user.id);

  const totalAgreed = Number(order.agreedAmountPkr) || 0;
  const fundedTotal = order.milestones
    .filter((m) => !['DRAFT', 'AWAITING_FUNDING', 'PAYMENT_PROCESSING', 'CANCELLED', 'REFUNDED'].includes(m.status))
    .reduce((acc, m) => acc + Number(m.amountPkr), 0);
  const releasedTotal = order.milestones
    .filter((m) => m.status === 'PAYMENT_RELEASED')
    .reduce((acc, m) => acc + Number(m.amountPkr), 0);
  const progressPct = totalAgreed > 0 ? Math.min(100, Math.round((releasedTotal / totalAgreed) * 100)) : 0;

  const refreshOrder = () => qc.invalidateQueries({ queryKey: ['order-detail', order.id] });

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
      setFeedback({ type: 'success', text: 'Work approved and worker earnings updated in the ledger.' });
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
      setFeedback({ type: 'success', text: 'Dispute opened cleanly. Payment release is paused until Admin review.' });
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
          <p className="text-xs font-bold text-slate-500">Funded</p>
          <p className="mt-1 text-xl font-extrabold text-sky-700">{formatPkr(fundedTotal)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Approved &amp; Released</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{formatPkr(releasedTotal)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Remaining</p>
          <p className="mt-1 text-xl font-extrabold text-amber-600">{formatPkr(Math.max(0, totalAgreed - releasedTotal))}</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="mb-1.5 flex justify-between text-xs font-bold text-slate-700">
            <span>Overall Project Completion</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-emerald-600 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-xl font-extrabold text-slate-900">Project Milestones ({order.milestones.length})</h2>
        {order.milestones.map((ms) => (
          <Card key={ms.id}>
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{ms.sequenceNumber}. {ms.title}</h3>
                    <StatusBadge status={ms.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{ms.description}</p>
                </div>
                <p className="text-xl font-extrabold text-navy">{formatPkr(ms.amountPkr)}</p>
              </div>

              {isWorker && ms.status === 'AWAITING_FUNDING' && (
                <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Wait until the customer funds this milestone before starting site work.</span>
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

              <div className="flex flex-wrap gap-2.5 pt-1">
                {isCustomer && ms.status === 'AWAITING_FUNDING' && (
                  <Button
                    variant="accent"
                    onClick={() =>
                      navigate(`/payments/milestone/${ms.id}`, {
                        state: {
                          orderId: order.id,
                          orderRef: order.orderRef,
                          orderTitle: order.job?.title || 'Construction Order',
                          milestoneTitle: ms.title,
                          amountPkr: Number(ms.amountPkr)
                        }
                      })
                    }
                  >
                    <CreditCard className="h-4 w-4" /> Fund Milestone ({formatPkr(ms.amountPkr)})
                  </Button>
                )}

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
            </CardContent>
          </Card>
        ))}
      </div>

      {order.payments && order.payments.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Payment Receipts</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {order.payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <span>{p.method} · {p.receiptNumber || p.id}</span>
                <div className="flex items-center gap-2">
                  <strong>{formatPkr(p.amountPkr)}</strong>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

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
              Approving <strong>{approveModalMs?.title}</strong> ({formatPkr(approveModalMs?.amountPkr)}) releases
              the milestone earnings (minus 5% platform fee) into the worker&apos;s withdrawable ledger.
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
                <option value="QUALITY_ISSUE">Work Quality Issue</option>
                <option value="NON_DELIVERY">Work Not Started / Delayed</option>
                <option value="PAYMENT_ISSUE">Payment / Price Disagreement</option>
                <option value="BEHAVIOR_MISCONDUCT">Unprofessional Conduct</option>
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
