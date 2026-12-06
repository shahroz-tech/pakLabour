import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { ordersService } from '@/services/apiServices';
import type { BidProposal } from '@/types/api';

export function JobBidsComparisonPage() {
  const { jobId = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirmBid, setConfirmBid] = useState<BidProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: bids = [], isLoading, isError, error: loadErr } = useQuery({
    queryKey: ['job-bids', jobId],
    queryFn: () => ordersService.getJobBids(jobId),
    enabled: Boolean(jobId)
  });

  const handleAccept = async () => {
    if (!confirmBid) return;
    setBusy(true);
    setError(null);
    try {
      const order = await ordersService.acceptBid(confirmBid.id);
      setConfirmBid(null);
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (bidId: string) => {
    setBusy(true);
    setError(null);
    try {
      await ordersService.rejectBid(bidId);
      await qc.invalidateQueries({ queryKey: ['job-bids', jobId] });
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <LoadingState label="Loading worker proposals..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Compare Worker Prices &amp; Milestones</h1>
        <p className="text-sm text-slate-600">Compare prices, ratings, and milestone schedules before hiring.</p>
      </div>

      {isError && <FeedbackBanner type="error" message={getApiErrorMessage(loadErr)} />}
      {error && <FeedbackBanner type="error" message={error} />}

      {bids.length === 0 ? (
        <EmptyState title="No bids received yet" description="Nearby workers matching your job skills will send their prices soon." />
      ) : (
        <div className="space-y-4">
          {bids.map((bid) => (
            <Card key={bid.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/workers/${bid.workerId}`} className="text-lg font-bold text-navy hover:underline">
                        {bid.worker?.user.fullName || 'Worker'}
                      </Link>
                      {bid.worker && <StatusBadge status={bid.worker.verificationStatus} />}
                      <StatusBadge status={bid.status} />
                    </div>
                    <p className="mt-1 inline-flex items-center gap-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                        <Star className="h-3.5 w-3.5 text-amber-500" />
                        {Number(bid.worker?.averageRating ?? 0).toFixed(1)} ({bid.worker?.totalReviews ?? 0})
                      </span>
                      <span>{bid.worker?.experienceYears ?? 0} yrs exp</span>
                      <span>Est. {bid.estimatedDurationDays} days</span>
                    </p>
                  </div>
                  <p className="text-xl font-extrabold text-slate-900">{formatPkr(bid.proposedAmountPkr)}</p>
                </div>

                {bid.message && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{bid.message}</p>}

                {bid.proposedMilestones.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="mb-2 text-xs font-bold uppercase text-slate-500">Proposed Milestones</p>
                    <div className="space-y-1.5 text-sm">
                      {bid.proposedMilestones.map((ms, i) => (
                        <div key={ms.id || i} className="flex justify-between gap-2">
                          <span>{i + 1}. {ms.title}</span>
                          <span className="font-bold">{formatPkr(ms.amountPkr)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {bid.status === 'PENDING' && (
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="accent" disabled={busy} onClick={() => setConfirmBid(bid)}>
                      Accept &amp; Create Order
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => handleReject(bid.id)}>
                      Decline Bid
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(confirmBid)} onOpenChange={(o) => !o && setConfirmBid(null)}>
        <DialogContent title={`Hire ${confirmBid?.worker?.user.fullName || 'Worker'}?`}>
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              Total agreed project price: <strong>{formatPkr(confirmBid?.proposedAmountPkr)}</strong> across{' '}
              <strong>{Math.max(1, confirmBid?.proposedMilestones.length ?? 1)}</strong> milestone(s). Other pending
              bids on this job will be declined automatically.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmBid(null)}>Cancel</Button>
              <Button variant="accent" disabled={busy} onClick={handleAccept}>
                {busy ? 'Creating Order...' : 'Confirm & Create Order'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
