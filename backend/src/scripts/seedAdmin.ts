import dotenv from 'dotenv';
import { prisma } from '../config/prisma';
import { DEFAULT_ROLES, PERMISSIONS } from '../constants/permissions';
import { hashPassword, validatePasswordPolicy } from '../utils/jwt';

dotenv.config();

async function main(): Promise<void> {
  console.log('Seeding Pak-Labour permissions and default administrative roles...');

  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, description: perm.description },
      create: perm
    });
  }

  const allPerms = await prisma.permission.findMany();
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  for (const roleDef of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({
      where: { slug: roleDef.slug },
      update: { name: roleDef.name, description: roleDef.description, isSystem: true },
      create: {
        name: roleDef.name,
        slug: roleDef.slug,
        description: roleDef.description,
        isSystem: true
      }
    });

    const permissionIds = roleDef.permissions
      .map((key) => permMap.get(key))
      .filter((id): id is string => Boolean(id));

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
      skipDuplicates: true
    });
  }

  const superEmail = process.env.INITIAL_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const superPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD;
  const superName = process.env.INITIAL_SUPER_ADMIN_NAME?.trim() || 'Platform Super Admin';

  if (!superEmail || !superPassword) {
    console.log(
      'Roles and permissions seeded. INITIAL_SUPER_ADMIN_EMAIL / INITIAL_SUPER_ADMIN_PASSWORD not set; skipping Super Admin creation.'
    );
    return;
  }

  const policy = validatePasswordPolicy(superPassword);
  if (!policy.valid) {
    throw new Error(`INITIAL_SUPER_ADMIN_PASSWORD violates policy: ${policy.errors.join('; ')}`);
  }

  const superRole = await prisma.role.findUniqueOrThrow({ where: { slug: 'super-admin' } });
  const existing = await prisma.user.findUnique({ where: { email: superEmail } });

  if (!existing) {
    const passwordHash = await hashPassword(superPassword);
    await prisma.user.create({
      data: {
        fullName: superName,
        email: superEmail,
        passwordHash,
        accountType: 'ADMIN',
        status: 'ACTIVE',
        emailVerified: true,
        adminProfile: {
          create: {
            roleId: superRole.id,
            department: 'Executive Governance',
            isActive: true
          }
        }
      }
    });
    console.log(`Initial Super Admin provisioned for ${superEmail}.`);
  } else {
    console.log(`Super Admin account ${superEmail} already exists; skipping.`);
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
