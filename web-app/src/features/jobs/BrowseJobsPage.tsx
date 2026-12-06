import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Navigation, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr, PAKISTANI_CITIES } from '@/lib/utils';
import { marketplaceService } from '@/services/apiServices';

export function BrowseJobsPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const [categoryId, setCategoryId] = useState(params.get('categoryId') || '');
  const [city, setCity] = useState(params.get('city') || '');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoInfo, setGeoInfo] = useState<string | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['job-filter-categories'],
    queryFn: marketplaceService.getCategories
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['browse-jobs', search, categoryId, city, minBudget, maxBudget, sortBy, coords],
    queryFn: () =>
      marketplaceService.searchJobs({
        search: search.trim() || undefined,
        categoryId: categoryId || undefined,
        city: city || undefined,
        minBudget: minBudget || undefined,
        maxBudget: maxBudget || undefined,
        sortBy,
        lat: coords?.lat,
        lng: coords?.lng
      })
  });

  const handleNearby = () => {
    setGeoInfo(null);
    if (!navigator.geolocation) {
      setGeoInfo('Location unavailable in this browser. Filter by city manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoInfo('Showing jobs within 50 km of your browser location.');
      },
      () => setGeoInfo('Location access declined. Select a city from the dropdown.')
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900">Find Construction Jobs</h1>
          <p className="mt-1 text-sm text-slate-600">Browse real customer projects and send your price with milestones.</p>
        </div>
        <Button asChild variant="accent">
          <Link to="/customer/post-job">Post a Job</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-12">
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Keyword: tile, wiring, plaster..." className="pl-9" />
          </div>
          <div className="sm:col-span-3">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-3">
            <Select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">All Cities</option>
              {PAKISTANI_CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" className="w-full" onClick={handleNearby}>
              <Navigation className="h-4 w-4" /> Nearby
            </Button>
          </div>
          <div className="sm:col-span-3">
            <Input type="number" value={minBudget} onChange={(e) => setMinBudget(e.target.value)} placeholder="Min Budget (PKR)" />
          </div>
          <div className="sm:col-span-3">
            <Input type="number" value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} placeholder="Max Budget (PKR)" />
          </div>
          <div className="sm:col-span-3">
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">Sort: Newest First</option>
              <option value="budget_high">Sort: Highest Budget</option>
              <option value="budget_low">Sort: Lowest Budget</option>
            </Select>
          </div>
          {geoInfo && <p className="sm:col-span-12 text-xs font-medium text-slate-600">{geoInfo}</p>}
        </CardContent>
      </Card>

      {isLoading && <LoadingState label="Loading construction jobs..." />}
      {isError && <FeedbackBanner type="error" message={getApiErrorMessage(error)} onRetry={() => refetch()} />}

      {!isLoading && !isError && (data?.jobs.length ?? 0) === 0 && (
        <EmptyState
          title="No matching open jobs"
          description="Try broadening your city, budget, or category filters."
        />
      )}

      <div className="space-y-4">
        {data?.jobs.map((job) => (
          <Card key={job.id}>
            <CardContent className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/jobs/${job.id}`} className="text-lg font-bold text-navy hover:underline">
                    {job.title}
                  </Link>
                  <StatusBadge status={job.status} />
                  {job.category && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                      {job.category.name}
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-sm text-slate-700">{job.description}</p>
                <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {job.city}{job.area ? `, ${job.area}` : ''}
                    {job.distanceKm != null ? ` · ${job.distanceKm} km away` : ''}
                  </span>
                  <span>Workers needed: {job.workersNeeded}</span>
                  <span>Proposals: {job._count?.bids ?? 0}</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-start gap-2 md:items-end">
                <p className="text-lg font-extrabold text-slate-900">{formatPkr(job.budgetPkr)}</p>
                <Button asChild variant="accent" size="sm">
                  <Link to={`/jobs/${job.id}`}>View Details / Send Your Price</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
