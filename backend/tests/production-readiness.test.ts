import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { signMobileAccessToken } from '../src/utils/jwt';
import { STORAGE_CATEGORIES } from '../src/modules/storage/storage.constants';
import { canReadFile } from '../src/modules/storage/storage.service';

const mockPrisma = vi.hoisted(() => ({
  mobileSession: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  user: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  customerProfile: { findUnique: vi.fn() },
  workerProfile: { findUnique: vi.fn(), update: vi.fn() },
  workerPaymentMethod: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn()
  },
  project: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn().mockResolvedValue(0), update: vi.fn() },
  projectMilestone: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  directPayment: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  directPaymentAuditLog: { create: vi.fn() },
  dispute: { create: vi.fn().mockResolvedValue({ id: 'disp-1' }), updateMany: vi.fn() },
  platformSetting: { findMany: vi.fn().mockResolvedValue([]) },
  conversation: { findUnique: vi.fn(), update: vi.fn() },
  message: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  notification: { findUnique: vi.fn(), create: vi.fn() },
  deviceToken: { upsert: vi.fn(), updateMany: vi.fn() },
  fileAsset: { findUnique: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') return arg(mockPrisma);
    return Promise.all(arg as Promise<unknown>[]);
  })
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

import { createApp } from '../src/app';

function mockAuth(role: 'CUSTOMER' | 'WORKER', overrides: Partial<{ userId: string; custId: string; workId: string }> = {}) {
  const userId = overrides.userId ?? (role === 'CUSTOMER' ? 'cust-user-1' : 'work-user-1');
  const custId = overrides.custId ?? 'cust-prof-1';
  const workId = overrides.workId ?? 'work-prof-1';
  const token = signMobileAccessToken({ sub: userId, sessionId: 'sess-1', activeRole: role });

  mockPrisma.mobileSession.findUnique.mockResolvedValue({
    id: 'sess-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: userId,
      email: `${role.toLowerCase()}@paklabour.pk`,
      fullName: role === 'CUSTOMER' ? 'Bilal Customer' : 'Ustad Tariq',
      accountType: role,
      activeRole: role,
      status: 'ACTIVE',
      deletedAt: null,
      customerProfile: role === 'CUSTOMER' ? { id: custId } : null,
      workerProfile: role === 'WORKER' ? { id: workId } : null
    }
  });
  return token;
}

