import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  Hammer,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  Wallet
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { formatPkr, PAKISTANI_CITIES } from '@/lib/utils';
import { marketplaceService } from '@/services/apiServices';

export function LandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');

  const { data: categories = [] } = useQuery({
    queryKey: ['public-categories'],
    queryFn: marketplaceService.getCategories
  });

  const { data: recData } = useQuery({
    queryKey: ['public-featured-workers'],
    queryFn: () => marketplaceService.getRecommendedWorkers()
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (city) qs.set('city', city);
    navigate(`/workers?${qs.toString()}`);
  };

  return (
    <div>
      {/* 1. Hero & Search */}
      <section className="bg-navy px-4 py-14 text-white sm:px-6 lg:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-500/20 px-3.5 py-1 text-xs font-bold text-amber-300">
              <Hammer className="h-4 w-4" /> Pakistan Construction Labour Marketplace
            </span>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">{t('tagline')}</h1>
            <p className="mt-4 text-base leading-relaxed text-slate-200 sm:text-lg">{t('heroSubtitle')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild variant="accent" size="lg">
                <Link to="/workers">{t('findWorkers')}</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="border-slate-500 bg-white/10 text-white hover:bg-white/20">
                <Link to="/jobs">{t('findJobs')}</Link>
              </Button>
            </div>
          </div>

          <form
            onSubmit={handleSearch}
            className="mt-9 grid gap-3 rounded-xl bg-white p-3 text-slate-900 shadow-lg sm:grid-cols-12"
          >
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Mason, Electrician, Plumber, Painter..."
                className="pl-10"
              />
            </div>
            <div className="sm:col-span-4">
              <Select value={city} onChange={(e) => setCity(e.target.value)}>
                <option value="">All Cities in Pakistan</option>
                {PAKISTANI_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="default" className="w-full">
                Search
              </Button>
            </div>
          </form>
        </div>
      </section>

      {/* 2. Construction Categories */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">Popular Construction Categories</h2>
            <p className="mt-1 text-sm text-slate-600">Select a trade to browse workers and open jobs.</p>
          </div>
          <Link to="/categories" className="text-sm font-bold text-navy hover:underline">
            View All Categories →
          </Link>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(categories.length > 0
            ? categories.slice(0, 8)
            : [
                { id: 'mason', name: 'Masonry & Brickwork', slug: 'masonry' },
                { id: 'electric', name: 'Electrical Wiring', slug: 'electrical' },
                { id: 'plumbing', name: 'Plumbing & Sanitary', slug: 'plumbing' },
                { id: 'painting', name: 'House Painting', slug: 'painting' }
              ]
          ).map((cat) => (
            <Link key={cat.id} to={`/workers?search=${encodeURIComponent(cat.name)}`}>
              <Card className="h-full transition-colors hover:border-amber-500">
                <CardContent className="flex items-center gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                    <Hammer className="h-5 w-5" />
                  </span>
                  <span className="font-bold text-slate-900">{cat.name}</span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Featured Workers (Live from Backend Only) */}
      <section className="border-y border-slate-200 bg-white px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900">Featured Construction Workers</h2>
              <p className="mt-1 text-sm text-slate-600">
                Real registered tradespeople ranked by verification, ratings, and completed projects.
              </p>
            </div>
            <Link to="/workers" className="text-sm font-bold text-navy hover:underline">
              Browse All Workers →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recData?.workers && recData.workers.length > 0 ? (
              recData.workers.slice(0, 6).map((w) => (
                <Card key={w.id}>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-slate-900">{w.user.fullName}</h3>
                        <p className="text-xs text-slate-500">
                          {w.user.city || 'Pakistan'} · {w.experienceYears} yrs experience
                        </p>
                      </div>
                      <StatusBadge status={w.verificationStatus} />
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                      {w.headline || 'Construction worker & contractor'}
                    </p>
                    <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-4 w-4 text-amber-500" />
                        {Number(w.averageRating).toFixed(1)} ({w.totalReviews} reviews)
                      </span>
                      <span>{w.completedJobsCount} completed jobs</span>
                    </div>
                    <Button asChild variant="outline" size="sm" className="mt-4 w-full">
                      <Link to={`/workers/${w.id}`}>View Worker Profile</Link>
                    </Button>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card className="md:col-span-3">
                <CardContent className="p-6 text-center text-sm text-slate-600">
                  Registered workers from your database appear here automatically once accounts are created.
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </section>

      {/* 4. How Bidding & Milestone Payments Work */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h2 className="text-center text-2xl font-extrabold text-slate-900">How Pak-Labour Milestone Projects Work</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[
            { step: '1. Post a Job', desc: 'Share your construction need, city, budget in PKR, and photos.', icon: Briefcase },
            { step: '2. Compare Prices', desc: 'Workers send prices split into clear stage-by-stage milestones.', icon: MapPin },
            { step: '3. Fund Per Stage', desc: 'Pay only for the active milestone via Easypaisa or JazzCash.', icon: Wallet },
            { step: '4. Approve Work', desc: 'Inspect finished work with photos before worker earnings release.', icon: CheckCircle2 }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.step}>
                <CardContent className="p-5">
                  <Icon className="h-7 w-7 text-amber-600" />
                  <h3 className="mt-3 text-base font-bold text-slate-900">{item.step}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{item.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* 5. Benefits for Customers & Workers */}
      <section className="border-t border-slate-200 bg-white px-4 py-12 sm:px-6">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-2">
          <Card>
            <CardContent className="p-6">
              <ShieldCheck className="h-7 w-7 text-navy" />
              <h3 className="mt-3 text-xl font-bold text-slate-900">For Customers</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                <li>• Find nearby workers with CNIC verification status and past reviews.</li>
                <li>• Compare prices and work timelines before hiring anyone.</li>
                <li>• Release milestone earnings only after inspecting submitted work.</li>
                <li>• Request revisions or raise an admin-reviewed dispute if work needs correction.</li>
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <BadgeCheck className="h-7 w-7 text-amber-600" />
              <h3 className="mt-3 text-xl font-bold text-slate-900">For Workers &amp; Contractors</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                <li>• Browse open local jobs matched to your construction skills and city.</li>
                <li>• Send your price and milestone schedule in simple language (English or اردو).</li>
                <li>• Start work only after the milestone shows Funded status.</li>
                <li>• Track pending and available PKR balance and withdraw via Easypaisa or JazzCash.</li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 6. CTA */}
      <section className="bg-navy px-4 py-12 text-center text-white sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-2xl font-extrabold sm:text-3xl">Ready to Start Your Project on Pak-Labour?</h2>
          <p className="mt-2 text-sm text-slate-300">
            Create one account to hire construction workers or apply for local jobs across Pakistan ({formatPkr(5000)} to multi-lakh projects).
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild variant="accent" size="lg">
              <Link to="/register">{t('createAccount')}</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="border-slate-500 bg-white/10 text-white hover:bg-white/20">
              <Link to="/how-it-works">{t('howItWorks')}</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
