'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '@/features/authentication/services/auth.service';
import { ApiClientError } from '@/lib/api/client';

const schema = z.object({
  email: z.string().trim().email('Valid administrator email is required')
});

export default function ForgotPasswordPage() {
  const [resultMsg, setResultMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema)
  });

  const onSubmit = async (values: z.infer<typeof schema>) => {
    setErrorMsg(null);
    setResultMsg(null);
    try {
      const res = await authService.forgotPassword(values.email);
      setResultMsg(res.data.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Request failed');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Reset Administrator Password</CardTitle>
          <CardDescription>Enter your admin email to receive a password reset token.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resultMsg ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {resultMsg}
            </div>
          ) : null}
          {errorMsg ? (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorMsg}</div>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Administrator Email</Label>
              <Input id="email" type="email" placeholder="admin@paklabour.pk" {...register('email')} />
              {errors.email ? <p className="text-xs text-destructive">{errors.email.message}</p> : null}
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Request Reset Token
            </Button>
          </form>

          <Link href="/login" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
