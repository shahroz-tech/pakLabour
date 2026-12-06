'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '@/features/authentication/services/auth.service';
import { ApiClientError } from '@/lib/api/client';

const resetSchema = z
  .object({
    token: z.string().min(16, 'Reset token is required'),
    newPassword: z
      .string()
      .min(10, 'Minimum 10 characters required')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[0-9]/, 'Include a number')
      .regex(/[^A-Za-z0-9]/, 'Include a special character'),
    confirmPassword: z.string()
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

export default function ResetPasswordPage() {
  const [success, setSuccess] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema)
  });

  const onSubmit = async (values: z.infer<typeof resetSchema>) => {
    setErrorMsg(null);
    try {
      await authService.resetPassword(values.token, values.newPassword);
      setSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to reset password');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Set New Password</CardTitle>
          <CardDescription>Use a strong password meeting Pak-Labour security policy.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {success ? (
            <div className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <p>Your password has been updated and all prior sessions were revoked.</p>
              <Link href="/login" className="inline-block font-semibold underline">
                Continue to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {errorMsg ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorMsg}</div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="token">Reset Token</Label>
                <Input id="token" {...register('token')} />
                {errors.token ? <p className="text-xs text-destructive">{errors.token.message}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newPassword">New Password</Label>
                <Input id="newPassword" type="password" {...register('newPassword')} />
                {errors.newPassword ? (
                  <p className="text-xs text-destructive">{errors.newPassword.message}</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <Input id="confirmPassword" type="password" {...register('confirmPassword')} />
                {errors.confirmPassword ? (
                  <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
                ) : null}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Update Password
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
