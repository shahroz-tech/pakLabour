import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { signAccessToken } from '../src/utils/jwt';

const mockPrisma = vi.hoisted(() => ({
  adminSession: { findUnique: vi.fn() },
  platformSetting: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    upsert: vi.fn()
  },
  featureFlag: {
    findMany: vi.fn(),
    upsert: vi.fn()
  },
  job: { groupBy: vi.fn(), count: vi.fn() },
  user: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') return arg(mockPrisma);
    return Promise.all(arg as Promise<unknown>[]);
  })
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

import { createApp } from '../src/app';

function mockSession(roleSlug: string, permissions: string[]) {
  const token = signAccessToken({ sub: 'admin-1', sessionId: 'sess-1', roleSlug });
  mockPrisma.adminSession.findUnique.mockResolvedValue({
    id: 'sess-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'admin-1',
      email: 'super@paklabour.pk',
      fullName: 'Super Admin',
      accountType: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: null,
      adminProfile: {
        isActive: true,
        role: {
          id: 'r1',
          name: roleSlug,
          slug: roleSlug,
          permissions: permissions.map((key) => ({ permission: { key } }))
        }
      }
    }
  });
  return token;
}

describe('Phase 7 & 8 Intelligence, Settings & Security APIs', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/admin/settings masks secret settings in API output', async () => {
    const token = mockSession('super-admin', ['settings.view']);
    mockPrisma.platformSetting.findMany.mockResolvedValue([
      { key: 'platform_name', category: 'general', isSecret: false, valueJson: 'Pak-Labour', updatedAt: new Date() },
      { key: 'smtp_api_key', category: 'notifications', isSecret: true, valueJson: 'real-secret-value', updatedAt: new Date() }
    ]);

    const res = await request(app)
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data[0].valueJson).toBe('Pak-Labour');
    expect(res.body.data[1].valueJson).toBe('[REDACTED]');
  });

  it('PATCH /api/v1/admin/feature-flags/:key denies non-authorized Admin with 403', async () => {
    const token = mockSession('admin', ['settings.view']);
    const res = await request(app)
      .patch('/api/v1/admin/feature-flags/new_reco_engine')
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: true });

    expect(res.status).toBe(403);
  });

  it('GET /api/v1/admin/analytics/geographic returns aggregated city counts without PII coordinates', async () => {
    const token = mockSession('analyst', ['analytics.view']);
    mockPrisma.job.groupBy.mockResolvedValue([{ city: 'Lahore', province: 'Punjab', _count: { _all: 14 } }]);
    mockPrisma.user.groupBy.mockResolvedValue([{ city: 'Lahore', province: 'Punjab', _count: { _all: 9 } }]);

    const res = await request(app)
      .get('/api/v1/admin/analytics/geographic')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.regions[0]).toEqual({
      city: 'Lahore',
      province: 'Punjab',
      jobCount: 14,
      workerCount: 9
    });
  });

  it('GET /api/v1/admin/integrations returns honest not_configured status when keys are absent', async () => {
    const token = mockSession('super-admin', ['integrations.view']);
    const res = await request(app)
      .get('/api/v1/admin/integrations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const payments = (res.body.data as Array<{ id: string; status: string }>).find((i) => i.id === 'payments');
    expect(payments?.status).toBe('not_configured');
  });
});
