import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, MapPin, ShieldCheck, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr } from '@/lib/utils';
import { marketplaceService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function WorkerProfilePage() {
  const { id = '' } = useParams();
  const user = useAuthStore((s) => s.user);
  const [savedNotice, setSavedNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data: worker, isLoading, isError, error } = useQuery({
    queryKey: ['worker-profile', id],
    queryFn: () => marketplaceService.getWorkerProfile(id),
    enabled: Boolean(id)
  });

  const handleSave = async () => {
    if (!worker) return;
    try {
      const res = await marketplaceService.toggleSaveWorker(worker.id);
      setSavedNotice({
        type: 'success',
        text: res.saved ? 'Worker saved to your shortlist.' : 'Worker removed from saved list.'
      });
    } catch (err) {
      setSavedNotice({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  if (isLoading) return <LoadingState label="Loading worker profile..." />;
  if (isError || !worker) return <div className="mx-auto max-w-4xl p-6"><FeedbackBanner type="error" message={getApiErrorMessage(error, 'Worker not found')} /></div>;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      {savedNotice && <FeedbackBanner type={savedNotice.type} message={savedNotice.text} />}

      <Card>
        <CardContent className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold text-slate-900">{worker.user.fullName}</h1>
              <StatusBadge status={worker.verificationStatus} />
              <StatusBadge status={worker.availability} />
            </div>
            <p className="text-base font-semibold text-slate-700">
              {worker.headline || 'Skilled Construction Worker'}
            </p>
            <div className="flex flex-wrap gap-4 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" /> {worker.user.city || 'Pakistan'}
                {worker.serviceRadiusKm ? ` (${worker.serviceRadiusKm} km service radius)` : ''}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <Star className="h-4 w-4 text-amber-500" />
                {Number(worker.averageRating).toFixed(1)} ({worker.totalReviews} reviews)
              </span>
              <span>{worker.experienceYears} years experience</span>
              <span>{worker.completedJobsCount} completed jobs</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {user && (
              <Button variant="outline" onClick={handleSave}>
                <Bookmark className="h-4 w-4" /> Save Worker
              </Button>
            )}
            <Button asChild variant="accent">
              <Link to="/customer/post-job">Invite to Job / Post Job</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-6 md:col-span-2">
          <Card>
            <CardHeader><CardTitle>About &amp; Experience</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm leading-relaxed text-slate-700">
              <p>{worker.bio || 'No detailed biography added yet.'}</p>
              {worker.hourlyRatePkr && (
                <p className="font-bold text-navy">Indicative Rate: {formatPkr(worker.hourlyRatePkr)} / hour</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Portfolio Photos</CardTitle></CardHeader>
            <CardContent>
              {worker.portfolioUrls && worker.portfolioUrls.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {worker.portfolioUrls.map((url, idx) => (
                    <a
                      key={url + idx}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="block overflow-hidden rounded-lg border border-slate-200"
                    >
                      <img src={url} alt={`Work portfolio ${idx + 1}`} className="h-36 w-full object-cover" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No portfolio photographs uploaded yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Verified Customer Reviews</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {worker.reviews && worker.reviews.length > 0 ? (
                worker.reviews.map((rev) => (
                  <div key={rev.id} className="border-b border-slate-100 pb-3 last:border-b-0">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-900">{rev.author?.fullName || 'Customer'}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                        <Star className="h-4 w-4" /> {rev.rating}/5
                      </span>
                    </div>
                    {rev.comment && <p className="mt-1 text-sm text-slate-700">{rev.comment}</p>}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">No reviews yet.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Verified Skills</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {worker.skills && worker.skills.length > 0 ? (
                worker.skills.map((s) => (
                  <span key={s.skill.id} className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">
                    {s.skill.name}
                  </span>
                ))
              ) : (
                <p className="text-sm text-slate-500">No skills listed yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-3 p-5 text-sm text-slate-700">
              <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold text-slate-900">Trust &amp; Privacy</p>
                <p className="mt-1 text-xs leading-relaxed">
                  Private phone numbers and residential addresses are hidden. Always message and fund milestones inside
                  Pak-Labour for protection.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
