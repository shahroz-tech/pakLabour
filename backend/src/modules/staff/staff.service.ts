import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { hashPassword } from '../../utils/jwt';
import { AuthenticatedAdmin } from '../../types/express';
import { recordAuditLog } from '../audit-logs/audit.service';

export async function listStaff(query: {
  page: number;
  limit: number;
  search?: string;
  roleId?: string;
  isActive?: boolean;
}) {
  const where: Prisma.UserWhereInput = {
    accountType: 'ADMIN',
    deletedAt: null,
    adminProfile: {
      is: {
        ...(query.roleId ? { roleId: query.roleId } : {}),
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {})
      }
    },
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } }
          ]
        }
      : {})
  };

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        adminProfile: {
          select: {
            id: true,
            department: true,
            isActive: true,
            mfaEnabled: true,
            role: {
              select: { id: true, name: true, slug: true }
            }
          }
        }
      }
    })
  ]);

  return {
    items: items.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      status: u.status,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      department: u.adminProfile?.department ?? null,
      isActive: u.adminProfile?.isActive ?? false,
      mfaEnabled: u.adminProfile?.mfaEnabled ?? false,
      role: u.adminProfile?.role ?? null
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function createStaffMember(
  input: {
    fullName: string;
    email: string;
    phone?: string;
    roleId: string;
    department?: string;
    password: string;
  },
  actor: AuthenticatedAdmin,
  ctx: { correlationId?: string; ipAddress?: string }
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const targetRole = await prisma.role.findUnique({
    where: { id: input.roleId },
    include: { permissions: { include: { permission: true } } }
  });
  if (!targetRole) {
    throw new NotFoundError('Selected role does not exist');
  }

  if (actor.roleSlug !== 'super-admin') {
    if (targetRole.slug === 'super-admin') {
      throw new ForbiddenError('Only Super Admin can provision Super Admin accounts');
    }
    const actorPerms = new Set(actor.permissions);
    const exceedsPrivilege = targetRole.permissions.some((rp) => !actorPerms.has(rp.permission.key));
    if (exceedsPrivilege) {
      throw new ForbiddenError('Cannot assign a role whose permissions exceed your own privileges');
    }
  }

  const passwordHash = await hashPassword(input.password);

  const created = await prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      accountType: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      adminProfile: {
        create: {
          roleId: targetRole.id,
          department: input.department,
          isActive: true
        }
      }
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      adminProfile: {
        select: {
          department: true,
          isActive: true,
          role: { select: { id: true, name: true, slug: true } }
        }
      }
    }
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'STAFF_CREATED',
    resourceType: 'Staff',
    resourceId: created.id,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress,
    metadata: { email: created.email, roleSlug: targetRole.slug }
  });

  return created;
}

export async function updateStaffMember(
  targetUserId: string,
  input: { fullName?: string; department?: string | null; roleId?: string; isActive?: boolean },
  actor: AuthenticatedAdmin,
  ctx: { correlationId?: string; ipAddress?: string }
) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: { adminProfile: { include: { role: true } } }
  });

  if (!target || target.accountType !== 'ADMIN' || !target.adminProfile || target.deletedAt !== null) {
    throw new NotFoundError('Staff member not found');
  }

  if (target.adminProfile.role.slug === 'super-admin' && actor.roleSlug !== 'super-admin') {
    throw new ForbiddenError('Only Super Admin can modify a Super Admin account');
  }

  if (targetUserId === actor.userId && input.roleId && input.roleId !== target.adminProfile.roleId) {
    throw new ForbiddenError('Administrators cannot change their own role');
  }

  if (targetUserId === actor.userId && input.isActive === false) {
    throw new ForbiddenError('Administrators cannot deactivate their own account');
  }

  if (input.roleId) {
    const newRole = await prisma.role.findUnique({
      where: { id: input.roleId },
      include: { permissions: { include: { permission: true } } }
    });
    if (!newRole) {
      throw new NotFoundError('Target role not found');
    }
    if (actor.roleSlug !== 'super-admin') {
      if (newRole.slug === 'super-admin') {
        throw new ForbiddenError('Only Super Admin can assign the Super Admin role');
      }
      const actorPerms = new Set(actor.permissions);
      if (newRole.permissions.some((rp) => !actorPerms.has(rp.permission.key))) {
        throw new ForbiddenError('Cannot assign a role exceeding your own permissions');
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    if (input.fullName !== undefined || input.isActive !== undefined) {
      await tx.user.update({
        where: { id: targetUserId },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.isActive !== undefined
            ? { status: input.isActive ? 'ACTIVE' : 'SUSPENDED' }
            : {})
        }
      });
    }

    await tx.adminProfile.update({
      where: { userId: targetUserId },
      data: {
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.roleId !== undefined ? { roleId: input.roleId } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      }
    });

    if (input.isActive === false) {
      await tx.adminSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'STAFF_UPDATED',
    resourceType: 'Staff',
    resourceId: targetUserId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress,
    metadata: input
  });

  return { updated: true, id: targetUserId };
}

export async function revokeAllStaffSessions(
  targetUserId: string,
  actor: AuthenticatedAdmin,
  ctx: { correlationId?: string; ipAddress?: string }
) {
  const result = await prisma.adminSession.updateMany({
    where: { userId: targetUserId, revokedAt: null },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'STAFF_SESSIONS_REVOKED',
    resourceType: 'Staff',
    resourceId: targetUserId,
    correlationId: ctx.correlationId,
    ipAddress: ctx.ipAddress,
    metadata: { revokedCount: result.count }
  });

  return { revokedCount: result.count };
}
