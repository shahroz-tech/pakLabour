import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Hammer } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { commsService, marketplaceService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">About Pak-Labour</h1>
      <p className="text-base leading-relaxed text-slate-700">
        Pak-Labour is Pakistan&apos;s digital construction labour marketplace built to help homeowners, builders, and
        site managers hire qualified masons, electricians, plumbers, painters, carpenters, tile installers, and
        welders with clear milestone accountability.
      </p>
      <Card>
        <CardHeader><CardTitle>One Platform Across Web, Android/iOS &amp; Operations</CardTitle></CardHeader>
        <CardContent className="text-sm leading-relaxed text-slate-700">
          Every job, bid, milestone, message, and payment record stays synchronized in real time between the mobile app,
          this web portal, and the Pak-Labour dispute &amp; verification desk.
        </CardContent>
      </Card>
    </div>
  );
}

export function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">How Pak-Labour Works</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>For Customers</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-700">
            <p>1. Post a Job with photos, city, area, and budget in PKR.</p>
            <p>2. Review worker proposals and compare milestone breakdowns.</p>
            <p>3. Accept a bid and fund only the active milestone via Easypaisa or JazzCash.</p>
            <p>4. Inspect submitted work before approving payment release.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>For Workers</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-700">
            <p>1. Complete your worker profile, skills, and CNIC verification.</p>
            <p>2. Search open jobs near your city and send a clear milestone-based price.</p>
            <p>3. Begin work once a milestone is marked Funded.</p>
            <p>4. Submit completion photos/notes and withdraw approved PKR earnings.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function CategoriesPage() {
  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['all-categories'],
    queryFn: marketplaceService.getCategories
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Construction Categories</h1>
      <p className="mt-1 text-sm text-slate-600">Browse skilled labour trades across Pakistan.</p>
      {isLoading ? (
        <LoadingState />
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <Card key={cat.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <Hammer className="h-5 w-5 text-amber-600" />
                    <h3 className="text-lg font-bold text-slate-900">{cat.name}</h3>
                  </div>
                  {cat.description && <p className="mt-2 text-sm text-slate-600">{cat.description}</p>}
                </div>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm" className="flex-1">
                    <Link to={`/workers?search=${encodeURIComponent(cat.name)}`}>Workers</Link>
                  </Button>
                  <Button asChild size="sm" className="flex-1">
                    <Link to={`/jobs?categoryId=${cat.id}`}>Jobs</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function FaqHelpPage() {
  const faqs = [
    {
      q: 'Why does Pak-Labour split work into milestones instead of full upfront payment?',
      a: 'Breaking construction work into stages (such as Foundation, Brickwork, and Finishing) protects both homeowners and workers. Workers start each stage after it is funded, and funds release stage-by-stage after inspection.'
    },
    {
      q: 'Can I switch between Customer and Worker on the same account?',
      a: 'Yes. Open Profile & Settings or click Switch Mode in the top header to use the same account for posting jobs or applying for work.'
    },
    {
      q: 'Which payment methods are supported?',
      a: 'Pak-Labour uses server-verified Easypaisa and JazzCash payments in PKR, subject to merchant gateway configuration.'
    },
    {
      q: 'What happens if work needs changes or there is a disagreement?',
      a: 'Customers can request revisions on submitted work. If the issue cannot be resolved, either party can raise an Admin-reviewed dispute before milestone earnings are released.'
    }
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Help Center &amp; Frequently Asked Questions</h1>
      {faqs.map((item) => (
        <Card key={item.q}>
          <CardContent className="p-5">
            <h3 className="font-bold text-slate-900">{item.q}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.a}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ContactPage() {
  const user = useAuthStore((s) => s.user);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setStatus({ type: 'error', text: 'Please sign in first to submit a support ticket.' });
      return;
    }
    setSending(true);
    setStatus(null);
    try {
      const ticket = await commsService.submitSupportTicket({
        category: 'GENERAL',
        subject,
        message
      });
      setStatus({ type: 'success', text: `Support ticket ${ticket.ticketNumber} submitted.` });
      setSubject('');
      setMessage('');
    } catch (err) {
      setStatus({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Contact Pak-Labour Support</h1>
      {status && <FeedbackBanner type={status.type} message={status.text} />}
      <Card>
        <CardContent className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-800">Subject</label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} required placeholder="e.g., Question about milestone verification" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-800">Message</label>
              <Textarea value={message} onChange={(e) => setMessage(e.target.value)} required placeholder="Describe how our team can help..." />
            </div>
            <Button type="submit" disabled={sending}>
              {sending ? 'Sending...' : 'Send Support Message'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Terms &amp; Conditions</h1>
      <Card>
        <CardContent className="space-y-3 p-6 text-sm leading-relaxed text-slate-700">
          <p>
            Pak-Labour operates as a marketplace connecting Customers and independent Construction Workers in Pakistan.
            Milestone funding and platform ledger payouts are recorded strictly inside Pak-Labour&apos;s backend ledger and
            verified through authorized payment gateway callbacks.
          </p>
          <p>
            Users must provide accurate information, respect agreed milestone scopes, and resolve disputes through the
            platform dispute workflow rather than circumventing order records.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Privacy Policy</h1>
      <Card>
        <CardContent className="space-y-3 p-6 text-sm leading-relaxed text-slate-700">
          <p>
            Private street addresses, phone numbers, and verification documents (such as CNIC masks) are never shown on
            public search cards. Location searches display only city, neighbourhood area, and approximate distance.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
