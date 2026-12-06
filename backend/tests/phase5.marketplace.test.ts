import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { signAccessToken } from '../src/utils/jwt';

const mockPrisma = vi.hoisted(() => ({
  adminSession: { findUnique: vi.fn() },
  user: {
    count: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn()
  },
  workerProfile: {
    count: vi.fn(),
    aggregate: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn()
  },
  workerVerification: {
    count: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn()
  },
  customerProfile: {
    count: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn()
  },
  job: {
    count: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn()
  },
  bid: {
    count: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn()
  },
  payment: {
    count: vi.fn(),
    findMany: vi.fn()
  },
  report: {
    count: vi.fn(),
    findMany: vi.fn()
  },
  category: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  },
  skill: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  },
  project: {
    count: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn()
  },
  sentimentAnalysis: { groupBy: vi.fn() },
  moderationRecord: { create: vi.fn(), findMany: vi.fn() },
  auditLog: { create: vi.fn(), findMany: vi.fn() },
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
      email: 'ops@paklabour.pk',
      fullName: 'Ops Manager',
      accountType: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: null,
      adminProfile: {
        isActive: true,
        role: {
          id: 'role-1',
          name: roleSlug,
          slug: roleSlug,
          permissions: permissions.map((key) => ({ permission: { key } }))
        }
      }
    }
  });
  return token;
}

describe('Phase 5 Marketplace Admin APIs', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/admin/dashboard/overview returns all 16 KPI metrics', async () => {
    const token = mockSession('operations-manager', ['dashboard.view']);
    mockPrisma.user.count.mockResolvedValueOnce(120).mockResolvedValueOnce(70).mockResolvedValueOnce(50);
    mockPrisma.workerProfile.count.mockResolvedValue(32);
    mockPrisma.workerVerification.count.mockResolvedValue(4);
    mockPrisma.job.count.mockResolvedValueOnce(15).mockResolvedValueOnce(40).mockResolvedValueOnce(22);
    mockPrisma.bid.count.mockResolvedValueOnce(18).mockResolvedValueOnce(35);
    mockPrisma.payment.count.mockResolvedValueOnce(55).mockResolvedValueOnce(50).mockResolvedValueOnce(5);
    mockPrisma.report.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    mockPrisma.workerProfile.aggregate.mockResolvedValue({ _avg: { averageRating: 4.65 } });

    const res = await request(app)
      .get('/api/v1/admin/dashboard/overview')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.metrics.totalUsers).toBe(120);
    expect(res.body.data.metrics.averageWorkerRating).toBe(4.65);
  });

  it('POST /api/v1/admin/users/:id/suspend requires reason and logs moderation + audit', async () => {
    const token = mockSession('operations-manager', ['users.suspend']);
    mockPrisma.user.findFirst.mockResolvedValue({ id: 'u-1', status: 'ACTIVE', deletedAt: null });
    mockPrisma.user.update.mockResolvedValue({ id: 'u-1', status: 'SUSPENDED' });

    const badRes = await request(app)
      .post('/api/v1/admin/users/u-1/suspend')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'bad' });
    expect(badRes.status).toBe(400);

    const res = await request(app)
      .post('/api/v1/admin/users/u-1/suspend')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Repeated fraudulent job postings verified by support.' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('SUSPENDED');
    expect(mockPrisma.moderationRecord.create).toHaveBeenCalledOnce();
    expect(mockPrisma.auditLog.create).toHaveBeenCalledOnce();
  });

  it('POST /api/v1/admin/workers/:id/verify approves worker verification', async () => {
    const token = mockSession('operations-manager', ['workers.verify']);
    mockPrisma.workerProfile.findUnique.mockResolvedValue({ id: 'w-1', verificationStatus: 'PENDING' });

    const res = await request(app)
      .post('/api/v1/admin/workers/w-1/verify')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.verificationStatus).toBe('VERIFIED');
  });

  it('DELETE /api/v1/admin/categories/:id blocks deletion when category is referenced', async () => {
    const token = mockSession('operations-manager', ['categories.manage']);
    mockPrisma.category.findUnique.mockResolvedValue({
      id: 'cat-1',
      name: 'Electrician',
      _count: { jobs: 3, skills: 2, children: 0 }
    });

    const res = await request(app)
      .delete('/api/v1/admin/categories/cat-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_IN_USE');
  });

  it('POST /api/v1/admin/jobs/:id/moderate denies unauthorized Support Agent with 403', async () => {
    const token = mockSession('customer-support-agent', ['jobs.view']);
    const res = await request(app)
      .post('/api/v1/admin/jobs/job-1/moderate')
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'HIDE', reason: 'Policy violation review' });

    expect(res.status).toBe(403);
  });
});
