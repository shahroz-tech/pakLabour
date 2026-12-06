import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { signAccessToken } from '../src/utils/jwt';

const mockPrisma = vi.hoisted(() => ({
  adminSession: { findUnique: vi.fn() },
  payment: {
    count: vi.fn(),
    aggregate: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn()
  },
  paymentAuditLog: { create: vi.fn() },
  project: { findUnique: vi.fn() },
  review: {
    count: vi.fn(),
    aggregate: vi.fn(),
    groupBy: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn()
  },
  sentimentAnalysis: { groupBy: vi.fn() },
  moderationRecord: { create: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') return arg(mockPrisma);
    return Promise.all(arg as Promise<unknown>[]);
  })
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

import { createApp } from '../src/app';

function mockSession(roleSlug: string, permissions: string[]) {
  const token = signAccessToken({ sub: 'fin-1', sessionId: 'sess-f', roleSlug });
  mockPrisma.adminSession.findUnique.mockResolvedValue({
    id: 'sess-f',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'fin-1',
      email: 'finance@paklabour.pk',
      fullName: 'Finance Lead',
      accountType: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: null,
      adminProfile: {
        isActive: true,
        role: {
          id: 'role-f',
          name: roleSlug,
          slug: roleSlug,
          permissions: permissions.map((key) => ({ permission: { key } }))
        }
      }
    }
  });
  return token;
}

describe('Phase 6 Finance & Trust APIs', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/admin/payments/analytics separates GMV from platform revenue', async () => {
    const token = mockSession('finance-manager', ['payments.view']);
    mockPrisma.payment.count.mockResolvedValue(10);
    mockPrisma.payment.aggregate.mockResolvedValue({
      _sum: { amountPkr: 250000, platformFeePkr: 12500 }
    });

    const res = await request(app)
      .get('/api/v1/admin/payments/analytics')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.grossTransactionVolumePkr).toBe(250000);
    expect(res.body.data.platformFeeRevenuePkr).toBe(12500);
    expect(res.body.data.providerConfigured).toBe(false);
  });

  it('POST /api/v1/admin/payments/cash is idempotent by idempotencyKey', async () => {
    const token = mockSession('finance-manager', ['payments.manage']);
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-existing',
      idempotencyKey: 'cash-key-1234',
      status: 'SUCCEEDED'
    });

    const res = await request(app)
      .post('/api/v1/admin/payments/cash')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId: 'proj-1',
        amountPkr: 5000,
        idempotencyKey: 'cash-key-1234'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe('pay-existing');
    expect(mockPrisma.payment.create).not.toHaveBeenCalled();
  });

  it('POST /api/v1/admin/payments/:id/refund blocks online refund when gateway unconfigured', async () => {
    const token = mockSession('finance-manager', ['payments.refund']);
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-card-1',
      method: 'CARD',
      status: 'SUCCEEDED'
    });

    const res = await request(app)
      .post('/api/v1/admin/payments/pay-card-1/refund')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Customer requested cancellation' });

    expect(res.status).toBe(400);
  });

  it('POST /api/v1/admin/reviews/:id/moderate hides review without modifying comment or rating', async () => {
    const token = mockSession('content-moderator', ['reviews.moderate']);
    mockPrisma.review.findUnique.mockResolvedValue({
      id: 'rev-1',
      rating: 1,
      comment: 'Abusive text',
      moderationStatus: 'APPROVED'
    });
    mockPrisma.review.update.mockResolvedValue({ id: 'rev-1', moderationStatus: 'HIDDEN' });

    const res = await request(app)
      .post('/api/v1/admin/reviews/rev-1/moderate')
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'HIDE', reason: 'Contains abusive language violating guidelines' });

    expect(res.status).toBe(200);
    expect(res.body.data.moderationStatus).toBe('HIDDEN');
    expect(mockPrisma.review.update).toHaveBeenCalledWith({
      where: { id: 'rev-1' },
      data: { moderationStatus: 'HIDDEN' }
    });
  });
});
