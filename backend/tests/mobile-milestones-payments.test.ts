import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { signMobileAccessToken } from '../src/utils/jwt';
import { validateMilestoneTotal } from '../src/modules/mobile/mobile-orders.routes';

const mockPrisma = vi.hoisted(() => ({
  mobileSession: { findUnique: vi.fn(), create: vi.fn() },
  user: { findFirst: vi.fn(), create: vi.fn() },
  customerProfile: { create: vi.fn() },
  workerProfile: { create: vi.fn(), update: vi.fn() },
  workerWallet: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
  job: { findFirst: vi.fn(), update: vi.fn() },
  bid: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  project: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
  projectMilestone: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  payment: { findUnique: vi.fn() },
  withdrawalRequest: { findUnique: vi.fn(), create: vi.fn() },
  ledgerEntry: { create: vi.fn() },
  notification: { create: vi.fn() },
  conversation: { upsert: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') return arg(mockPrisma);
    return Promise.all(arg as Promise<unknown>[]);
  })
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

import { createApp } from '../src/app';

function mockMobileAuth(role: 'CUSTOMER' | 'WORKER') {
  const token = signMobileAccessToken({ sub: 'mob-u1', sessionId: 'mob-s1', activeRole: role });
  mockPrisma.mobileSession.findUnique.mockResolvedValue({
    id: 'mob-s1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'mob-u1',
      email: 'user@paklabour.pk',
      fullName: 'Bilal Ahmad',
      accountType: role,
      activeRole: role,
      status: 'ACTIVE',
      deletedAt: null,
      customerProfile: { id: 'cust-1' },
      workerProfile: { id: 'work-1' }
    }
  });
  return token;
}

describe('Mobile Marketplace, Milestones & Payments API', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates milestone totals equal agreed project amount', () => {
    expect(
      validateMilestoneTotal(150000, [
        { amountPkr: 30000 },
        { amountPkr: 50000 },
        { amountPkr: 40000 },
        { amountPkr: 30000 }
      ])
    ).toBe(true);
    expect(validateMilestoneTotal(150000, [{ amountPkr: 30000 }, { amountPkr: 50000 }])).toBe(false);
  });

  it('POST /api/v1/auth/register rejects invalid Pakistani phone formats', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Tariq Mason',
      email: 'tariq@paklabour.pk',
      phone: '12345',
      password: 'Password123',
      accountType: 'WORKER'
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/jobs/:jobId/bids rejects proposal when milestones do not sum to total price', async () => {
    const token = mockMobileAuth('WORKER');
    mockPrisma.job.findFirst.mockResolvedValue({ id: 'job-1', status: 'OPEN', moderationStatus: 'APPROVED' });

    const res = await request(app)
      .post('/api/v1/jobs/job-1/bids')
      .set('Authorization', `Bearer ${token}`)
      .send({
        proposedAmountPkr: 100000,
        estimatedDurationDays: 14,
        proposedMilestones: [
          { title: 'Foundation', description: 'Dig and pour foundation', amountPkr: 40000 },
          { title: 'Brickwork', description: 'Build walls', amountPkr: 40000 }
        ]
      });

    expect(res.status).toBe(400);
  });

  it('POST /api/v1/orders/:orderId/milestones/:milestoneId/start blocks unfunded milestone', async () => {
    const token = mockMobileAuth('WORKER');
    mockPrisma.project.findUnique.mockResolvedValue({ id: 'ord-1', workerId: 'work-1' });
    mockPrisma.projectMilestone.findFirst.mockResolvedValue({
      id: 'ms-1',
      projectId: 'ord-1',
      status: 'AWAITING_FUNDING'
    });

    const res = await request(app)
      .post('/api/v1/orders/ord-1/milestones/ms-1/start')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(409);
  });

  it('POST /api/v1/payments/milestones/:milestoneId/initiate returns 503 when Easypaisa/JazzCash credentials are unconfigured', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.payment.findUnique.mockResolvedValue(null);
    mockPrisma.projectMilestone.findUnique.mockResolvedValue({
      id: 'ms-1',
      projectId: 'ord-1',
      amountPkr: 30000,
      status: 'AWAITING_FUNDING',
      project: { id: 'ord-1', customerId: 'cust-1', workerId: 'work-1', orderRef: 'PL-ORD-1' }
    });

    const res = await request(app)
      .post('/api/v1/payments/milestones/ms-1/initiate')
      .set('Authorization', `Bearer ${token}`)
      .send({ provider: 'EASYPAISA', idempotencyKey: 'idem-easy-12345' });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('POST /api/v1/worker/withdrawals prevents withdrawal exceeding available balance', async () => {
    const token = mockMobileAuth('WORKER');
    mockPrisma.withdrawalRequest.findUnique.mockResolvedValue(null);
    mockPrisma.workerWallet.upsert.mockResolvedValue({
      id: 'wal-1',
      workerId: 'work-1',
      availableBalancePkr: 15000
    });

    const res = await request(app)
      .post('/api/v1/worker/withdrawals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        amountPkr: 25000,
        method: 'JAZZCASH',
        accountTitle: 'Bilal Ahmad',
        accountNumber: '03001234567',
        idempotencyKey: 'wd-idem-12345'
      });

    expect(res.status).toBe(400);
  });

  it('POST /api/v1/bids/:bidId/reject allows job owner to reject pending bid and notify worker', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.bid.findUnique.mockResolvedValue({
      id: 'bid-1',
      status: 'PENDING',
      job: { id: 'job-1', title: 'Boundary Wall', customerId: 'cust-1' },
      worker: { userId: 'work-u1' }
    });
    mockPrisma.bid.update.mockResolvedValue({ id: 'bid-1', status: 'REJECTED' });
    mockPrisma.notification.create.mockResolvedValue({ id: 'notif-1' });

    const res = await request(app)
      .post('/api/v1/bids/bid-1/reject')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REJECTED');
  });

  it('POST /api/v1/bids/:bidId/withdraw allows owning worker to withdraw pending bid', async () => {
    const token = mockMobileAuth('WORKER');
    mockPrisma.bid.findUnique.mockResolvedValue({
      id: 'bid-2',
      workerId: 'work-1',
      status: 'PENDING'
    });
    mockPrisma.bid.update.mockResolvedValue({ id: 'bid-2', status: 'WITHDRAWN' });

    const res = await request(app)
      .post('/api/v1/bids/bid-2/withdraw')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('WITHDRAWN');
  });

  it('PATCH /api/v1/jobs/:id blocks editing a job that already has an active project', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.job.findFirst.mockResolvedValue({
      id: 'job-1',
      customerId: 'cust-1',
      isDraft: false,
      project: { id: 'ord-1' }
    });

    const res = await request(app)
      .patch('/api/v1/jobs/job-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated Title After Hiring' });

    expect(res.status).toBe(409);
  });

  it('POST /api/v1/conversations rejects unauthorized users not tied to the job', async () => {
    const token = mockMobileAuth('WORKER');
    mockPrisma.job.findFirst.mockResolvedValue({
      id: 'job-99',
      customerId: 'other-cust',
      project: { workerId: 'other-worker' },
      bids: []
    });

    const res = await request(app)
      .post('/api/v1/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ jobId: 'job-99' });

    expect(res.status).toBe(403);
  });
});
