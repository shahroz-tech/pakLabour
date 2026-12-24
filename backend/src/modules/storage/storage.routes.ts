import { Router, Request } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import {
  canReadFile,
  cleanupOrphanedUploads,
  confirmUpload,
  createUploadIntent,
  deleteFile,
  getFileForRequester,
  listFiles,
  Requester,
  resolveContentTargetUrl
} from './storage.service';
import {
  createUploadSchema,
  CreateUploadInput,
  fileIdParamsSchema,
  listFilesQuerySchema
} from './storage.schemas';
import {
  DOWNLOAD_URL_TTL_SECONDS
} from './storage.constants';
import type { StorageCategory } from './storage.constants';

function baseUrlOf(req: Request): string {
  if (env.PUBLIC_API_BASE_URL) {
    return env.PUBLIC_API_BASE_URL.replace(/\/+$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

interface MountOptions {
  /** Path prefix used when building client-facing content URLs. */
  contentPathPrefix: string;
}

/**
 * Builds the storage router. Shared by the mobile API (mobile session auth)
 * and the admin API (admin session auth) so behaviour stays identical.
 */
function buildStorageRouter(resolveRequester: (req: Request) => Requester, options: MountOptions): Router {
  const router = Router();

  router.post('/storage/uploads', validate({ body: createUploadSchema }), async (req, res, next) => {
    try {
      const input = req.body as CreateUploadInput;
      const requester = resolveRequester(req);
      const intent = await createUploadIntent({
        ownerId: requester.userId,
        requester,
        category: input.category as StorageCategory,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        entityType: input.entityType,
        entityId: input.entityId
      });

      sendSuccess(
        res,
        {
          fileId: intent.asset.id,
          objectKey: intent.asset.objectKey,
          uploadUrl: intent.uploadUrl,
          method: 'PUT',
          headers: intent.headers,
          expiresIn: intent.expiresIn,
          visibility: intent.asset.visibility
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/storage/uploads/:fileId/confirm',
    validate({ params: fileIdParamsSchema }),
    async (req, res, next) => {
      try {
        const requester = resolveRequester(req);
        const result = await confirmUpload({
          fileId: String(req.params.fileId),
          requester,
          baseUrl: baseUrlOf(req),
          contentPathPrefix: options.contentPathPrefix
        });
        sendSuccess(res, {
          fileId: result.asset.id,
          url: result.url,
          objectKey: result.asset.objectKey,
          visibility: result.asset.visibility,
          mimeType: result.asset.mimeType,
          sizeBytes: result.asset.sizeBytes,
          status: result.asset.status
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/storage/files', validate({ query: listFilesQuerySchema }), async (req, res, next) => {
    try {
      const requester = resolveRequester(req);
      const q = req.query as { entityType?: string; entityId?: string; category?: StorageCategory };
      const files = await listFiles({
        requester,
        entityType: q.entityType,
        entityId: q.entityId,
        category: q.category,
        baseUrl: baseUrlOf(req),
        contentPathPrefix: options.contentPathPrefix
      });
      sendSuccess(
        res,
        files.map((f) => ({
          fileId: f.asset.id,
          url: f.url,
          objectKey: f.asset.objectKey,
          originalFilename: f.asset.originalFilename,
          mimeType: f.asset.mimeType,
          sizeBytes: f.asset.sizeBytes,
          category: f.asset.category,
          visibility: f.asset.visibility,
          entityType: f.asset.entityType,
          entityId: f.asset.entityId,
          createdAt: f.asset.createdAt
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/storage/files/:fileId', validate({ params: fileIdParamsSchema }), async (req, res, next) => {
    try {
      const requester = resolveRequester(req);
      const { asset, url } = await getFileForRequester(
        String(req.params.fileId),
        requester,
        baseUrlOf(req),
        options.contentPathPrefix
      );
      sendSuccess(res, {
        fileId: asset.id,
        url,
        objectKey: asset.objectKey,
        originalFilename: asset.originalFilename,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        category: asset.category,
        visibility: asset.visibility,
        entityType: asset.entityType,
        entityId: asset.entityId,
        createdAt: asset.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // Authorized content delivery: authorizes the request then redirects to a
  // short-lived presigned URL (private) or the public CDN URL (public).
  router.get('/storage/files/:fileId/content', validate({ params: fileIdParamsSchema }), async (req, res, next) => {
    try {
      const asset = await prisma.fileAsset.findUnique({ where: { id: String(req.params.fileId) } });
      if (!asset || asset.status !== 'UPLOADED') {
        throw new NotFoundError('File not found');
      }
      const requester = resolveRequester(req);
      const allowed = await canReadFile(asset, requester);
      if (!allowed) {
        throw new ForbiddenError('You do not have permission to access this file');
      }
      const target = await resolveContentTargetUrl(asset);
      res.redirect(302, target);
    } catch (err) {
      next(err);
    }
  });

  // Authorized JSON signed-URL endpoint (used by native audio/media players
  // that should play directly from a short-lived presigned R2 URL without
  // forwarding JWT Authorization headers across redirects).
  router.get('/storage/files/:fileId/signed-url', validate({ params: fileIdParamsSchema }), async (req, res, next) => {
    try {
      const asset = await prisma.fileAsset.findUnique({ where: { id: String(req.params.fileId) } });
      if (!asset || asset.status !== 'UPLOADED') {
        throw new NotFoundError('File not found');
      }
      const requester = resolveRequester(req);
      const allowed = await canReadFile(asset, requester);
      if (!allowed) {
        throw new ForbiddenError('You do not have permission to access this file');
      }
      const target = await resolveContentTargetUrl(asset);
      sendSuccess(res, { url: target, expiresIn: DOWNLOAD_URL_TTL_SECONDS });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/storage/files/:fileId', validate({ params: fileIdParamsSchema }), async (req, res, next) => {
    try {
      const requester = resolveRequester(req);
      const result = await deleteFile({ fileId: String(req.params.fileId), requester });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const mobileStorageRouter = Router();
mobileStorageRouter.use(requireMobileAuth);
mobileStorageRouter.use(
  buildStorageRouter(
    (req) => ({
      userId: req.mobileUser!.userId,
      customerProfileId: req.mobileUser!.customerProfileId,
      workerProfileId: req.mobileUser!.workerProfileId
    }),
    { contentPathPrefix: '/api/v1/storage/files' }
  )
);

export const adminStorageRouter = Router();
adminStorageRouter.use(requireAuth);
adminStorageRouter.use(
  buildStorageRouter((req) => ({ userId: req.admin!.userId, isAdmin: true }), {
    contentPathPrefix: '/api/v1/admin/storage/files'
  })
);

// Admin-only maintenance: purge abandoned PENDING uploads.
adminStorageRouter.post('/storage/cleanup', requirePermission('settings.manage'), async (_req, res, next) => {
  try {
    const result = await cleanupOrphanedUploads();
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
