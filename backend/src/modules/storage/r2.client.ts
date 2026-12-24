import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { getStorageConfig, StorageRuntimeConfig } from '../../config/runtimeConfig';
import { AppError } from '../../utils/errors';

let cachedClient: S3Client | null = null;
let cachedSignature = '';

function cfgSig(c: StorageRuntimeConfig): string {
  return `${c.endpoint}|${c.region}|${c.accessKeyId}|${c.secretAccessKey}|${c.bucketName}`;
}

export function resetR2ClientCache(): void {
  cachedClient = null;
  cachedSignature = '';
}

export async function isR2Configured(): Promise<boolean> {
  const c = await getStorageConfig();
  return Boolean(c.accessKeyId && c.secretAccessKey && c.bucketName && c.endpoint);
}

export async function getR2Bucket(): Promise<string> {
  const c = await getStorageConfig();
  if (!c.bucketName) {
    throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Object storage bucket is not configured.');
  }
  return c.bucketName;
}

export async function getR2PublicBaseUrl(): Promise<string> {
  const c = await getStorageConfig();
  return c.publicBaseUrl;
}

/**
 * Lazily creates an S3 client from Admin-Panel DB config (with .env fallback).
 * Automatically re-initializes if credentials change in the Admin Panel.
 */
export async function getR2Client(): Promise<{ client: S3Client; bucket: string; publicBaseUrl: string }> {
  const c = await getStorageConfig();
  if (!c.accessKeyId || !c.secretAccessKey || !c.bucketName || !c.endpoint) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Object storage is not configured. Configure storage credentials in Admin Panel → Settings → Storage.'
    );
  }
  const sig = cfgSig(c);
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      region: c.region || 'auto',
      endpoint: c.endpoint,
      credentials: {
        accessKeyId: c.accessKeyId,
        secretAccessKey: c.secretAccessKey
      },
      forcePathStyle: true
    });
    cachedSignature = sig;
  }
  return { client: cachedClient, bucket: c.bucketName, publicBaseUrl: c.publicBaseUrl };
}

export async function verifyStorageConnection(): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const started = Date.now();
  try {
    const { client, bucket } = await getR2Client();
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return {
      ok: true,
      latencyMs: Date.now() - started,
      message: `Connected to bucket "${bucket}" successfully.`
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'Storage connection failed.'
    };
  }
}
