import { Router } from 'express';
import { AccountStatus, AccountType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { toCsv } from '../../utils/csv';
import { recordAuditLog } from '../audit-logs/audit.service';

const usersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  accountType: z.nativeEnum(AccountType).optional(),
  status: z.nativeEnum(AccountStatus).optional(),
  city: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional()
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(20).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  province: z.string().trim().max(80).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional()
});

const moderationReasonSchema = z.object({
  reason: z.string().trim().min(5, 'A clear administrative reason (min 5 chars) is required').max(500)
});

const noteSchema = z.object({
  note: z.string().trim().min(2).max(1000)
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get(
  '/',
  requirePermission('users.view'),
  validate({ query: usersQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof usersQuerySchema>;
      const where: Prisma.UserWhereInput = {
        deletedAt: null,
        ...(q.accountType ? { accountType: q.accountType } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
        ...(q.from || q.to
          ? {
              createdAt: {
                ...(q.from ? { gte: new Date(q.from) } : {}),
                ...(q.to ? { lte: new Date(q.to) } : {})
              }
            }
          : {}),
        ...(q.search
          ? {
              OR: [
                { fullName: { contains: q.search, mode: 'insensitive' } },
                { email: { contains: q.search, mode: 'insensitive' } },
                { phone: { contains: q.search, mode: 'insensitive' } }
              ]
            }
          : {})
      };

      const [total, users] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            accountType: true,
            status: true,
            emailVerified: true,
            phoneVerified: true,
            city: true,
            province: true,
            lastLoginAt: true,
            createdAt: true,
            workerProfile: { select: { verificationStatus: true } }
          }
        })
      ]);

      sendSuccess(res, users, 200, {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.limit))
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.get('/export', requirePermission('users.export'), async (req, res, next) => {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        accountType: true,
        status: true,
        city: true,
        createdAt: true
      }
    });

    await recordAuditLog({
      actorId: req.admin.userId,
      actorRole: req.admin.roleSlug,
      action: 'USERS_EXPORTED',
      resourceType: 'User',
      correlationId: req.requestId,
      ipAddress: req.ip,
      metadata: { exportedCount: users.length }
    });

    const csv = toCsv(
      ['ID', 'Full Name', 'Email', 'Phone', 'Account Type', 'Status', 'City', 'Registered At'],
      users.map((u) => [
        u.id,
        u.fullName,
        u.email,
        u.phone ?? '',
        u.accountType,
        u.status,
        u.city ?? '',
        u.createdAt.toISOString()
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pak-labour-users.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

usersRouter.get(
  '/:id',
  requirePermission('users.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const user = await prisma.user.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          accountType: true,
          status: true,
          emailVerified: true,
          phoneVerified: true,
          avatarUrl: true,
          city: true,
          province: true,
          address: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          customerProfile: {
            include: {
              jobs: { orderBy: { createdAt: 'desc' }, take: 10 },
              projects: { orderBy: { createdAt: 'desc' }, take: 10 },
              reviews: { orderBy: { createdAt: 'desc' }, take: 10 }
            }
          },
          workerProfile: {
            include: {
              skills: { include: { skill: true } },
              bids: { orderBy: { createdAt: 'desc' }, take: 10, include: { job: { select: { title: true } } } },
              projects: { orderBy: { createdAt: 'desc' }, take: 10 },
              reviews: { orderBy: { createdAt: 'desc' }, take: 10 }
            }
          },
          loginAttempts: { orderBy: { createdAt: 'desc' }, take: 10 },
          reportsReceived: { orderBy: { createdAt: 'desc' }, take: 10 },
          adminNotesTarget: {
            orderBy: { createdAt: 'desc' },
            include: { author: { select: { id: true, fullName: true } } }
          }
        }
      });

      if (!user) {
        throw new NotFoundError('User not found');
      }

      const [moderationHistory, auditHistory] = await Promise.all([
        prisma.moderationRecord.findMany({
          where: { targetType: 'User', targetId: id },
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: { actor: { select: { fullName: true } } }
        }),
        prisma.auditLog.findMany({
          where: { resourceType: 'User', resourceId: id },
          orderBy: { createdAt: 'desc' },
          take: 20
        })
      ]);

      const timeline = [
        {
          id: `reg-${user.id}`,
          source: 'USER' as const,
          type: 'REGISTRATION',
          description: `Account registered as ${user.accountType}`,
          timestamp: user.createdAt
        },
        ...moderationHistory.map((m) => ({
          id: m.id,
          source: 'ADMIN' as const,
          type: m.action,
          description: `${m.action}: ${m.reason} (by ${m.actor.fullName})`,
          timestamp: m.createdAt
        }))
      ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      sendSuccess(res, {
        ...user,
        moderationHistory,
        auditHistory,
        timeline
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.patch(
  '/:id',
  requirePermission('users.update'),
  validate({ params: idParamSchema, body: updateUserSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.user.findFirst({ where: { id, deletedAt: null } });
      if (!existing) throw new NotFoundError('User not found');

      const updated = await prisma.user.update({
        where: { id },
        data: req.body,
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          city: true,
          province: true,
          address: true,
          status: true
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'USER_UPDATED',
        resourceType: 'User',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: req.body
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

async function handleStatusAction(
  userId: string,
  targetStatus: AccountStatus,
  actionName: string,
  reason: string,
  actor: { userId: string; roleSlug: string },
  correlationId?: string,
  ipAddress?: string
) {
  const existing = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
  if (!existing) throw new NotFoundError('User not found');

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: userId },
      data: { status: targetStatus },
      select: { id: true, status: true }
    });
    await tx.moderationRecord.create({
      data: {
        actorId: actor.userId,
        targetType: 'User',
        targetId: userId,
        action: actionName,
        reason,
        previousData: { status: existing.status },
        newData: { status: targetStatus }
      }
    });
    return u;
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: actionName,
    resourceType: 'User',
    resourceId: userId,
    correlationId,
    ipAddress,
    metadata: { reason, previousStatus: existing.status, newStatus: targetStatus }
  });

  return updated;
}

usersRouter.post(
  '/:id/suspend',
  requirePermission('users.suspend'),
  validate({ params: idParamSchema, body: moderationReasonSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const result = await handleStatusAction(
        String(req.params.id),
        'SUSPENDED',
        'USER_SUSPENDED',
        req.body.reason,
        req.admin,
        req.requestId,
        req.ip
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  '/:id/restrict',
  requirePermission('users.suspend'),
  validate({ params: idParamSchema, body: moderationReasonSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const result = await handleStatusAction(
        String(req.params.id),
        'RESTRICTED',
        'USER_RESTRICTED',
        req.body.reason,
        req.admin,
        req.requestId,
        req.ip
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  '/:id/reactivate',
  requirePermission('users.suspend'),
  validate({ params: idParamSchema, body: moderationReasonSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const result = await handleStatusAction(
        String(req.params.id),
        'ACTIVE',
        'USER_REACTIVATED',
        req.body.reason,
        req.admin,
        req.requestId,
        req.ip
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  '/:id/notes',
  requirePermission('users.update'),
  validate({ params: idParamSchema, body: noteSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const note = await prisma.adminNote.create({
        data: {
          authorId: req.admin.userId,
          targetUserId: String(req.params.id),
          note: req.body.note
        },
        include: { author: { select: { id: true, fullName: true } } }
      });
      sendSuccess(res, note, 201);
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.delete(
  '/:id',
  requirePermission('users.delete'),
  validate({ params: idParamSchema, body: moderationReasonSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.user.findFirst({ where: { id, deletedAt: null } });
      if (!existing) throw new NotFoundError('User not found');

      await prisma.user.update({
        where: { id },
        data: { status: 'DEACTIVATED', deletedAt: new Date() }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'USER_SOFT_DELETED',
        resourceType: 'User',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { reason: req.body.reason }
      });

      sendSuccess(res, { deleted: true, id });
    } catch (err) {
      next(err);
    }
  }
);
