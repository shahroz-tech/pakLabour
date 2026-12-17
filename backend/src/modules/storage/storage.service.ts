import crypto from 'crypto';
import path from 'path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FileAsset } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors';
import { getR2Bucket, getR2Client, isR2Configured } from './r2.client';
import {
  DOWNLOAD_URL_TTL_SECONDS,
  STORAGE_CATEGORIES,
  StorageCategory,
  UPLOAD_URL_TTL_SECONDS
} from './storage.constants';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
  'audio/mp4': '.m4a',
  'audio/m4a': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/mpeg': '.mp3',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
  'audio/wav': '.wav'
};

export interface Requester {
  userId: string;
  isAdmin?: boolean;
  customerProfileId?: string | null;
  workerProfileId?: string | null;
}

function safeExtension(filename: string, mime: string): string {
  const fromName = path.extname(filename || '').toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(fromName)) return fromName;
  return EXT_BY_MIME[mime.toLowerCase()] ?? '';
}

function assertStorageReady(): void {
  if (!isR2Configured()) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Cloudflare R2 storage is not configured. Set the R2_* environment variables to enable uploads.'
    );
  }
}

/**
 * Builds the client-facing URL used to display/download a file.
 * - PUBLIC files use the R2 public delivery base URL when configured.
 * - Everything else (private, or public without a CDN base) uses the backend
 *   content endpoint, which authorizes the request and redirects to a short-lived
 *   presigned URL. This keeps a stable URL in the database while never exposing R2.
 */
export function buildFileUrl(asset: FileAsset, baseUrl: string, contentPathPrefix = '/api/v1/storage/files'): string {
  if (asset.visibility === 'PUBLIC' && env.R2_PUBLIC_BASE_URL) {
    return `${env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '')}/${asset.objectKey}`;
  }
  return `${baseUrl}${contentPathPrefix}/${asset.id}/content`;
}

export async function createUploadIntent(params: {
  ownerId: string;
  category: StorageCategory;
  filename: string;
  contentType: string;
  sizeBytes: number;
  entityType?: string;
  entityId?: string;
}): Promise<{
  asset: FileAsset;
  uploadUrl: string;
  expiresIn: number;
  headers: Record<string, string>;
}> {
  assertStorageReady();

  const config = STORAGE_CATEGORIES[params.category];
  if (!config) {
    throw new ValidationError(`Unsupported upload category: ${params.category}`);
  }

  const mime = (params.contentType || '').toLowerCase();
  if (!config.mimeTypes.includes(mime)) {
    throw new ValidationError(`Unsupported file type "${params.contentType}" for ${params.category}`);
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    throw new ValidationError('File size must be greater than zero');
  }
  if (params.sizeBytes > config.maxBytes) {
    throw new ValidationError(
      `File is too large. Maximum allowed size is ${Math.round(config.maxBytes / (1024 * 1024))}MB`
    );
  }

  const objectKey = `${config.prefix}${params.ownerId}/${crypto.randomUUID()}${safeExtension(params.filename, mime)}`;
  const bucket = getR2Bucket();

  const asset = await prisma.fileAsset.create({
    data: {
      ownerId: params.ownerId,
      objectKey,
      bucket,
      originalFilename: (params.filename || 'file').slice(0, 255),
      mimeType: mime,
      sizeBytes: Math.round(params.sizeBytes),
      category: params.category,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      visibility: config.visibility,
      status: 'PENDING'
    }
  });

  const uploadUrl = await getSignedUrl(
    getR2Client(),
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: mime
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS }
  );

  return {
    asset,
    uploadUrl,
    expiresIn: UPLOAD_URL_TTL_SECONDS,
    headers: { 'Content-Type': mime }
  };
}

export async function confirmUpload(params: {
  fileId: string;
  requester: Requester;
  baseUrl: string;
  contentPathPrefix?: string;
}): Promise<{ asset: FileAsset; url: string }> {
  assertStorageReady();

  const asset = await prisma.fileAsset.findUnique({ where: { id: params.fileId } });
  if (!asset || asset.status === 'DELETED') {
    throw new NotFoundError('Uploaded file not found');
  }
  if (!params.requester.isAdmin && asset.ownerId !== params.requester.userId) {
    throw new ForbiddenError('You do not have permission to confirm this upload');
  }

  if (asset.status === 'UPLOADED') {
    return { asset, url: buildFileUrl(asset, params.baseUrl, params.contentPathPrefix) };
  }

  let head;
  try {
    head = await getR2Client().send(
      new HeadObjectCommand({ Bucket: asset.bucket, Key: asset.objectKey })
    );
  } catch {
    throw new ValidationError('Upload could not be verified. The file was not found in storage.');
  }

  const updated = await prisma.fileAsset.update({
    where: { id: asset.id },
    data: {
      status: 'UPLOADED',
      sizeBytes: typeof head.ContentLength === 'number' && head.ContentLength > 0 ? head.ContentLength : asset.sizeBytes,
      mimeType: head.ContentType ? head.ContentType.toLowerCase() : asset.mimeType
    }
  });

  return { asset: updated, url: buildFileUrl(updated, params.baseUrl, params.contentPathPrefix) };
}

/**
 * Resolves whether a requester may read a file.
 * PUBLIC files are readable by anyone. PRIVATE files are readable by their owner,
 * an admin, or a counterparty related to the file's entity (chat conversation / project).
 */
