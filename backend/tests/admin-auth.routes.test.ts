import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { hashPassword, signAccessToken } from '../src/utils/jwt';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn()
  },
  adminSession: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn()
  },
  loginAttempt: {
    create: vi.fn(),
    count: vi.fn()
  },
  auditLog: {
    create: vi.fn(),
    count: vi.fn(),
    findMany: vi.fn()
  },
  role: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn()
  },
  permission: {
    findMany: vi.fn()
  },
  $transaction: vi.fn(async (arg: unknown) => {
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    if (typeof arg === 'function') {
      return arg(mockPrisma);
    }
    return arg;
  }),
  $queryRaw: vi.fn()
}));

vi.mock('../src/config/prisma', () => ({
  prisma: mockPrisma
}));

import { createApp } from '../src/app';

describe('Admin Auth & RBAC API Routes', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/health returns ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('GET /api/v1/admin/auth/me rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/admin/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/admin/auth/login validates input format', async () => {
    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/admin/auth/login rejects invalid password and logs attempt', async () => {
    const passwordHash = await hashPassword('CorrectPass!2026');
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'super@paklabour.pk',
      fullName: 'Super Admin',
      passwordHash,
      accountType: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: null,
      adminProfile: {
        isActive: true,
        mfaEnabled: false,
        role: { id: 'r1', name: 'Super Admin', slug: 'super-admin', permissions: [] }
      }
    });

    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'super@paklabour.pk', password: 'WrongPassword!1' });

    expect(res.status).toBe(401);
    expect(mockPrisma.loginAttempt.create).toHaveBeenCalledOnce();
    expect(mockPrisma.auditLog.create).toHaveBeenCalledOnce();
  });

  it('POST /api/v1/admin/auth/login issues access token and refresh cookie for valid admin', async () => {
    const passwordHash = await hashPassword('StrongPass!2026');
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'super@paklabour.pk',
      fullName: 'Super Admin',
      avatarUrl: null,
      passwordHash,
      accountType: 'ADMIN',
      status: 'ACTIVE',
      deletedAt: null,
      adminProfile: {
        department: 'Governance',
        isActive: true,
        mfaEnabled: false,
        role: {
          id: 'r1',
          name: 'Super Admin',
          slug: 'super-admin',
          permissions: [{ permission: { key: 'dashboard.view' } }]
        }
      }
    });
    mockPrisma.adminSession.create.mockResolvedValue({});
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.loginAttempt.create.mockResolvedValue({});

    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'super@paklabour.pk', password: 'StrongPass!2026' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.user.role.slug).toBe('super-admin');
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('GET /api/v1/admin/roles denies Analyst lacking roles.view with 403', async () => {
    const token = signAccessToken({ sub: 'analyst-1', sessionId: 'sess-a', roleSlug: 'analyst' });
    mockPrisma.adminSession.findUnique.mockResolvedValue({
      id: 'sess-a',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'analyst-1',
        email: 'analyst@paklabour.pk',
        fullName: 'Analyst User',
        accountType: 'ADMIN',
        status: 'ACTIVE',
        deletedAt: null,
        adminProfile: {
          isActive: true,
          role: {
            id: 'role-analyst',
            name: 'Analyst',
            slug: 'analyst',
            permissions: [{ permission: { key: 'dashboard.view' } }]
          }
        }
      }
    });

    const res = await request(app)
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INSUFFICIENT_PERMISSIONS');
  });

  it('GET /api/v1/admin/roles allows Super Admin and returns roles', async () => {
    const token = signAccessToken({ sub: 'admin-1', sessionId: 'sess-s', roleSlug: 'super-admin' });
    mockPrisma.adminSession.findUnique.mockResolvedValue({
      id: 'sess-s',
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
            id: 'role-sa',
            name: 'Super Admin',
            slug: 'super-admin',
            permissions: []
          }
        }
      }
    });
    mockPrisma.role.findMany.mockResolvedValue([
      {
        id: 'role-sa',
        name: 'Super Admin',
        slug: 'super-admin',
        description: 'Full access',
        isSystem: true,
        _count: { admins: 1 },
        permissions: [],
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);

    const res = await request(app)
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].slug).toBe('super-admin');
  });

  it('POST /api/v1/admin/staff blocks non-super-admin from creating Super Admin', async () => {
    const token = signAccessToken({ sub: 'admin-2', sessionId: 'sess-2', roleSlug: 'admin' });
    mockPrisma.adminSession.findUnique.mockResolvedValue({
      id: 'sess-2',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'admin-2',
        email: 'admin@paklabour.pk',
        fullName: 'Regular Admin',
        accountType: 'ADMIN',
        status: 'ACTIVE',
        deletedAt: null,
        adminProfile: {
          isActive: true,
          role: {
            id: 'role-admin',
            name: 'Admin',
            slug: 'admin',
            permissions: [{ permission: { key: 'staff.manage' } }]
          }
        }
      }
    });
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.role.findUnique.mockResolvedValue({
      id: 'role-sa',
      name: 'Super Admin',
      slug: 'super-admin',
      permissions: []
    });

    const res = await request(app)
      .post('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Escalated User',
        email: 'escalated@paklabour.pk',
        roleId: 'role-sa',
        password: 'StrongPassword!2026'
      });

    expect(res.status).toBe(403);
  });
});
