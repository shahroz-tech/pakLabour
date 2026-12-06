'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export default function SystemSettingsPage() {
  const user = useAuthStore((s) => s.user);
  const canManageSettings = hasPermission(user, 'settings.manage');
  const canManageFlags = hasPermission(user, 'feature_flags.manage');
  const queryClient = useQueryClient();

  const [settingKey, setSettingKey] = React.useState('platform_name');
  const [settingCategory, setSettingCategory] = React.useState<'general' | 'marketplace' | 'notifications' | 'security'>('general');
  const [settingVal, setSettingVal] = React.useState('Pak-Labour');

  const [flagKey, setFlagKey] = React.useState('');
  const [flagName, setFlagName] = React.useState('');

  const [maintConfirm, setMaintConfirm] = React.useState(false);
  const [maintNotice, setMaintNotice] = React.useState('Scheduled platform maintenance in progress.');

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

  const saveSetting = useMutation({
    mutationFn: () =>
      apiRequest('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: settingKey.trim(),
          category: settingCategory,
          value: settingVal
        })
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin-settings'] })
  });

  const toggleFlag = useMutation({
    mutationFn: ({ key, name, enabled }: { key: string; name?: string; enabled: boolean }) =>
      apiRequest(`/admin/feature-flags/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...(name ? { name } : {}), enabled })
      }),
    onSuccess: () => {
      setFlagKey('');
      setFlagName('');
      void queryClient.invalidateQueries({ queryKey: ['admin-feature-flags'] });
    }
  });

  const toggleMaintenance = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest('/admin/settings/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled, notice: maintNotice })
      }),
    onSuccess: () => {
      setMaintConfirm(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-maintenance'] });
    }
  });

  const maintEnabled = maintQuery.data?.data.enabled ?? false;

  return (
    <PermissionGate permission="settings.view">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System Settings, Feature Flags & Maintenance</h1>
          <p className="text-sm text-muted-foreground">
            Centralized marketplace configuration. Secret values remain masked on the backend.
          </p>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Maintenance Mode</CardTitle>
              <CardDescription>Preserves admin access while displaying a user-facing maintenance notice.</CardDescription>
            </div>
            <StatusBadge status={maintEnabled ? 'FLAGGED' : 'ACTIVE'} />
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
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
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Platform Configuration</CardTitle>
              <CardDescription>General, marketplace, notification, and security parameters.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManageSettings ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input value={settingKey} onChange={(e) => setSettingKey(e.target.value)} placeholder="Key" />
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
                  <div className="flex gap-2">
                    <Input value={settingVal} onChange={(e) => setSettingVal(e.target.value)} placeholder="Value" />
                    <Button size="sm" disabled={saveSetting.isPending} onClick={() => saveSetting.mutate()}>
                      Save
                    </Button>
                  </div>
                </div>
              ) : null}

              {settingsQuery.isLoading ? (
                <LoadingState />
              ) : settingsQuery.isError ? (
                <ErrorState message={settingsQuery.error.message} />
              ) : (
                <div className="space-y-2 text-xs">
                  {(settingsQuery.data?.data ?? []).map((s) => (
                    <div key={s.key} className="flex items-center justify-between rounded border p-2.5">
                      <div>
                        <span className="font-mono font-medium">{s.key}</span>
                        <span className="ml-2 text-muted-foreground">({s.category})</span>
                      </div>
                      <span className="font-mono">{String(s.valueJson)}</span>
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
                <div className="flex gap-2">
                  <Input value={flagKey} onChange={(e) => setFlagKey(e.target.value)} placeholder="flag_key" />
                  <Input value={flagName} onChange={(e) => setFlagName(e.target.value)} placeholder="Display Name" />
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
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleFlag.mutate({ key: f.key, enabled: !f.enabled })}
                          >
                            {f.enabled ? 'Disable' : 'Enable'}
                          </Button>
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
