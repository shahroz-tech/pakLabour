import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { ordersService } from '@/services/apiServices';

export function WorkerBidsPage() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const { data: bids = [], isLoading } = useQuery({ queryKey: ['my-bids'], queryFn: ordersService.getMyBids });

  const handleWithdraw = async (bidId: string) => {
    setMsg(null);
    try {
      await ordersService.withdrawBid(bidId);
      await qc.invalidateQueries({ queryKey: ['my-bids'] });
      setMsg({ type: 'success', text: 'Proposal withdrawn.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  if (isLoading) return <LoadingState label="Loading your proposals..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Sent Prices &amp; Proposals</h1>
          <p className="text-sm text-slate-600">Track customer responses on your submitted construction bids.</p>
        </div>
        <Button asChild variant="accent"><Link to="/jobs">Find More Jobs</Link></Button>
      </div>

      {msg && <FeedbackBanner type={msg.type} message={msg.text} />}

      {bids.length === 0 ? (
        <EmptyState title="No bids sent yet" description="Browse open construction jobs near your city and send your price." />
      ) : (
        <div className="space-y-3">
          {bids.map((bid) => (
            <Card key={bid.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/jobs/${bid.jobId}`} className="font-bold text-navy hover:underline">
                      {bid.job?.title || 'Construction Job'}
                    </Link>
                    <StatusBadge status={bid.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Your Price: <strong>{formatPkr(bid.proposedAmountPkr)}</strong> · {bid.estimatedDurationDays} days ·{' '}
                    {bid.proposedMilestones.length} milestone(s)
                  </p>
                </div>
                {bid.status === 'PENDING' && (
                  <Button size="sm" variant="outline" onClick={() => handleWithdraw(bid.id)}>
                    Withdraw Price
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
