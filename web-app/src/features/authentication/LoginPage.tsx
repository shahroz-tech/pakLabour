import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { authService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

const loginSchema = z.object({
  identifier: z.string().min(3, 'Enter your email address or mobile number (e.g. 03001234567).'),
  password: z.string().min(1, 'Enter your password.')
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const data = await authService.login(values.identifier.trim(), values.password);
      setSession(data);
      navigate(data.user.activeRole === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard');
    } catch (err) {
      setServerError(getApiErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{t('signIn')}</CardTitle>
          <p className="text-sm text-slate-600">Sign in with your email or Pakistani mobile number.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && <FeedbackBanner type="error" message={serverError} />}
            <div>
              <label htmlFor="identifier" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Email or Mobile Number (03XXXXXXXXX)
              </label>
              <Input id="identifier" {...register('identifier')} placeholder="e.g. bilal@example.com or 03001234567" />
              {errors.identifier && <p className="mt-1 text-xs font-medium text-red-600">{errors.identifier.message}</p>}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-semibold text-slate-800">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-navy hover:underline">
                  Forgot password?
                </Link>
              </div>
              <Input id="password" type="password" autoComplete="current-password" {...register('password')} />
              {errors.password && <p className="mt-1 text-xs font-medium text-red-600">{errors.password.message}</p>}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : t('signIn')}
            </Button>

            <p className="pt-2 text-center text-sm text-slate-600">
              New to Pak-Labour?{' '}
              <Link to="/register" className="font-bold text-navy hover:underline">
                {t('createAccount')}
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
