import { Router } from 'express';
import { ContentStatus, ContentType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const contentSchema = z.object({
  slug: z.string().trim().min(2).max(100),
  type: z.nativeEnum(ContentType),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(5).max(20000),
  status: z.nativeEnum(ContentStatus).default('DRAFT')
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const contentRouter = Router();
contentRouter.use(requireAuth);

contentRouter.get('/', requirePermission('content.view'), async (_req, res, next) => {
  try {
    const items = await prisma.cmsContent.findMany({ orderBy: { updatedAt: 'desc' } });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

contentRouter.post(
  '/',
  requirePermission('content.manage'),
  validate({ body: contentSchema }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const input = req.body as z.infer<typeof contentSchema>;
      const exists = await prisma.cmsContent.findUnique({ where: { slug: input.slug } });
      if (exists) throw new ConflictError('A CMS entry with this slug already exists');

      const created = await prisma.cmsContent.create({
        data: {
          ...input,
          updatedById: req.admin.userId,
          publishedAt: input.status === 'PUBLISHED' ? new Date() : null
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CMS_CONTENT_CREATED',
        resourceType: 'CmsContent',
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

contentRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamSchema, body: contentSchema.partial() }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const id = String(req.params.id);
      const existing = await prisma.cmsContent.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('CMS entry not found');

      const data = req.body as Partial<z.infer<typeof contentSchema>>;
      const updated = await prisma.cmsContent.update({
        where: { id },
        data: {
          ...data,
          version: { increment: 1 },
          updatedById: req.admin.userId,
          ...(data.status === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {})
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'CMS_CONTENT_UPDATED',
        resourceType: 'CmsContent',
        resourceId: id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
