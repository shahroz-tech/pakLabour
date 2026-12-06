import { prisma } from '../../config/prisma';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/audit.service';

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export async function listRoles() {
  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    include: {
      permissions: {
        include: { permission: true }
      },
      _count: {
        select: { admins: true }
      }
    }
  });

  return roles.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    isSystem: r.isSystem,
    staffCount: r._count.admins,
    permissions: r.permissions.map((rp) => rp.permission.key),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt
  }));
}

export async function listPermissions() {
  return prisma.permission.findMany({
    orderBy: [{ module: 'asc' }, { key: 'asc' }]
  });
}

export async function createRole(
  input: { name: string; description?: string; permissionKeys: string[] },
  actor: { userId: string; roleSlug: string; correlationId?: string; ipAddress?: string }
) {
  const slug = toSlug(input.name);
  if (!slug) {
    throw new ValidationError('Role name must contain alphanumeric characters');
  }

  const existing = await prisma.role.findFirst({
    where: { OR: [{ slug }, { name: input.name }] }
  });
  if (existing) {
    throw new ConflictError('A role with that name already exists');
  }

  const permissions = await prisma.permission.findMany({
    where: { key: { in: input.permissionKeys } }
  });
  if (permissions.length !== new Set(input.permissionKeys).size) {
    throw new ValidationError('One or more provided permission keys do not exist');
  }

  const created = await prisma.role.create({
    data: {
      name: input.name,
      slug,
      description: input.description,
      isSystem: false,
      permissions: {
        create: permissions.map((p) => ({ permissionId: p.id }))
      }
    },
    include: {
      permissions: { include: { permission: true } }
    }
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'ROLE_CREATED',
    resourceType: 'Role',
    resourceId: created.id,
    correlationId: actor.correlationId,
    ipAddress: actor.ipAddress,
    metadata: { name: created.name, permissionKeys: input.permissionKeys }
  });

  return {
    id: created.id,
    name: created.name,
    slug: created.slug,
    description: created.description,
    isSystem: created.isSystem,
    permissions: created.permissions.map((rp) => rp.permission.key)
  };
}

export async function updateRole(
  roleId: string,
  input: { name?: string; description?: string },
  actor: { userId: string; roleSlug: string; correlationId?: string; ipAddress?: string }
) {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) {
    throw new NotFoundError('Role not found');
  }
  if (role.slug === 'super-admin' && input.name && input.name !== role.name) {
    throw new ForbiddenError('Super Admin role name cannot be modified');
  }

  const updated = await prisma.role.update({
    where: { id: roleId },
    data: {
      ...(input.name ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {})
    }
  });

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'ROLE_UPDATED',
    resourceType: 'Role',
    resourceId: roleId,
    correlationId: actor.correlationId,
    ipAddress: actor.ipAddress,
    metadata: input
  });

  return updated;
}

export async function setRolePermissions(
  roleId: string,
  permissionKeys: string[],
  actor: { userId: string; roleSlug: string; correlationId?: string; ipAddress?: string }
) {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { permissions: { include: { permission: true } } }
  });
  if (!role) {
    throw new NotFoundError('Role not found');
  }
  if (role.slug === 'super-admin') {
    throw new ForbiddenError('Super Admin permissions cannot be restricted');
  }

  const uniqueKeys = Array.from(new Set(permissionKeys));
  const permissions = await prisma.permission.findMany({
    where: { key: { in: uniqueKeys } }
  });
  if (permissions.length !== uniqueKeys.length) {
    throw new ValidationError('One or more provided permission keys are invalid');
  }

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId } }),
    prisma.rolePermission.createMany({
      data: permissions.map((p) => ({ roleId, permissionId: p.id }))
    })
  ]);

  await recordAuditLog({
    actorId: actor.userId,
    actorRole: actor.roleSlug,
    action: 'ROLE_PERMISSIONS_UPDATED',
    resourceType: 'Role',
    resourceId: roleId,
    correlationId: actor.correlationId,
    ipAddress: actor.ipAddress,
    metadata: {
      roleSlug: role.slug,
      previousCount: role.permissions.length,
      newPermissions: uniqueKeys
    }
  });

  return {
    roleId,
    permissions: uniqueKeys
  };
}
