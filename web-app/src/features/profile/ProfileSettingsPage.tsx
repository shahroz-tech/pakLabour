import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { PAKISTANI_CITIES } from '@/lib/utils';
import { applyDocumentLanguage } from '@/locales/i18n';
import { authService, directPaymentsService, marketplaceService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function ProfileSettingsPage() {
  const navigate = useNavigate();
  const { user, language, setUser, setActiveRole, setLanguage } = useAuthStore();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [city, setCity] = useState(user?.city || 'Lahore');
  const [address, setAddress] = useState(user?.address || '');

  // Worker profile fields
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [experienceYears, setExperienceYears] = useState('3');
  const [hourlyRatePkr, setHourlyRatePkr] = useState('');
  const [serviceRadiusKm, setServiceRadiusKm] = useState('25');
  const [availability, setAvailability] = useState('AVAILABLE');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [portfolioUrlsText, setPortfolioUrlsText] = useState('');

  // CNIC Verification
  const [docType, setDocType] = useState<'CNIC' | 'TRADE_CERTIFICATE' | 'CONTRACTOR_LICENSE'>('CNIC');
  const [cnicMask, setCnicMask] = useState('');
  const [cnicDocUrl, setCnicDocUrl] = useState('');

  // Worker Direct Payment Methods
  const [pmType, setPmType] = useState<'JAZZCASH' | 'EASYPAISA' | 'RAAST' | 'BANK_TRANSFER' | 'CASH'>('JAZZCASH');
  const [pmTitle, setPmTitle] = useState('');
  const [pmNumber, setPmNumber] = useState('');
  const [pmBank, setPmBank] = useState('');
  const [pmOwned, setPmOwned] = useState(false);

  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: skills = [] } = useQuery({
    queryKey: ['profile-skills'],
    queryFn: () => marketplaceService.getSkills()
  });

  const { data: paymentMethods = [], refetch: refetchPaymentMethods } = useQuery({
    queryKey: ['worker-direct-payment-methods'],
    queryFn: () => directPaymentsService.getWorkerPaymentMethods(),
    enabled: user?.activeRole === 'WORKER'
  });

  const handleSaveBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const updated = await authService.updateMe({ fullName, city, address });
      setUser(updated);
      setMsg({ type: 'success', text: 'Account profile saved.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWorkerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const portfolioUrls = portfolioUrlsText
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);
      await marketplaceService.updateMyWorkerProfile({
        headline: headline || undefined,
        bio: bio || undefined,
        experienceYears: Number(experienceYears) || 0,
        hourlyRatePkr: hourlyRatePkr ? Number(hourlyRatePkr) : undefined,
        availability,
        serviceRadiusKm: Number(serviceRadiusKm) || 25,
        portfolioUrls,
        skillIds: selectedSkills
      });
      setMsg({ type: 'success', text: 'Worker skills & professional details updated.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await marketplaceService.submitVerification({
        documentType: docType,
        documentNumberMask: cnicMask.trim(),
        documentUrls: [cnicDocUrl.trim()]
      });
      setMsg({ type: 'success', text: 'Verification submitted cleanly. Admin review is now Pending.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleAddPaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await directPaymentsService.addWorkerPaymentMethod({
        method: pmType,
        accountTitle: pmTitle.trim(),
        accountNumber: pmNumber.trim(),
        bankName: pmType === 'BANK_TRANSFER' ? pmBank.trim() : undefined,
        ownershipConfirmed: pmOwned,
        isDefault: paymentMethods.length === 0
      });
      setPmTitle('');
      setPmNumber('');
      setPmBank('');
      setPmOwned(false);
      await refetchPaymentMethods();
      setMsg({ type: 'success', text: 'Direct payment method saved.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchMode = async () => {
    if (!user) return;
    const target = user.activeRole === 'WORKER' ? 'CUSTOMER' : 'WORKER';
    await authService.switchRole(target);
    setActiveRole(target);
    navigate(target === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Profile &amp; Settings</h1>
          <p className="text-sm text-slate-600">Manage account details, Urdu/English language, and worker verification.</p>
        </div>
        <Button variant="outline" onClick={handleSwitchMode}>
          {user?.activeRole === 'WORKER' ? 'Switch to Customer Mode' : 'Switch to Worker Mode'}
        </Button>
      </div>

      {msg && <FeedbackBanner type={msg.type} message={msg.text} />}

      <Card>
        <CardHeader><CardTitle>Language &amp; Display Preferences</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant={language === 'en' ? 'default' : 'outline'}
            onClick={() => {
              setLanguage('en');
              applyDocumentLanguage('en');
            }}
          >
            English (LTR)
          </Button>
          <Button
            type="button"
            variant={language === 'ur' ? 'default' : 'outline'}
            onClick={() => {
              setLanguage('ur');
              applyDocumentLanguage('ur');
            }}
          >
            اردو (RTL)
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Personal Details</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleSaveBasic} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-semibold">Full Name</label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">City</label>
                <Select value={city} onChange={(e) => setCity(e.target.value)}>
                  {PAKISTANI_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Private Address / Street (Not Public)</label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy}>Save Personal Details</Button>
          </form>
        </CardContent>
      </Card>

      {user?.activeRole === 'WORKER' && (
        <>
          <Card>
            <CardHeader><CardTitle>Worker Skills, Pricing &amp; Portfolio</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleSaveWorkerProfile} className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Professional Title / Headline</label>
                  <Input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Senior Mason & Tile Installer (10+ Years)" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">About Your Work</label>
                  <Textarea value={bio} onChange={(e) => setBio(e.target.value)} />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold">Experience (Years)</label>
                    <Input type="number" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold">Hourly Rate (PKR)</label>
                    <Input type="number" value={hourlyRatePkr} onChange={(e) => setHourlyRatePkr(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold">Availability</label>
                    <Select value={availability} onChange={(e) => setAvailability(e.target.value)}>
                      <option value="AVAILABLE">Available</option>
                      <option value="BUSY">Busy</option>
                      <option value="UNAVAILABLE">Unavailable</option>
                    </Select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Service Radius (km)</label>
                  <Input type="number" value={serviceRadiusKm} onChange={(e) => setServiceRadiusKm(e.target.value)} />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold">Select Construction Skills</label>
                  <div className="flex flex-wrap gap-2">
                    {skills.map((sk) => {
                      const active = selectedSkills.includes(sk.id);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() =>
                            setSelectedSkills((p) => (p.includes(sk.id) ? p.filter((x) => x !== sk.id) : [...p, sk.id]))
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                            active ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          {sk.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Portfolio Image URLs (one per line)</label>
                  <Textarea value={portfolioUrlsText} onChange={(e) => setPortfolioUrlsText(e.target.value)} placeholder="https://example.com/project-1.jpg" />
                </div>
                <Button type="submit" disabled={busy}>Save Worker Profile</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>CNIC / Trade Verification</CardTitle>
              <StatusBadge status={user.workerVerificationStatus || 'NOT_SUBMITTED'} />
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmitVerification} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-semibold">Document Type</label>
                    <Select value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
                      <option value="CNIC">Pakistani CNIC</option>
                      <option value="TRADE_CERTIFICATE">Trade Certificate</option>
                      <option value="CONTRACTOR_LICENSE">Contractor License</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold">Masked Number (e.g. 35202-*******-1)</label>
                    <Input value={cnicMask} onChange={(e) => setCnicMask(e.target.value)} required />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Document Upload URL</label>
                  <Input value={cnicDocUrl} onChange={(e) => setCnicDocUrl(e.target.value)} placeholder="https://..." required />
                </div>
                <Button type="submit" variant="accent" disabled={busy}>Submit for Admin Verification</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>My Payment Details (Direct JazzCash / Easypaisa / Bank)</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-slate-600">
                Shown only to the customer of an accepted order. Never enter wallet PINs, passwords, or OTPs.
              </p>
              {paymentMethods.length > 0 && (
                <div className="space-y-2">
                  {paymentMethods.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                      <div>
                        <p className="font-bold">{m.method} {m.bankName ? `(${m.bankName})` : ''}</p>
                        <p className="text-xs text-slate-600">{m.accountTitle} · {m.accountNumber}</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await directPaymentsService.deleteWorkerPaymentMethod(m.id);
                          await refetchPaymentMethods();
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleAddPaymentMethod} className="space-y-3 border-t border-slate-100 pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Provider</label>
                    <Select value={pmType} onChange={(e) => setPmType(e.target.value as typeof pmType)}>
                      <option value="JAZZCASH">JazzCash</option>
                      <option value="EASYPAISA">Easypaisa</option>
                      <option value="RAAST">Raast</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CASH">Cash</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Account Holder Name</label>
                    <Input value={pmTitle} onChange={(e) => setPmTitle(e.target.value)} required />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      {pmType === 'JAZZCASH' || pmType === 'EASYPAISA' ? 'Mobile Number (03XXXXXXXXX)' : 'Account / IBAN'}
                    </label>
                    <Input value={pmNumber} onChange={(e) => setPmNumber(e.target.value)} required />
                  </div>
                  {pmType === 'BANK_TRANSFER' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Bank Name</label>
                      <Input value={pmBank} onChange={(e) => setPmBank(e.target.value)} required />
                    </div>
                  )}
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={pmOwned} onChange={(e) => setPmOwned(e.target.checked)} required />
                  I confirm that I own and control this receiving account.
                </label>
                <Button type="submit" disabled={busy}>Save Payment Method</Button>
              </form>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
