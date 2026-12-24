import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { marketplaceService, ordersService } from '@/services/apiServices';

interface MilestoneRow {
  title: string;
  description: string;
  amountPkr: string;
}

export function SubmitProposalPage() {
  const { jobId = '' } = useParams();
  const navigate = useNavigate();

  const { data: job, isLoading } = useQuery({
    queryKey: ['propose-job', jobId],
    queryFn: () => marketplaceService.getJobDetail(jobId),
    enabled: Boolean(jobId)
  });

  const [totalPrice, setTotalPrice] = useState('');
  const [days, setDays] = useState('10');
  const [message, setMessage] = useState('');
  const [experience, setExperience] = useState('');
  const [milestones, setMilestones] = useState<MilestoneRow[]>([
    { title: 'Complete Work Stage 1', description: 'Initial work & material preparation', amountPkr: '' }
  ]);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const initializedRef = useRef(false);

  useEffect(() => {
    if (job && !initializedRef.current) {
      initializedRef.current = true;
      const budget = String(Number(job.budgetPkr) || 0);
      setTotalPrice(budget);
      setMilestones([{ title: 'Complete Project Work', description: 'Work completed cleanly per agreement', amountPkr: budget }]);
    }
  }, [job]);

  const milestoneSum = milestones.reduce((acc, m) => acc + (Number(m.amountPkr) || 0), 0);
  const proposedNum = Number(totalPrice) || 0;
  const totalsMatch = proposedNum > 0 && Math.abs(milestoneSum - proposedNum) < 0.01;

  const updateRow = (idx: number, field: keyof MilestoneRow, value: string) => {
    setMilestones((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const handleOpenConfirm = () => {
    setError(null);
    if (proposedNum <= 0 || Number(days) <= 0) {
      setError('Enter a valid total price in PKR and estimated days.');
      return;
    }
    if (milestones.some((m) => m.title.trim().length < 2 || m.description.trim().length < 3 || Number(m.amountPkr) <= 0)) {
      setError('Each milestone needs a title, short description, and positive PKR amount.');
      return;
    }
    if (!totalsMatch) {
      setError(`Your milestones (${formatPkr(milestoneSum)}) must add up exactly to your total price (${formatPkr(proposedNum)}).`);
      return;
    }
    setConfirmOpen(true);
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await ordersService.submitBid(jobId, {
        proposedAmountPkr: proposedNum,
        estimatedDurationDays: Number(days),
        message: message.trim() || undefined,
        relevantExperience: experience.trim() || undefined,
        proposedMilestones: milestones.map((m) => ({
          title: m.title.trim(),
          description: m.description.trim(),
          amountPkr: Number(m.amountPkr)
        }))
      });
      setConfirmOpen(false);
      navigate('/worker/bids');
    } catch (err) {
      setError(getApiErrorMessage(err));
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <LoadingState label="Loading job details..." />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Send Your Price &amp; Milestone Plan</h1>
        {job && (
          <p className="mt-1 text-sm text-slate-600">
            Job: <strong>{job.title}</strong> · Customer Budget: <strong>{formatPkr(job.budgetPkr)}</strong>
          </p>
        )}
      </div>

      {error && <FeedbackBanner type="error" message={error} />}

      <Card>
        <CardHeader><CardTitle>1. Total Price &amp; Timeline</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold">Your Total Price (PKR)</label>
              <Input type="number" value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Days Needed to Finish</label>
              <Input type="number" value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold">Short Message to Customer</label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Example: I have 8 years experience in masonry and can start tomorrow." />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold">Relevant Experience (Optional)</label>
            <Input value={experience} onChange={(e) => setExperience(e.target.value)} placeholder="Example: Completed 20+ house tile & marble projects in Lahore" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>2. Break Price Into Milestones</CardTitle>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMilestones((p) => [...p, { title: '', description: '', amountPkr: '' }])}
          >
            <Plus className="h-4 w-4" /> Add Milestone
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {milestones.map((row, idx) => (
            <div key={idx} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Milestone {idx + 1}</span>
                {milestones.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setMilestones((p) => p.filter((_, i) => i !== idx))}
                    className="inline-flex items-center gap-1 text-xs font-bold text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    value={row.title}
                    onChange={(e) => updateRow(idx, 'title', e.target.value)}
                    placeholder="Stage title (e.g. Foundation)"
                  />
                </div>
                <div>
                  <Input
                    type="number"
                    value={row.amountPkr}
                    onChange={(e) => updateRow(idx, 'amountPkr', e.target.value)}
                    placeholder="Amount PKR"
                  />
                </div>
              </div>
              <Input
                value={row.description}
                onChange={(e) => updateRow(idx, 'description', e.target.value)}
                placeholder="What work will be finished in this milestone?"
              />
            </div>
          ))}

          <div
            className={`rounded-lg p-3 text-sm font-bold ${
              totalsMatch ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
            }`}
          >
            Milestone Total: {formatPkr(milestoneSum)} / Your Total Price: {formatPkr(proposedNum)}
          </div>

          <Button type="button" variant="accent" className="w-full" onClick={handleOpenConfirm}>
            Send Your Price
          </Button>
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent title="Send Your Price?">
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              You are offering to finish this job for <strong>{formatPkr(proposedNum)}</strong> in{' '}
              <strong>{days} day(s)</strong> across <strong>{milestones.length} milestone(s)</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>Cancel</Button>
              <Button variant="accent" disabled={submitting} onClick={handleSubmit}>
                {submitting ? 'Sending...' : 'Confirm & Send Price'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
