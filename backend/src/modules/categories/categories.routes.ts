import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(50).optional(),
  parentId: z.string().nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true)
});

const importCategoriesSchema = z.object({
  rows: z.array(
    z.object({
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(300).optional(),
      icon: z.string().trim().max(50).optional()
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

export const categoriesRouter = Router();
categoriesRouter.use(requireAuth);

categoriesRouter.get('/', requirePermission('categories.view'), async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        parent: { select: { id: true, name: true } },
        _count: { select: { jobs: true, skills: true, children: true } }
      }
    });
    sendSuccess(res, categories);
  } catch (err) {
    next(err);
  }
});

categoriesRouter.post(
  '/',
  requirePermission('categories.manage'),
  validate({ body: categorySchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const slug = slugify(req.body.name);
      const exists = await prisma.category.findUnique({ where: { slug } });
      if (exists) throw new ConflictError('A category with this name already exists');

      const created = await prisma.category.create({
        data: { ...req.body, slug }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CATEGORY_CREATED',
        resourceType: 'Category',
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

categoriesRouter.patch(
  '/:id',
  requirePermission('categories.manage'),
  validate({ params: idParamSchema, body: categorySchema.partial() }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.category.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Category not found');

      const updated = await prisma.category.update({
        where: { id },
        data: {
          ...req.body,
          ...(req.body.name ? { slug: slugify(req.body.name) } : {})
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CATEGORY_UPDATED',
        resourceType: 'Category',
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

categoriesRouter.delete(
  '/:id',
  requirePermission('categories.manage'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const category = await prisma.category.findUnique({
        where: { id },
        include: { _count: { select: { jobs: true, skills: true, children: true } } }
      });
      if (!category) throw new NotFoundError('Category not found');

      if (category._count.jobs > 0 || category._count.skills > 0 || category._count.children > 0) {
        throw new ConflictError(
          'Cannot delete a category referenced by jobs, skills, or subcategories. Deactivate it instead.',
          'CATEGORY_IN_USE'
        );
      }

      await prisma.category.delete({ where: { id } });
      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CATEGORY_DELETED',
        resourceType: 'Category',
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

categoriesRouter.post(
  '/import',
  requirePermission('categories.manage'),
  validate({ body: importCategoriesSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const rows = (req.body as z.infer<typeof importCategoriesSchema>).rows;
      let createdCount = 0;
      let skippedDuplicates = 0;

      for (const row of rows) {
        const slug = slugify(row.name);
        const exists = await prisma.category.findUnique({ where: { slug } });
        if (exists) {
          skippedDuplicates += 1;
          continue;
        }
        await prisma.category.create({
          data: { name: row.name, slug, description: row.description, icon: row.icon, isActive: true }
        });
        createdCount += 1;
      }

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CATEGORIES_IMPORTED',
        resourceType: 'Category',
        correlationId: req.requestId,
        ipAddress: req.ip,
        metadata: { createdCount, skippedDuplicates }
      });

      sendSuccess(res, { createdCount, skippedDuplicates }, 201);
    } catch (err) {
      next(err);
    }
  }
);