describe('PakLabour Production Readiness: Direct Payments, Idempotent Chat, Voice, Push & Security', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ---------------------------------------------------------------------------
  // 1. Direct JazzCash / Easypaisa Worker Payment Methods & Security
  // ---------------------------------------------------------------------------

  it('rejects JazzCash payment method with invalid Pakistani mobile number or missing ownership confirmation', async () => {
    const token = mockAuth('WORKER');

    const badPhone = await request(app)
      .post('/api/v1/worker/payment-methods')
      .set('Authorization', `Bearer ${token}`)
      .send({
        method: 'JAZZCASH',
        accountTitle: 'Ustad Tariq',
        accountNumber: '12345',
        ownershipConfirmed: true
      });
    expect(badPhone.status).toBe(400);

    const noConfirm = await request(app)
      .post('/api/v1/worker/payment-methods')
      .set('Authorization', `Bearer ${token}`)
      .send({
        method: 'EASYPAISA',
        accountTitle: 'Ustad Tariq',
        accountNumber: '03001234567',
        ownershipConfirmed: false
      });
    expect(noConfirm.status).toBe(400);
  });

  it('saves and updates JazzCash/Easypaisa worker payment methods with normalized Pakistani number', async () => {
    const token = mockAuth('WORKER');
    mockPrisma.workerPaymentMethod.count.mockResolvedValue(0);
    mockPrisma.workerPaymentMethod.create.mockResolvedValue({
      id: 'pm-1',
      workerId: 'work-prof-1',
      method: 'JAZZCASH',
      accountTitle: 'Ustad Tariq',
      accountNumber: '03001234567',
      ownershipConfirmed: true,
      isDefault: true
    });

    const created = await request(app)
      .post('/api/v1/worker/payment-methods')
      .set('Authorization', `Bearer ${token}`)
      .send({
        method: 'JAZZCASH',
        accountTitle: 'Ustad Tariq',
        accountNumber: '+923001234567',
        ownershipConfirmed: true,
        isDefault: true
      });
    expect(created.status).toBe(201);
    expect(mockPrisma.workerPaymentMethod.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accountNumber: '03001234567', ownershipConfirmed: true })
      })
    );

    mockPrisma.workerPaymentMethod.findFirst.mockResolvedValue({
      id: 'pm-1',
      workerId: 'work-prof-1',
      method: 'JAZZCASH',
      accountTitle: 'Ustad Tariq',
      accountNumber: '03001234567'
    });
    mockPrisma.workerPaymentMethod.update.mockResolvedValue({
      id: 'pm-1',
      accountTitle: 'Tariq Mahmood',
      accountNumber: '03011234567'
    });

    const updated = await request(app)
      .patch('/api/v1/worker/payment-methods/pm-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountTitle: 'Tariq Mahmood', accountNumber: '03011234567' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.accountTitle).toBe('Tariq Mahmood');
  });

  it('restricts viewing order payment details exclusively to the accepted order customer', async () => {
    const workerToken = mockAuth('WORKER');
    mockPrisma.project.findUnique.mockResolvedValue({
      id: 'ord-1',
      customerId: 'cust-prof-1',
      workerId: 'work-prof-1',
      milestones: [],
      customer: { user: { id: 'cust-user-1', fullName: 'Bilal' } },
      worker: { user: { id: 'work-user-1', fullName: 'Tariq' } }
    });

    const asWorker = await request(app)
      .get('/api/v1/orders/ord-1/payment-methods')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(asWorker.status).toBe(403);

    const custToken = mockAuth('CUSTOMER');
    mockPrisma.workerPaymentMethod.findMany.mockResolvedValue([
      { id: 'pm-1', method: 'EASYPAISA', accountTitle: 'Tariq', accountNumber: '03451234567' }
    ]);
    const asCust = await request(app)
      .get('/api/v1/orders/ord-1/payment-methods')
      .set('Authorization', `Bearer ${custToken}`);
    expect(asCust.status).toBe(200);
    expect(asCust.body.data.methods).toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // 2. Milestone Payment Lifecycle, Server Amount Authority & Milestone Locking
  // ---------------------------------------------------------------------------

  it('ignores client amount on payment report, uses DB milestone amount, and prevents duplicate confirmation', async () => {
    const custToken = mockAuth('CUSTOMER');
    mockPrisma.directPayment.findUnique.mockResolvedValue(null);
    mockPrisma.project.findUnique.mockResolvedValue({
      id: 'ord-1',
      orderRef: 'PL-ORD-1',
      jobId: 'job-1',
      customerId: 'cust-prof-1',
      workerId: 'work-prof-1',
      agreedAmountPkr: 50000,
      customer: { userId: 'cust-user-1', user: { id: 'cust-user-1', fullName: 'Bilal' } },
      worker: { userId: 'work-user-1', user: { id: 'work-user-1', fullName: 'Tariq' } },
      milestones: [
        {
          id: 'ms-1',
          sequenceNumber: 1,
          title: 'Foundation',
          amountPkr: 20000,
          status: 'APPROVED',
          paymentStatus: 'UNPAID'
        }
      ]
    });
    mockPrisma.projectMilestone.findFirst.mockResolvedValue({
      id: 'ms-1',
      title: 'Brickwork',
      amountPkr: 20000,
      status: 'APPROVED',
      paymentStatus: 'UNPAID'
    });
    mockPrisma.directPayment.create.mockResolvedValue({
      id: 'dp-1',
      projectId: 'ord-1',
      milestoneId: 'ms-1',
      amountPkr: 20000,
      method: 'JAZZCASH',
      status: 'PAYMENT_REPORTED'
    });
    mockPrisma.notification.create.mockResolvedValue({ id: 'n-1' });
    mockPrisma.user.findUnique.mockResolvedValue({ pushEnabled: false, deviceTokens: [] });

    const reportRes = await request(app)
      .post('/api/v1/orders/ord-1/payments/report')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        milestoneId: 'ms-1',
        method: 'JAZZCASH',
        amountPkr: 1, // Attempted tampering; server must ignore
        transactionRef: 'TID-998877',
        idempotencyKey: 'idem-report-001'
      });

    expect(reportRes.status).toBe(201);
    expect(mockPrisma.directPayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amountPkr: 20000, transactionRef: 'TID-998877' })
      })
    );

    // Worker confirms receipt -> unlocks milestone 2 and marks MANUAL_WORKER_CONFIRMATION
    const workerToken = mockAuth('WORKER');
    mockPrisma.directPayment.findFirst.mockResolvedValue({
      id: 'dp-1',
      projectId: 'ord-1',
      milestoneId: 'ms-1',
      status: 'PAYMENT_REPORTED'
    });
    mockPrisma.directPayment.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.directPayment.findUnique.mockResolvedValue({
      id: 'dp-1',
      status: 'CONFIRMED',
      confirmationMethod: 'MANUAL_WORKER_CONFIRMATION'
    });
    mockPrisma.directPayment.update.mockResolvedValue({
      id: 'dp-1',
      status: 'CONFIRMED',
      confirmationMethod: 'MANUAL_WORKER_CONFIRMATION'
    });
    mockPrisma.projectMilestone.update.mockResolvedValue({
      id: 'ms-1',
      sequenceNumber: 1,
      status: 'APPROVED',
      paymentStatus: 'CONFIRMED'
    });
    mockPrisma.projectMilestone.findMany.mockResolvedValue([
      { id: 'ms-1', status: 'APPROVED', paymentStatus: 'CONFIRMED' },
      { id: 'ms-2', status: 'DRAFT', paymentStatus: 'UNPAID' }
    ]);

    const confirmRes = await request(app)
      .post('/api/v1/orders/ord-1/payments/dp-1/confirm')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.confirmationMethod).toBe('MANUAL_WORKER_CONFIRMATION');
    expect(mockPrisma.projectMilestone.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ sequenceNumber: 2, status: 'DRAFT' }),
        data: expect.objectContaining({ status: 'IN_PROGRESS' })
      })
    );

    // Duplicate confirmation must be rejected with 409
    mockPrisma.directPayment.findFirst.mockResolvedValue({
      id: 'dp-1',
      projectId: 'ord-1',
      status: 'CONFIRMED'
    });
    const dupConfirm = await request(app)
      .post('/api/v1/orders/ord-1/payments/dp-1/confirm')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(dupConfirm.status).toBe(409);
  });

  it('allows worker to report payment not received (dispute) and blocks next milestone prematurely', async () => {
    const workerToken = mockAuth('WORKER');
    mockPrisma.project.findUnique.mockResolvedValue({
      id: 'ord-1',
      orderRef: 'PL-ORD-1',
      jobId: 'job-1',
      customerId: 'cust-prof-1',
      workerId: 'work-prof-1',
      milestones: [],
      customer: { userId: 'cust-user-1' },
      worker: { userId: 'work-user-1' }
    });
    mockPrisma.directPayment.findFirst.mockResolvedValue({
      id: 'dp-2',
      projectId: 'ord-1',
      milestoneId: 'ms-1',
      status: 'PAYMENT_REPORTED'
    });
    mockPrisma.directPayment.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.directPayment.findUnique.mockResolvedValue({
      id: 'dp-1',
      status: 'CONFIRMED',
      confirmationMethod: 'MANUAL_WORKER_CONFIRMATION'
    });
    mockPrisma.directPayment.update.mockResolvedValue({
      id: 'dp-2',
      status: 'DISPUTED',
      disputeReason: 'No JazzCash SMS received',
      disputedAt: new Date()
    });
    mockPrisma.user.findUnique.mockResolvedValue({ pushEnabled: false, deviceTokens: [] });

    const disputeRes = await request(app)
      .post('/api/v1/orders/ord-1/payments/dp-2/dispute')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ reason: 'No JazzCash SMS received' });
    expect(disputeRes.status).toBe(200);
    expect(disputeRes.body.data.status).toBe('DISPUTED');

    // Milestone 2 cannot be started while Milestone 1 payment is unconfirmed
    mockPrisma.projectMilestone.findFirst
      .mockResolvedValueOnce({ id: 'ms-2', projectId: 'ord-1', sequenceNumber: 2, status: 'DRAFT' })
      .mockResolvedValueOnce({ id: 'ms-1', sequenceNumber: 1, status: 'APPROVED', paymentStatus: 'DISPUTED' });

    const startMs2 = await request(app)
      .post('/api/v1/orders/ord-1/milestones/ms-2/start')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(startMs2.status).toBe(409);
  });

  // ---------------------------------------------------------------------------
  // 3. Idempotent Chat Messaging, Voice Messages & Access Control
  // ---------------------------------------------------------------------------

  it('prevents duplicate message creation on repeated clientMessageId and P2002 race', async () => {
    const token = mockAuth('CUSTOMER');
    mockPrisma.conversation.findUnique.mockResolvedValue({
      id: 'conv-1',
      type: 'DIRECT',
      participants: [{ userId: 'cust-user-1' }, { userId: 'work-user-1' }],
      job: null
    });

    const savedMsg = {
      id: 'msg-1',
      conversationId: 'conv-1',
      senderId: 'cust-user-1',
      clientMessageId: 'cli-uuid-1234',
      messageType: 'TEXT',
      body: 'Salam Ustad',
      sender: { id: 'cust-user-1', fullName: 'Bilal Customer', avatarUrl: null }
    };

    // First send: creates new row (201)
    mockPrisma.message.findFirst.mockResolvedValueOnce(null);
    mockPrisma.message.create.mockResolvedValueOnce(savedMsg);
    mockPrisma.user.findUnique.mockResolvedValue({ pushEnabled: false, deviceTokens: [] });

    const first = await request(app)
      .post('/api/v1/conversations/conv-1/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ clientMessageId: 'cli-uuid-1234', body: 'Salam Ustad' });
    expect(first.status).toBe(201);
    expect(first.body.data.id).toBe('msg-1');

    // Retry with same clientMessageId: returns existing row (200) without create()
    mockPrisma.message.findFirst.mockResolvedValueOnce(savedMsg);
    const retry = await request(app)
      .post('/api/v1/conversations/conv-1/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ clientMessageId: 'cli-uuid-1234', body: 'Salam Ustad' });
    expect(retry.status).toBe(200);
    expect(retry.body.data.id).toBe('msg-1');
    expect(mockPrisma.message.create).toHaveBeenCalledTimes(1);

    // Concurrent race hitting Prisma P2002: recovers winning row cleanly (200)
    mockPrisma.message.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(savedMsg);
    mockPrisma.message.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '6.19.3'
      })
    );
    const race = await request(app)
      .post('/api/v1/conversations/conv-1/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ clientMessageId: 'cli-uuid-1234', body: 'Salam Ustad' });
    expect(race.status).toBe(200);
    expect(race.body.data.id).toBe('msg-1');
  });

  it('supports private voice messages and blocks non-participants from conversation', async () => {
    const token = mockAuth('WORKER');
    mockPrisma.conversation.findUnique.mockResolvedValueOnce({
      id: 'conv-1',
      type: 'DIRECT',
      participants: [{ userId: 'cust-user-1' }, { userId: 'work-user-1' }],
      job: null
    });
    mockPrisma.message.findFirst.mockResolvedValue(null);
    mockPrisma.message.create.mockResolvedValue({
      id: 'msg-voice-1',
      conversationId: 'conv-1',
      senderId: 'work-user-1',
      clientMessageId: 'cli-voice-1234',
      messageType: 'VOICE',
      body: 'Voice message',
      audioUrl: 'https://api.paklabour.pk/api/v1/storage/files/f-1/content',
      audioFileId: 'f-1',
      audioMimeType: 'audio/mp4',
      audioDurationSec: 14,
      sender: { id: 'work-user-1', fullName: 'Ustad Tariq', avatarUrl: null }
    });
    mockPrisma.user.findUnique.mockResolvedValue({ pushEnabled: false, deviceTokens: [] });

    const voiceRes = await request(app)
      .post('/api/v1/conversations/conv-1/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientMessageId: 'cli-voice-1234',
        messageType: 'VOICE',
        audioUrl: 'https://api.paklabour.pk/api/v1/storage/files/f-1/content',
        audioFileId: 'f-1',
        audioMimeType: 'audio/mp4',
        audioDurationSec: 14
      });
    expect(voiceRes.status).toBe(201);
    expect(voiceRes.body.data.messageType).toBe('VOICE');

    // Outsider cannot read messages
    const outsiderToken = mockAuth('CUSTOMER', { userId: 'outsider-1', custId: 'cust-other' });
    mockPrisma.conversation.findUnique.mockResolvedValueOnce({
      id: 'conv-1',
      type: 'DIRECT',
      participants: [{ userId: 'cust-user-1' }, { userId: 'work-user-1' }],
      job: null
    });
    const forbidden = await request(app)
      .get('/api/v1/conversations/conv-1/messages')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(forbidden.status).toBe(403);
  });

  // ---------------------------------------------------------------------------
  // 4. Storage Privacy, Device Tokens, Preferences & Account Deletion
  // ---------------------------------------------------------------------------

  it('configures private voice storage and restricts private QR access to accepted order customer', async () => {
    expect(STORAGE_CATEGORIES['chat-voice'].visibility).toBe('PRIVATE');
    expect(STORAGE_CATEGORIES['chat-voice'].mimeTypes).toContain('audio/mp4');
    expect(STORAGE_CATEGORIES['worker-payment-qr'].visibility).toBe('PRIVATE');

    const qrAsset = {
      id: 'f-qr-1',
      ownerId: 'work-user-1',
      objectKey: 'payment-qr/work-user-1/qr.png',
      bucket: 'paklabour-storage',
      originalFilename: 'qr.png',
      mimeType: 'image/png',
      sizeBytes: 1024,
      category: 'worker-payment-qr',
      entityType: null,
      entityId: null,
      visibility: 'PRIVATE',
      status: 'UPLOADED',
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null
    } as const;

    mockPrisma.workerProfile.findUnique.mockResolvedValue({ id: 'work-prof-1' });
    mockPrisma.project.findFirst.mockResolvedValueOnce(null);
    expect(
      await canReadFile(qrAsset, { userId: 'random-cust', customerProfileId: 'cust-other' })
    ).toBe(false);

    mockPrisma.project.findFirst.mockResolvedValueOnce({ id: 'ord-1' });
    expect(
      await canReadFile(qrAsset, { userId: 'cust-user-1', customerProfileId: 'cust-prof-1' })
    ).toBe(true);
  });

  it('registers/removes device tokens, updates notification preferences, and deactivates on account deletion', async () => {
    const token = mockAuth('CUSTOMER');
    mockPrisma.deviceToken.upsert.mockResolvedValue({
      id: 'dt-1',
      token: 'fcm-device-token-12345',
      platform: 'ANDROID',
      isActive: true
    });

    const reg = await request(app)
      .post('/api/v1/notifications/device-token')
      .set('Authorization', `Bearer ${token}`)
      .send({ token: 'fcm-device-token-12345', platform: 'ANDROID' });
    expect(reg.status).toBe(200);

    mockPrisma.user.update.mockResolvedValue({
      pushEnabled: true,
      messagePreviewOnLockScreen: false
    });
    const prefs = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ pushEnabled: true, messagePreviewOnLockScreen: false });
    expect(prefs.status).toBe(200);
    expect(prefs.body.data.messagePreviewOnLockScreen).toBe(false);

    const del = await request(app)
      .delete('/api/v1/auth/account')
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(200);
    expect(mockPrisma.deviceToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'cust-user-1', isActive: true },
        data: { isActive: false }
      })
    );
  });
});

