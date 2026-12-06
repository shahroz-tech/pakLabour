import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { isValidPakistaniPhone, PAKISTANI_CITIES } from '@/lib/utils';
import { authService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name.'),
  email: z.string().email('Enter a valid email address.'),
  phone: z.string().refine(isValidPakistaniPhone, 'Enter a valid Pakistani mobile number (03XXXXXXXXX).'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  accountType: z.enum(['CUSTOMER', 'WORKER']),
  city: z.string().min(2, 'Select your city.'),
  area: z.string().optional()
});

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setSession, language } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { accountType: 'CUSTOMER', city: 'Lahore' }
  });

  const selectedRole = watch('accountType');

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      const data = await authService.register({ ...values, preferredLanguage: language });
      setSession(data);
      navigate(data.user.activeRole === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard');
    } catch (err) {
      setServerError(getApiErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{t('createAccount')}</CardTitle>
          <p className="text-sm text-slate-600">You can switch between Customer and Worker anytime later.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && <FeedbackBanner type="error" message={serverError} />}

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setValue('accountType', 'CUSTOMER')}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  selectedRole === 'CUSTOMER'
                    ? 'border-navy bg-sky-50 ring-2 ring-navy/20'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <p className="font-bold text-slate-900">I need work done (Customer)</p>
                <p className="mt-1 text-xs text-slate-600">Post jobs, compare worker prices, pay per milestone.</p>
              </button>
              <button
                type="button"
                onClick={() => setValue('accountType', 'WORKER')}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  selectedRole === 'WORKER'
                    ? 'border-amber-600 bg-amber-50 ring-2 ring-amber-500/20'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <p className="font-bold text-slate-900">I do construction work (Worker)</p>
                <p className="mt-1 text-xs text-slate-600">Find jobs near you, send prices, withdraw PKR earnings.</p>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-semibold">Full Name</label>
                <Input {...register('fullName')} placeholder="e.g. Tariq Mahmood" />
                {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Mobile Number</label>
                <Input {...register('phone')} placeholder="03001234567" />
                {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold">Email Address</label>
              <Input type="email" {...register('email')} placeholder="name@example.com" />
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-semibold">City</label>
                <Select {...register('city')}>
                  {PAKISTANI_CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Area / Neighbourhood (Optional)</label>
                <Input {...register('area')} placeholder="e.g. Gulberg, Johar Town" />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold">Password (Min 8 characters)</label>
              <Input type="password" {...register('password')} />
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
            </div>

            <Button type="submit" variant="accent" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account...' : t('createAccount')}
            </Button>

            <p className="text-center text-sm text-slate-600">
              Already have an account?{' '}
              <Link to="/login" className="font-bold text-navy hover:underline">
                {t('signIn')}
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
