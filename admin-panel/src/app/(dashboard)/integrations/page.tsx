'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  Globe,
  HardDrive,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle
} from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface IntegrationField {
  key: string;
  category: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'json' | 'multiline';
  isSecret: boolean;
  description: string | null;
  source: 'database' | 'env' | 'default';
  isEncrypted: boolean;
  decryptError: boolean;
  isConfigured: boolean;
  value: unknown;
  maskedValue: string | null;
  updatedAt: string | null;
}

interface IntegrationsConfigResponse {
  encryptionConfigured: boolean;
  runtimeStatus: {
    nodeEnv: string;
    cookieSecure: boolean;
    corsOrigins: string;
    databaseConfigured: boolean;
    redisConfigured: boolean;
    jwtConfigured: boolean;
  };
  fields: IntegrationField[];
}

interface TestResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
}

const TABS = [
  { id: 'general', label: 'General & Legal', icon: Globe },
  { id: 'payments', label: 'Payments (0% Fee)', icon: CreditCard },
  { id: 'storage', label: 'Storage (R2/S3)', icon: HardDrive },
  { id: 'email', label: 'Email (SMTP)', icon: Mail },
  { id: 'push', label: 'Push (Firebase)', icon: Bell },
  { id: 'maps', label: 'Maps', icon: MapPin }
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function IntegrationsPage() {
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, 'integrations.manage');
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<TabId>('general');
  const [drafts, setDrafts] = React.useState<Record<string, unknown>>({});
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testResult, setTestResult] = React.useState<TestResult | null>(null);

  // Test inputs
  const [testEmailTo, setTestEmailTo] = React.useState('');
  const [testPushEmail, setTestPushEmail] = React.useState('');
  const [testPushTitle, setTestPushTitle] = React.useState('Pak-Labour Test Notification');
  const [testPushBody, setTestPushBody] = React.useState('Push notifications are working on your device!');

  // Reveal secret dialog
  const [revealKey, setRevealKey] = React.useState<string | null>(null);
  const [revealPassword, setRevealPassword] = React.useState('');
  const [revealedValue, setRevealedValue] = React.useState<string | null>(null);
  const [revealError, setRevealError] = React.useState<string | null>(null);

  const configQuery = useQuery({
    queryKey: ['admin-integrations-config'],
    queryFn: () => apiRequest<IntegrationsConfigResponse>('/admin/integrations/config')
  });

  const saveMutation = useMutation({
    mutationFn: (updates: Array<{ key: string; value: unknown }>) =>
      apiRequest<IntegrationsConfigResponse & { updatedKeys: string[] }>('/admin/integrations/config', {
        method: 'PATCH',
        body: JSON.stringify({ updates })
      }),
    onSuccess: (res) => {
      const count = res.data.updatedKeys.length;
      setFeedback({
        type: 'success',
        text: count > 0 ? `Saved ${count} setting(s) securely. Changes are live immediately.` : 'No changes to save.'
      });
      setDrafts({});
      void queryClient.invalidateQueries({ queryKey: ['admin-integrations-config'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-integrations'] });
    },
    onError: (err: Error) => {
      setFeedback({ type: 'error', text: err.message });
    }
  });

  const revealMutation = useMutation({
    mutationFn: ({ key, password }: { key: string; password: string }) =>
      apiRequest<{ key: string; value: string }>('/admin/integrations/reveal', {
        method: 'POST',
        body: JSON.stringify({ key, password })
      }),
    onSuccess: (res) => {
      setRevealedValue(res.data.value || '(empty)');
      setRevealError(null);
    },
    onError: (err: Error) => {
      setRevealError(err.message);
    }
  });

  const testSmtp = useMutation({
    mutationFn: (to?: string) =>
      apiRequest<TestResult>('/admin/integrations/test/smtp', {
        method: 'POST',
        body: JSON.stringify(to ? { to } : {})
      }),
    onSuccess: (res) => setTestResult(res.data),
    onError: (err: Error) => setTestResult({ ok: false, message: err.message })
  });

  const testStorage = useMutation({
    mutationFn: () => apiRequest<TestResult>('/admin/integrations/test/storage', { method: 'POST' }),
    onSuccess: (res) => setTestResult(res.data),
    onError: (err: Error) => setTestResult({ ok: false, message: err.message })
  });

  const testPush = useMutation({
    mutationFn: () =>
      apiRequest<TestResult>('/admin/integrations/test/push', {
        method: 'POST',
        body: JSON.stringify({
          email: testPushEmail.trim(),
          title: testPushTitle.trim(),
          body: testPushBody.trim()
        })
      }),
    onSuccess: (res) => setTestResult(res.data),
    onError: (err: Error) => setTestResult({ ok: false, message: err.message })
  });

  const payload = configQuery.data?.data;
  const tabFields = (payload?.fields ?? []).filter((f) => f.category === activeTab);

  const handleSaveTab = () => {
    setFeedback(null);
    const updates = tabFields
      .filter((f) => Object.prototype.hasOwnProperty.call(drafts, f.key))
      .map((f) => {
        let val = drafts[f.key];
        if (f.type === 'number') val = Number(val);
        if (f.type === 'json' && typeof val === 'string') {
          try {
            val = JSON.parse(val);
          } catch {
            // Let server validate
          }
        }
        return { key: f.key, value: val };
      });
    if (updates.length === 0) {
      setFeedback({ type: 'error', text: 'Modify at least one field before saving.' });
      return;
    }
    saveMutation.mutate(updates);
  };

  const dirtyCount = tabFields.filter((f) => Object.prototype.hasOwnProperty.call(drafts, f.key)).length;

  return (
    <PermissionGate permission="integrations.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Credentials &amp; Integrations Console</h1>
            <p className="text-sm text-muted-foreground">
              Manage all external service credentials dynamically. Secrets are AES-256-GCM encrypted in PostgreSQL and never exposed in plain GET responses.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFeedback(null);
              setTestResult(null);
              void configQuery.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {payload && !payload.encryptionConfigured ? (
          <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Encryption key not set on backend</p>
              <p className="mt-0.5 text-xs">
                Set <code>SETTINGS_ENCRYPTION_KEY</code> (64 hex chars) in your backend <code>.env</code> before saving secret keys (SMTP password, R2 keys, Firebase JSON, gateway keys). Non-secret settings still work.
              </p>
            </div>
          </div>
        ) : payload ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              AES-256-GCM Vault Active
            </span>
            <span className="text-muted-foreground">ENV: <strong>{payload.runtimeStatus.nodeEnv}</strong></span>
            <span className="text-muted-foreground">DB: <strong>{payload.runtimeStatus.databaseConfigured ? 'OK' : 'Missing'}</strong></span>
            <span className="text-muted-foreground">Redis: <strong>{payload.runtimeStatus.redisConfigured ? 'OK' : 'Missing'}</strong></span>
            <span className="text-muted-foreground">JWT: <strong>{payload.runtimeStatus.jwtConfigured ? 'OK' : 'Missing'}</strong></span>
            <span className="text-muted-foreground">Cookie Secure: <strong>{String(payload.runtimeStatus.cookieSecure)}</strong></span>
          </div>
        ) : null}

        {feedback ? (
          <div
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 border-b pb-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setTestResult(null);
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {configQuery.isLoading ? (
          <LoadingState />
        ) : configQuery.isError ? (
          <ErrorState message={configQuery.error.message} onRetry={() => void configQuery.refetch()} />
        ) : (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">{TABS.find((t) => t.id === activeTab)?.label}</CardTitle>
                <CardDescription>
                  Leave secret fields blank to keep their currently stored value. Database values override server <code>.env</code> fallbacks instantly.
                </CardDescription>
              </div>
              {canManage ? (
                <Button size="sm" disabled={saveMutation.isPending || dirtyCount === 0} onClick={handleSaveTab}>
                  {saveMutation.isPending ? 'Saving...' : `Save Changes${dirtyCount ? ` (${dirtyCount})` : ''}`}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-5">
              {tabFields.map((field) => {
                const hasDraft = Object.prototype.hasOwnProperty.call(drafts, field.key);
                const currentVal = hasDraft
                  ? drafts[field.key]
                  : field.isSecret
                    ? ''
                    : field.type === 'json'
                      ? JSON.stringify(field.value ?? [], null, 2)
                      : (field.value ?? '');

                return (
                  <div key={field.key} className="space-y-1.5 rounded-md border p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor={`cfg-${field.key}`} className="flex items-center gap-2 text-sm font-medium">
                        {field.isSecret ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : null}
                        {field.label}
                      </Label>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                          {field.source}
                        </span>
                        <StatusBadge status={field.isConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED'} />
                        {field.isSecret && field.isEncrypted ? (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Encrypted
                          </span>
                        ) : null}
                        {canManage && field.isSecret && field.isConfigured ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => {
                              setRevealKey(field.key);
                              setRevealPassword('');
                              setRevealedValue(null);
                              setRevealError(null);
                            }}
                          >
                            <Eye className="h-3 w-3" />
                            Reveal
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {field.description ? (
                      <p className="text-xs text-muted-foreground">{field.description}</p>
                    ) : null}

                    {field.type === 'boolean' ? (
                      <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-xs">
                        <input
                          id={`cfg-${field.key}`}
                          type="checkbox"
                          disabled={!canManage}
                          checked={Boolean(currentVal)}
                          onChange={(e) => setDrafts((d) => ({ ...d, [field.key]: e.target.checked }))}
                          className="h-4 w-4 rounded border-input"
                        />
                        <span>{currentVal ? 'Enabled' : 'Disabled'}</span>
                      </label>
                    ) : field.type === 'multiline' || field.type === 'json' ? (
                      <textarea
                        id={`cfg-${field.key}`}
                        disabled={!canManage}
                        rows={field.key.includes('service_account') ? 5 : 3}
                        placeholder={
                          field.isSecret && field.maskedValue
                            ? `Stored (${field.maskedValue}) — paste new value to replace`
                            : 'Enter value...'
                        }
                        value={String(currentVal)}
                        onChange={(e) => setDrafts((d) => ({ ...d, [field.key]: e.target.value }))}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    ) : (
                      <Input
                        id={`cfg-${field.key}`}
                        type={field.isSecret ? 'password' : field.type === 'number' ? 'number' : 'text'}
                        disabled={!canManage}
                        autoComplete="new-password"
                        placeholder={
                          field.isSecret && field.maskedValue
                            ? `Stored (${field.maskedValue}) — leave blank to keep`
                            : 'Not set'
                        }
                        value={String(currentVal)}
                        onChange={(e) => setDrafts((d) => ({ ...d, [field.key]: e.target.value }))}
                      />
                    )}
                    <p className="font-mono text-[10px] text-muted-foreground">{field.key}</p>
                  </div>
                );
              })}

              {/* Built-in Live Test Tools */}
              {activeTab === 'email' && canManage ? (
                <div className="space-y-3 rounded-lg border border-dashed bg-muted/30 p-4">
                  <p className="text-sm font-semibold">Test SMTP Connection / Gmail App Password</p>
                  <p className="text-xs text-muted-foreground">
                    Save your SMTP settings first (`smtp.gmail.com`, port `587`, your Gmail, and 16-character App Password), then send a real test email.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      type="email"
                      placeholder="recipient@example.com"
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      className="max-w-xs"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={testSmtp.isPending}
                      onClick={() => testSmtp.mutate(testEmailTo.trim() || undefined)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {testSmtp.isPending ? 'Testing...' : testEmailTo.trim() ? 'Send Test Email' : 'Verify Connection'}
                    </Button>
                  </div>
                </div>
              ) : null}

              {activeTab === 'storage' && canManage ? (
                <div className="space-y-3 rounded-lg border border-dashed bg-muted/30 p-4">
                  <p className="text-sm font-semibold">Test Object Storage Bucket</p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={testStorage.isPending}
                    onClick={() => testStorage.mutate()}
                  >
                    {testStorage.isPending ? 'Checking...' : 'Test Bucket Connection'}
                  </Button>
                </div>
              ) : null}

              {activeTab === 'push' && canManage ? (
                <div className="space-y-3 rounded-lg border border-dashed bg-muted/30 p-4">
                  <p className="text-sm font-semibold">Send Test Push Notification (1-Phone Testing)</p>
                  <p className="text-xs text-muted-foreground">
                    Log into the Pak-Labour mobile app on your Android phone first, then enter that account&apos;s email below and send a test push.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      type="email"
                      placeholder="Mobile user email"
                      value={testPushEmail}
                      onChange={(e) => setTestPushEmail(e.target.value)}
                    />
                    <Input
                      placeholder="Title"
                      value={testPushTitle}
                      onChange={(e) => setTestPushTitle(e.target.value)}
                    />
                    <Input
                      placeholder="Body"
                      value={testPushBody}
                      onChange={(e) => setTestPushBody(e.target.value)}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={testPush.isPending || !testPushEmail.trim()}
                    onClick={() => testPush.mutate()}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {testPush.isPending ? 'Sending...' : 'Send Test Push'}
                  </Button>
                </div>
              ) : null}

              {testResult ? (
                <div
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                    testResult.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
                  }`}
                >
                  {testResult.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <span>
                    {testResult.message}
                    {testResult.latencyMs !== undefined ? ` (${testResult.latencyMs}ms)` : ''}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}

        <Dialog open={Boolean(revealKey)} onOpenChange={(open) => !open && setRevealKey(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reveal Secret Credential</DialogTitle>
              <DialogDescription>
                Re-enter your admin password to reveal <code className="font-mono">{revealKey}</code>. This action is recorded in Audit Logs.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1">
                <Label htmlFor="reveal-pwd">Admin Password</Label>
                <Input
                  id="reveal-pwd"
                  type="password"
                  value={revealPassword}
                  onChange={(e) => setRevealPassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </div>
              {revealError ? <p className="text-xs text-destructive">{revealError}</p> : null}
              {revealedValue !== null ? (
                <div className="rounded border bg-muted p-3">
                  <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Stored Value</p>
                  <pre className="break-all whitespace-pre-wrap font-mono text-xs">{revealedValue}</pre>
                </div>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRevealKey(null)}>
                Close
              </Button>
              <Button
                disabled={!revealPassword || revealMutation.isPending}
                onClick={() => revealKey && revealMutation.mutate({ key: revealKey, password: revealPassword })}
              >
                {revealMutation.isPending ? 'Verifying...' : 'Verify & Reveal'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PermissionGate>
  );
}