export async function canReadFile(asset: FileAsset, requester: Requester): Promise<boolean> {
  if (asset.visibility === 'PUBLIC') return true;
  if (requester.isAdmin) return true;
  if (asset.ownerId === requester.userId) return true;

  if (asset.entityType === 'conversation' && asset.entityId) {
    const conv = await prisma.conversation.findUnique({
      where: { id: asset.entityId },
      include: {
        participants: { select: { userId: true } },
        job: {
          include: {
            project: { select: { workerId: true } },
            bids: { select: { workerId: true } }
          }
        }
      }
    });
    if (conv) {
      if (conv.type === 'DIRECT') {
        if (conv.participants.some((p) => p.userId === requester.userId)) return true;
      } else if (conv.job) {
        const allowed =
          conv.job.customerId === requester.customerProfileId ||
          conv.job.project?.workerId === requester.workerProfileId ||
          conv.job.bids.some((b) => b.workerId === requester.workerProfileId);
        if (allowed) return true;
      }
    }
  }

  if (asset.entityType === 'project' && asset.entityId) {
    const project = await prisma.project.findUnique({
      where: { id: asset.entityId },
      select: { customerId: true, workerId: true }
    });
    if (
      project &&
      (project.customerId === requester.customerProfileId || project.workerId === requester.workerProfileId)
    ) {
      return true;
    }
  }

  if (asset.category === 'worker-payment-qr' && requester.customerProfileId) {
    const workerProfile = await prisma.workerProfile.findUnique({
      where: { userId: asset.ownerId },
      select: { id: true }
    });
    if (workerProfile) {
      const acceptedOrder = await prisma.project.findFirst({
        where: {
          customerId: requester.customerProfileId,
          workerId: workerProfile.id
        },
        select: { id: true }
      });
      if (acceptedOrder) return true;
    }
  }

  return false;
}

/** Returns the destination URL a content request should redirect to. */
export async function resolveContentTargetUrl(asset: FileAsset): Promise<string> {
  if (asset.visibility === 'PUBLIC' && env.R2_PUBLIC_BASE_URL) {
    return `${env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '')}/${asset.objectKey}`;
  }
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({ Bucket: asset.bucket, Key: asset.objectKey }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS }
  );
}

export async function getFileForRequester(
  fileId: string,
  requester: Requester,
  baseUrl: string,
  contentPathPrefix?: string
): Promise<{ asset: FileAsset; url: string }> {
  const asset = await prisma.fileAsset.findUnique({ where: { id: fileId } });
  if (!asset || asset.status === 'DELETED') {
    throw new NotFoundError('File not found');
  }
  const allowed = await canReadFile(asset, requester);
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to access this file');
  }
  return { asset, url: buildFileUrl(asset, baseUrl, contentPathPrefix) };
}

export async function listFiles(params: {
  requester: Requester;
  entityType?: string;
  entityId?: string;
  category?: StorageCategory;
  baseUrl: string;
  contentPathPrefix?: string;
}): Promise<Array<{ asset: FileAsset; url: string }>> {
  const where: Record<string, unknown> = { status: 'UPLOADED', deletedAt: null };
  if (!params.requester.isAdmin) {
    where.ownerId = params.requester.userId;
  }
  if (params.entityType) where.entityType = params.entityType;
  if (params.entityId) where.entityId = params.entityId;
  if (params.category) where.category = params.category;

  const assets = await prisma.fileAsset.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200
  });
  return assets.map((asset) => ({ asset, url: buildFileUrl(asset, params.baseUrl, params.contentPathPrefix) }));
}

export async function deleteFile(params: {
  fileId: string;
  requester: Requester;
}): Promise<{ deleted: true }> {
  assertStorageReady();

  const asset = await prisma.fileAsset.findUnique({ where: { id: params.fileId } });
  if (!asset || asset.status === 'DELETED') {
    throw new NotFoundError('File not found');
  }
  if (!params.requester.isAdmin && asset.ownerId !== params.requester.userId) {
    throw new ForbiddenError('You do not have permission to delete this file');
  }

  try {
    await getR2Client().send(new DeleteObjectCommand({ Bucket: asset.bucket, Key: asset.objectKey }));
  } catch {
    // Object may already be gone; still mark the record as deleted.
  }

  await prisma.fileAsset.update({
    where: { id: asset.id },
    data: { status: 'DELETED', deletedAt: new Date() }
  });

  return { deleted: true };
}

/**
 * Removes PENDING records (and any orphaned objects) that were never confirmed,
 * e.g. a user picked an image but abandoned the upload.
 */
export async function cleanupOrphanedUploads(olderThanMinutes = 1440): Promise<{ cleaned: number }> {
  assertStorageReady();

  const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
  const stale = await prisma.fileAsset.findMany({
    where: { status: 'PENDING', createdAt: { lt: cutoff } },
    take: 500
  });

  let cleaned = 0;
  for (const asset of stale) {
    try {
      await getR2Client().send(new DeleteObjectCommand({ Bucket: asset.bucket, Key: asset.objectKey }));
    } catch {
      // ignore missing objects
    }
    await prisma.fileAsset.update({ where: { id: asset.id }, data: { status: 'DELETED', deletedAt: new Date() } });
    cleaned += 1;
  }
  return { cleaned };
}
