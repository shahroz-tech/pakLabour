import { S3Client } from '@aws-sdk/client-s3';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

let cachedClient: S3Client | null = null;

/**
 * Resolves the S3-compatible endpoint for the object storage provider.
 * Prefers R2_ENDPOINT (any S3-compatible provider: Supabase, R2, B2, MinIO, ...);
 * falls back to deriving the Cloudflare R2 endpoint from R2_ACCOUNT_ID.
 */
export function getR2Endpoint(): string {
  if (env.R2_ENDPOINT) return env.R2_ENDPOINT.replace(/\/+$/, '');
  if (env.R2_ACCOUNT_ID) return `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  return '';
}

/** True when every credential required to talk to the S3-compatible store is present. */
export function isR2Configured(): boolean {
  return Boolean(
    env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME &&
      getR2Endpoint()
  );
}

export function getR2Bucket(): string {
  if (!env.R2_BUCKET_NAME) {
    throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Object storage bucket is not configured.');
  }
  return env.R2_BUCKET_NAME;
}

/**
 * Lazily creates a singleton S3 client for the configured object storage provider
 * (Cloudflare R2, Supabase Storage, Backblaze B2, MinIO, ...).
 * Credentials are only ever used server-side; they are never returned to clients.
 */
export function getR2Client(): S3Client {
  if (!isR2Configured()) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Object storage is not configured. Set the R2_* environment variables (endpoint, keys, bucket) to enable uploads.'
    );
  }
  if (!cachedClient) {
    cachedClient = new S3Client({
      // 'auto' works for R2; other providers require their real region for SigV4.
      region: env.STORAGE_REGION || 'auto',
      endpoint: getR2Endpoint(),
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY
      },
      // Path-style addressing avoids bucket-subdomain DNS issues and is
      // required by Supabase Storage's S3 endpoint.
      forcePathStyle: true
    });
  }
  return cachedClient;
}
