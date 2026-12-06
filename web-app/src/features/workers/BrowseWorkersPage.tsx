import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Navigation, Search, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr, PAKISTANI_CITIES } from '@/lib/utils';
import { marketplaceService } from '@/services/apiServices';

export function BrowseWorkersPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const [city, setCity] = useState(params.get('city') || '');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'relevance' | 'rating' | 'price' | 'distance'>('relevance');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['workers-search', search, city, verifiedOnly, sortBy, coords],
    queryFn: () =>
      marketplaceService.searchWorkers({
        search: search.trim() || undefined,
        city: city || undefined,
        verifiedOnly: verifiedOnly ? true : undefined,
        sortBy,
        lat: coords?.lat,
        lng: coords?.lng
      })
  });

  const handleUseLocation = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage('Location is not supported on this browser. Select your city manually above.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('distance');
        setGeoMessage('Showing workers sorted by distance from your location.');
      },
      () => {
        setGeoMessage('Location permission denied. You can select your city manually.');
      }
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900">Find Construction Workers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Filter by skill, city, verification, or distance across Pakistan. Private street addresses are kept hidden.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-12">
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mason, Plumber, Electrician..."
              className="pl-9"
            />
          </div>
          <div className="sm:col-span-3">
            <Select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">All Cities</option>
              {PAKISTANI_CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-3">
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
              <option value="relevance">Sort: Most Relevant</option>
              <option value="rating">Sort: Highest Rating</option>
              <option value="price">Sort: Lowest Hourly Rate</option>
              <option value="distance">Sort: Nearest First</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" className="w-full" onClick={handleUseLocation}>
              <Navigation className="h-4 w-4" /> Nearby
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-12">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Show CNIC Verified Workers Only
            </label>
            {geoMessage && <span className="text-xs font-medium text-slate-600">{geoMessage}</span>}
          </div>
        </CardContent>
      </Card>

      {isLoading && <LoadingState label="Searching workers..." />}
      {isError && <FeedbackBanner type="error" message={getApiErrorMessage(error)} onRetry={() => refetch()} />}

      {!isLoading && !isError && (data?.workers.length ?? 0) === 0 && (
        <EmptyState
          title="No matching workers found"
          description="Try clearing your city or keyword filters, or post a job so local workers can send you their prices."
          action={
            <Button asChild variant="accent">
              <Link to="/customer/post-job">Post a Job</Link>
            </Button>
          }
        />
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data?.workers.map((worker) => (
          <Card key={worker.id} className="flex flex-col justify-between">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{worker.user.fullName}</h3>
                  <p className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5" />
                    {worker.user.city || 'Pakistan'}
                    {worker.distanceKm != null ? ` · ${worker.distanceKm} km away` : ''}
                  </p>
                </div>
                <StatusBadge status={worker.verificationStatus} />
              </div>

              <p className="mt-2.5 text-sm font-medium text-slate-700">
                {worker.headline || 'Skilled Construction Worker'}
              </p>

              {worker.skills && worker.skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {worker.skills.slice(0, 4).map((s) => (
                    <span
                      key={s.skill.id}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
                    >
                      {s.skill.name}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Star className="h-4 w-4 text-amber-500" />
                  {Number(worker.averageRating).toFixed(1)} ({worker.totalReviews})
                </span>
                <span>{worker.experienceYears} yrs exp · {worker.completedJobsCount} jobs</span>
              </div>

              {worker.hourlyRatePkr && (
                <p className="mt-1.5 text-xs font-bold text-navy">
                  Indicative Rate: {formatPkr(worker.hourlyRatePkr)} / hr
                </p>
              )}

              <Button asChild className="mt-4 w-full">
                <Link to={`/workers/${worker.id}`}>View Profile</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
