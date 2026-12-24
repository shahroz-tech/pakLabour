'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Trash2, XCircle } from 'lucide-react';
import { PermissionGate } from '@/features/authentication/components/permission-gate';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/feedback/status-badge';
import { ErrorState, LoadingState } from '@/components/feedback/state-views';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/dialogs/confirm-dialog';
import { apiRequest } from '@/lib/api/client';
import { hasPermission } from '@/lib/permissions/rbac';
import { useAuthStore } from '@/stores/auth-store';

interface SettingItem {
  key: string;
  category: string;
  isSecret: boolean;
  valueJson: unknown;
  updatedAt?: string;
}

interface FeatureFlagItem {
  key: string;
  name: string;
  description: string | null;
  enabled: boolean;
}

interface MaintenancePayload {
  enabled: boolean;
  notice: string;
}

function formatSettingValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return '[Object]';
  }
}

export default function SystemSettingsPage() {
  const user = useAuthStore((s) => s.user);
  const canManageSettings = hasPermission(user, 'settings.manage');
  const canManageFlags = hasPermission(user, 'feature_flags.manage');
  const queryClient = useQueryClient();

  const [settingKey, setSettingKey] = React.useState('');
  const [settingCategory, setSettingCategory] = React.useState<'general' | 'marketplace' | 'notifications' | 'security'>('general');
  const [settingVal, setSettingVal] = React.useState('');
  const [settingSecret, setSettingSecret] = React.useState(false);

  const [flagKey, setFlagKey] = React.useState('');
  const [flagName, setFlagName] = React.useState('');

  const [maintConfirm, setMaintConfirm] = React.useState(false);
  const [maintNotice, setMaintNotice] = React.useState('Scheduled platform maintenance in progress.');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiRequest<SettingItem[]>('/admin/settings')
  });

  const flagsQuery = useQuery({
    queryKey: ['admin-feature-flags'],
    queryFn: () => apiRequest<FeatureFlagItem[]>('/admin/feature-flags')
  });

  const maintQuery = useQuery({
    queryKey: ['admin-maintenance'],
    queryFn: () => apiRequest<MaintenancePayload>('/admin/settings/maintenance')
  });

  React.useEffect(() => {
    const loaded = maintQuery.data?.data?.notice;
    if (typeof loaded === 'string' && loaded.trim().length > 0) {
      setMaintNotice(loaded);
    }
  }, [maintQuery.data?.data?.notice]);

  const saveSetting = useMutation({
    mutationFn: () =>
      apiRequest('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: settingKey.trim(),
          category: settingCategory,
          value: settingVal,
          isSecret: settingSecret
        })
      }),
    onSuccess: () => {
      setFeedback({ type: 'success', text: `Setting "${settingKey.trim()}" saved.` });
      setSettingKey('');
      setSettingVal('');
      setSettingSecret(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (err: Error) => setFeedback({ type: 'error', text: err.message })
  });

  const deleteSetting = useMutation({
    mutationFn: (key: string) => apiRequest(`/admin/settings/${encodeURIComponent(key)}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Setting deleted.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (err: Error) => setFeedback({ type: 'error', text: err.message })
  });

  const toggleFlag = useMutation({
    mutationFn: ({ key, name, enabled }: { key: string; name?: string; enabled: boolean }) =>
      apiRequest(`/admin/feature-flags/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...(name ? { name } : {}), enabled })
      }),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Feature flag updated.' });
      setFlagKey('');
      setFlagName('');
      void queryClient.invalidateQueries({ queryKey: ['admin-feature-flags'] });
    },
    onError: (err: Error) => setFeedback({ type: 'error', text: err.message })
  });

  const deleteFlag = useMutation({
    mutationFn: (key: string) => apiRequest(`/admin/feature-flags/${encodeURIComponent(key)}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Feature flag deleted.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-feature-flags'] });
    },
    onError: (err: Error) => setFeedback({ type: 'error', text: err.message })
  });

  const toggleMaintenance = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest('/admin/settings/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled, notice: maintNotice })
      }),
    onSuccess: () => {
      setMaintConfirm(false);
      setFeedback({ type: 'success', text: 'Maintenance mode updated.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-maintenance'] });
    },
    onError: (err: Error) => {
      setMaintConfirm(false);
      setFeedback({ type: 'error', text: err.message });
    }
  });

  const maintEnabled = maintQuery.data?.data.enabled ?? false;

  return (
    <PermissionGate permission="settings.view">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">System Settings, Feature Flags &amp; Maintenance</h1>
            <p className="text-sm text-muted-foreground">
              General settings and flags. For SMTP, Firebase, Storage, Maps, and Payment credentials use the encrypted Credentials Console.
            </p>
          </div>
          <Link href="/integrations">
            <Button variant="outline" size="sm">
              Open Credentials Console
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>

        {feedback ? (
          <div
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Maintenance Mode</CardTitle>
              <CardDescription>Preserves admin access while displaying a user-facing maintenance notice.</CardDescription>
            </div>
            <StatusBadge status={maintEnabled ? 'FLAGGED' : 'ACTIVE'} />
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            {maintQuery.isError ? (
              <ErrorState message={maintQuery.error.message} onRetry={() => void maintQuery.refetch()} />
            ) : (
              <>
                <Input
                  value={maintNotice}
                  onChange={(e) => setMaintNotice(e.target.value)}
                  className="max-w-lg"
                  aria-label="Maintenance notice"
                />
                {canManageSettings ? (
                  <Button
                    variant={maintEnabled ? 'outline' : 'destructive'}
                    onClick={() => setMaintConfirm(true)}
                  >
                    {maintEnabled ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
                  </Button>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Custom Settings</CardTitle>
              <CardDescription>Encrypted automatically when marked secret.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManageSettings ? (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input value={settingKey} onChange={(e) => setSettingKey(e.target.value)} placeholder="Setting key" />
                    <select
                      value={settingCategory}
                      onChange={(e) => setSettingCategory(e.target.value as typeof settingCategory)}
                      className="h-9 rounded-md border border-input bg-card px-2 text-xs"
                    >
                      <option value="general">General</option>
                      <option value="marketplace">Marketplace</option>
                      <option value="notifications">Notifications</option>
                      <option value="security">Security</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type={settingSecret ? 'password' : 'text'}
                      value={settingVal}
                      onChange={(e) => setSettingVal(e.target.value)}
                      placeholder="Value"
                      className="flex-1"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={settingSecret}
                        onChange={(e) => setSettingSecret(e.target.checked)}
                      />
                      Secret
                    </label>
                    <Button
                      size="sm"
                      disabled={!settingKey.trim() || !settingVal.trim() || saveSetting.isPending}
                      onClick={() => saveSetting.mutate()}
                    >
                      Save
                    </Button>
                  </div>
                </div>
              ) : null}

              {settingsQuery.isLoading ? (
                <LoadingState />
              ) : settingsQuery.isError ? (
                <ErrorState message={settingsQuery.error.message} onRetry={() => void settingsQuery.refetch()} />
              ) : (
                <div className="space-y-2 text-xs">
                  {(settingsQuery.data?.data ?? []).map((s) => (
                    <div key={s.key} className="flex items-center justify-between gap-2 rounded border p-2.5">
                      <div className="min-w-0">
                        <div className="truncate font-mono font-medium">{s.key}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {s.category}
                          {s.isSecret ? ' · secret (encrypted)' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="max-w-[160px] truncate font-mono">{formatSettingValue(s.valueJson)}</span>
                        {canManageSettings ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${s.key}`}
                            onClick={() => deleteSetting.mutate(s.key)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  {(settingsQuery.data?.data.length ?? 0) === 0 ? (
                    <p className="text-muted-foreground">No custom settings saved yet.</p>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Feature Flags</CardTitle>
              <CardDescription>Backend-enforced capability toggles.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManageFlags ? (
                <div className="flex flex-wrap gap-2">
                  <Input value={flagKey} onChange={(e) => setFlagKey(e.target.value)} placeholder="flag_key" className="flex-1" />
                  <Input value={flagName} onChange={(e) => setFlagName(e.target.value)} placeholder="Display Name" className="flex-1" />
                  <Button
                    size="sm"
                    disabled={!flagKey.trim() || toggleFlag.isPending}
                    onClick={() =>
                      toggleFlag.mutate({ key: flagKey.trim(), name: flagName.trim() || flagKey.trim(), enabled: true })
                    }
                  >
                    Add
                  </Button>
                </div>
              ) : null}

              {flagsQuery.isLoading ? (
                <LoadingState />
              ) : flagsQuery.isError ? (
                <ErrorState message={flagsQuery.error.message} onRetry={() => void flagsQuery.refetch()} />
              ) : (
                <div className="space-y-2 text-xs">
                  {(flagsQuery.data?.data ?? []).map((f) => (
                    <div key={f.key} className="flex items-center justify-between rounded border p-2.5">
                      <div>
                        <div className="font-medium">{f.name}</div>
                        <div className="font-mono text-muted-foreground">{f.key}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={f.enabled ? 'ACTIVE' : 'DEACTIVATED'} />
                        {canManageFlags ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => toggleFlag.mutate({ key: f.key, enabled: !f.enabled })}
                            >
                              {f.enabled ? 'Disable' : 'Enable'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete flag ${f.key}`}
                              onClick={() => deleteFlag.mutate(f.key)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  {(flagsQuery.data?.data.length ?? 0) === 0 ? (
                    <p className="text-muted-foreground">No feature flags configured yet.</p>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <ConfirmDialog
          open={maintConfirm}
          onOpenChange={setMaintConfirm}
          title={maintEnabled ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
          description="Confirm updating the platform maintenance state. This action is audited."
          confirmLabel="Confirm"
          destructive={!maintEnabled}
          loading={toggleMaintenance.isPending}
          onConfirm={() => toggleMaintenance.mutate(!maintEnabled)}
        />
      </div>
    </PermissionGate>
  );
}
