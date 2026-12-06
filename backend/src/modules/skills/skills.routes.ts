import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const skillSchema = z.object({
  name: z.string().trim().min(2).max(80),
  categoryId: z.string().nullable().optional(),
  isActive: z.boolean().default(true)
});

const importSkillsSchema = z.object({
  rows: z.array(
    z.object({
      name: z.string().trim().min(2).max(80),
      categoryId: z.string().optional()
    })
  ).min(1).max(200)
});

const idParamSchema = z.object({ id: z.string().min(1) });

function slugify(val: string) {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const skillsRouter = Router();
skillsRouter.use(requireAuth);

skillsRouter.get('/', requirePermission('skills.view'), async (_req, res, next) => {
  try {
    const skills = await prisma.skill.findMany({
      orderBy: [{ name: 'asc' }],
      include: {
        category: { select: { id: true, name: true } },
        _count: { select: { workers: true, jobs: true } }
      }
    });
    sendSuccess(res, skills);
  } catch (err) {
    next(err);
  }
});

skillsRouter.post(
  '/',
  requirePermission('skills.manage'),
  validate({ body: skillSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const slug = slugify(req.body.name);
      const exists = await prisma.skill.findUnique({ where: { slug } });
      if (exists) throw new ConflictError('A skill with this name already exists');

      const created = await prisma.skill.create({ data: { ...req.body, slug } });
      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SKILL_CREATED',
        resourceType: 'Skill',
        resourceId: created.id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }
);

skillsRouter.patch(
  '/:id',
  requirePermission('skills.manage'),
  validate({ params: idParamSchema, body: skillSchema.partial() }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.skill.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Skill not found');

      const updated = await prisma.skill.update({
        where: { id },
        data: {
          ...req.body,
          ...(req.body.name ? { slug: slugify(req.body.name) } : {})
        }
      });
      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SKILL_UPDATED',
        resourceType: 'Skill',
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

skillsRouter.delete(
  '/:id',
  requirePermission('skills.manage'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const skill = await prisma.skill.findUnique({
        where: { id },
        include: { _count: { select: { workers: true, jobs: true } } }
      });
      if (!skill) throw new NotFoundError('Skill not found');
      if (skill._count.workers > 0 || skill._count.jobs > 0) {
        throw new ConflictError('Skill is referenced by workers or jobs. Deactivate it instead.');
      }

      await prisma.skill.delete({ where: { id } });
      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'SKILL_DELETED',
        resourceType: 'Skill',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });
      sendSuccess(res, { deleted: true, id });
    } catch (err) {
      next(err);
    }
  }
);

skillsRouter.post(
  '/import',
  requirePermission('skills.manage'),
  validate({ body: importSkillsSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const rows = (req.body as z.infer<typeof importSkillsSchema>).rows;
      let createdCount = 0;
      let skippedDuplicates = 0;

      for (const row of rows) {
        const slug = slugify(row.name);
        const exists = await prisma.skill.findUnique({ where: { slug } });
        if (exists) {
          skippedDuplicates += 1;
          continue;
        }
        await prisma.skill.create({
          data: { name: row.name, slug, categoryId: row.categoryId ?? null, isActive: true }
        });
        createdCount += 1;
      }

      sendSuccess(res, { createdCount, skippedDuplicates }, 201);
    } catch (err) {
      next(err);
    }
  }
);
