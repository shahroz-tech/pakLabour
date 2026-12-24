import { Link } from 'react-router-dom';
import { Trash2, ShieldAlert, Mail } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function DeleteAccountPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-6">
      <div className="flex items-center gap-3">
        <Trash2 className="h-7 w-7 text-red-600" />
        <h1 className="text-3xl font-extrabold text-slate-900">Delete Your Pak-Labour Account</h1>
      </div>
      <p className="text-sm text-slate-600">
        In accordance with Google Play Data Safety guidelines, you can permanently deactivate and anonymize your Pak-Labour account either inside the mobile app or by contacting support.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Option 1 — Instant In-App Deletion (Recommended)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          <ol className="list-decimal space-y-1.5 ps-5">
            <li>Open the <strong>Pak-Labour</strong> Android app and sign in.</li>
            <li>Go to <strong>Profile &amp; Settings</strong>.</li>
            <li>Scroll to <strong>Account &amp; Safety</strong> and tap <strong>Delete Account</strong>.</li>
            <li>Confirm the deletion prompt. Your account is deactivated immediately and your personal details are anonymized.</li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-navy" />
            Option 2 — Request Deletion via Support
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-700">
          <p>
            If you no longer have access to the app, sign in on the web portal and submit a support ticket with the subject <strong>&ldquo;Account Deletion Request&rdquo;</strong> using your registered email or mobile number.
          </p>
          <Link to="/contact">
            <Button variant="outline">Open Support / Contact Page</Button>
          </Link>
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-bold">What data is deleted vs. retained?</p>
          <p className="mt-1">
            Your name, email, phone number, address, profile photo, active sessions, and push notification tokens are anonymized or removed immediately. Completed order records and dispute logs required for fraud prevention or legal compliance are kept in anonymized form. Active/disputed orders must be completed or resolved before deleting your account.
          </p>
        </div>
      </div>
    </div>
  );
}
