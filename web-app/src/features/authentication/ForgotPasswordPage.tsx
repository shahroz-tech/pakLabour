import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FeedbackBanner } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { authService } from '@/services/apiServices';

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await authService.forgotPassword(identifier);
      setStatus({ type: 'success', text: res.message || 'If your account exists, a reset code was issued.' });
      setStep('reset');
    } catch (err) {
      setStatus({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await authService.resetPassword(token, newPassword);
      setStatus({ type: 'success', text: res.message || 'Password updated. You can now sign in.' });
    } catch (err) {
      setStatus({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Reset Password</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {status && <FeedbackBanner type={status.type} message={status.text} />}
          {step === 'request' ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-semibold">Email or Mobile Number</label>
                <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Sending...' : 'Request Password Reset'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-semibold">Reset Token / Code</label>
                <Input value={token} onChange={(e) => setToken(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">New Password (min 8 chars)</label>
                <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          )}
          <div className="text-center text-sm">
            <Link to="/login" className="font-semibold text-navy hover:underline">
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
