import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { ordersService } from '@/services/apiServices';

export function SubmitReviewPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await ordersService.submitReview(orderId, { rating, comment: comment.trim() });
      navigate(`/orders/${orderId}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardHeader><CardTitle>Review Completed Work</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <FeedbackBanner type="error" message={error} />}
            <div>
              <label className="mb-2 block text-sm font-semibold">Star Rating</label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`${n} stars`}
                    className={`rounded-lg border p-2.5 ${rating >= n ? 'border-amber-500 bg-amber-50 text-amber-600' : 'border-slate-200 text-slate-400'}`}
                  >
                    <Star className="h-6 w-6 fill-current" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Your Review Comment</label>
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} minLength={3} required placeholder="Share quality, punctuality, and work cleanliness..." />
            </div>
            <Button type="submit" variant="accent" disabled={busy}>
              {busy ? 'Submitting...' : 'Submit Review'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
