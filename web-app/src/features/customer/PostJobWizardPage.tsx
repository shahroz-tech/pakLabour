import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr, PAKISTANI_CITIES } from '@/lib/utils';
import { marketplaceService } from '@/services/apiServices';

export function PostJobWizardPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [workersNeeded, setWorkersNeeded] = useState(1);
  const [experienceMinYears, setExperienceMinYears] = useState(1);
  const [city, setCity] = useState('Lahore');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [budgetMinPkr, setBudgetMinPkr] = useState('');
  const [budgetPkr, setBudgetPkr] = useState('');
  const [estimatedDurationDays, setEstimatedDurationDays] = useState('7');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ['wizard-categories'],
    queryFn: marketplaceService.getCategories
  });
  const { data: skills = [] } = useQuery({
    queryKey: ['wizard-skills', categoryId],
    queryFn: () => marketplaceService.getSkills(categoryId || undefined)
  });

  const toggleSkill = (id: string) => {
    setSelectedSkillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const addPhotoUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    try {
      new URL(trimmed);
      setImageUrls((prev) => [...prev, trimmed]);
      setImageUrlInput('');
      setError(null);
    } catch {
      setError('Enter a valid image URL (starting with https://...).');
    }
  };

  const validateStep = (s: number): boolean => {
    setError(null);
    if (s === 1) {
      if (title.trim().length < 4) return setError('Enter a clear job title (e.g. Bathroom Tile Work).'), false;
      if (!categoryId) return setError('Select a construction category.'), false;
      if (description.trim().length < 10) return setError('Describe the work in at least 10 characters.'), false;
    }
    if (s === 3 && !city) return setError('Select your city.'), false;
    if (s === 4 && (!Number(budgetPkr) || Number(budgetPkr) <= 0)) {
      return setError('Enter your expected budget in PKR.'), false;
    }
    return true;
  };

  const handleSubmit = async (isDraft: boolean) => {
    setError(null);
    if (!title.trim() || !categoryId || !Number(budgetPkr)) {
      setError('Please complete Title, Category, and Budget before saving.');
      return;
    }
    setSubmitting(true);
    try {
      const job = await marketplaceService.createJob({
        title: title.trim(),
        description: description.trim(),
        categoryId,
        budgetMinPkr: budgetMinPkr ? Number(budgetMinPkr) : undefined,
        budgetPkr: Number(budgetPkr),
        estimatedDurationDays: estimatedDurationDays ? Number(estimatedDurationDays) : undefined,
        workersNeeded: Number(workersNeeded) || 1,
        experienceMinYears: Number(experienceMinYears) || 0,
        city,
        area: area.trim() || undefined,
        address: address.trim() || undefined,
        skillIds: selectedSkillIds,
        imageUrls,
        startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
        endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
        isDraft
      });
      navigate(isDraft ? '/customer/projects' : `/jobs/${job.id}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const steps = ['1. Basic Details', '2. Requirements', '3. Location', '4. Budget & Time', '5. Photos', '6. Review'];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Post a Construction Job</h1>
        <p className="text-sm text-slate-600">Follow these simple steps so local workers can send accurate prices.</p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {steps.map((label, idx) => {
          const n = idx + 1;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setStep(n)}
              className={`rounded-lg px-2 py-2 text-center text-xs font-bold ${
                step === n ? 'bg-navy text-white' : step > n ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {error && <FeedbackBanner type="error" message={error} />}

      <Card>
        <CardHeader><CardTitle>{steps[step - 1]}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {step === 1 && (
            <>
              <div>
                <label className="mb-1 block text-sm font-semibold">Job Title</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Example: 2 Bathroom Tile Installation & Grout" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Category</label>
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Select category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Describe the Work Clearly</label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Explain size, rooms, materials provided by you vs worker..." />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Workers Needed</label>
                  <Input type="number" min={1} value={workersNeeded} onChange={(e) => setWorkersNeeded(Number(e.target.value))} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Minimum Experience (Years)</label>
                  <Input type="number" min={0} value={experienceMinYears} onChange={(e) => setExperienceMinYears(Number(e.target.value))} />
                </div>
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold">Required Skills (Optional)</label>
                <div className="flex flex-wrap gap-2">
                  {skills.map((skill) => {
                    const active = selectedSkillIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => toggleSkill(skill.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                          active ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        {skill.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <label className="mb-1 block text-sm font-semibold">City</label>
                <Select value={city} onChange={(e) => setCity(e.target.value)}>
                  {PAKISTANI_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Area / Housing Society</label>
                <Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Johar Town, DHA Phase 5, Bahria Town" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Private Site Address (Only shared after hiring)</label>
                <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street / House No (never shown publicly)" />
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Minimum Budget (PKR, Optional)</label>
                  <Input type="number" value={budgetMinPkr} onChange={(e) => setBudgetMinPkr(e.target.value)} placeholder="e.g. 20000" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Target Maximum Budget (PKR)</label>
                  <Input type="number" value={budgetPkr} onChange={(e) => setBudgetPkr(e.target.value)} placeholder="e.g. 35000" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Estimated Days</label>
                  <Input type="number" value={estimatedDurationDays} onChange={(e) => setEstimatedDurationDays(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Expected Start</label>
                  <Input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Target Finish</label>
                  <Input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
                </div>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <p className="text-sm text-slate-600">Add photo links showing the room, wall, roof, or repair area.</p>
              <div className="flex gap-2">
                <Input value={imageUrlInput} onChange={(e) => setImageUrlInput(e.target.value)} placeholder="https://example.com/site-photo.jpg" />
                <Button type="button" variant="outline" onClick={addPhotoUrl}>Add Photo</Button>
              </div>
              {imageUrls.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-700">
                  {imageUrls.map((u, idx) => (
                    <li key={u + idx} className="flex items-center justify-between rounded bg-slate-100 px-3 py-1.5">
                      <span className="truncate">{u}</span>
                      <button type="button" className="font-bold text-red-600" onClick={() => setImageUrls((p) => p.filter((_, i) => i !== idx))}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {step === 6 && (
            <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
              <p><strong>Title:</strong> {title}</p>
              <p><strong>Location:</strong> {city}{area ? `, ${area}` : ''}</p>
              <p><strong>Budget:</strong> {formatPkr(budgetPkr)}</p>
              <p><strong>Workers Needed:</strong> {workersNeeded} · Est. {estimatedDurationDays} day(s)</p>
              <p><strong>Description:</strong> {description}</p>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
            <div className="flex flex-wrap gap-2">
              {step < 6 ? (
                <Button type="button" onClick={() => validateStep(step) && setStep((s) => s + 1)}>
                  Next Step
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" disabled={submitting} onClick={() => handleSubmit(true)}>
                    Save Draft
                  </Button>
                  <Button type="button" variant="accent" disabled={submitting} onClick={() => handleSubmit(false)}>
                    {submitting ? 'Publishing...' : 'Publish Job'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
