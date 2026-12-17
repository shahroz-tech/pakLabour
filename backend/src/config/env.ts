import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default(isTest ? 'postgresql://postgres:postgres@localhost:5432/paklabour_test' : ''),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
    .default(isTest ? 'test_only_access_secret_key_min_32_characters_long' : ''),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters')
    .default(isTest ? 'test_only_refresh_secret_key_min_32_characters_long' : ''),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  PAYMENT_PROVIDER: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional().default(''),
  FCM_SERVER_KEY: z.string().optional().default(''),
  MAPS_PROVIDER: z.string().optional().default(''),
  STORAGE_PROVIDER: z.string().optional().default('local'),
  // SigV4 signing region for the S3-compatible storage endpoint.
  // Use 'auto' for Cloudflare R2, or the real region for other providers
  // (e.g. the Supabase project region, 'us-east-1', 'us-west-004', ...).
  STORAGE_REGION: z.string().optional().default('auto'),
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET_NAME: z.string().optional().default(''),
  R2_ENDPOINT: z.string().optional().default(''),
  R2_PUBLIC_BASE_URL: z.string().optional().default(''),
  EASYPAISA_STORE_ID: z.string().optional().default(''),
  EASYPAISA_HASH_KEY: z.string().optional().default(''),
  EASYPAISA_SANDBOX: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  JAZZCASH_MERCHANT_ID: z.string().optional().default(''),
  JAZZCASH_PASSWORD: z.string().optional().default(''),
  JAZZCASH_INTEGRITY_SALT: z.string().optional().default(''),
  JAZZCASH_SANDBOX: z
    .string()
    .optional()
    .transform((v) => v !== 'false')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  if (!isTest) {
    process.exit(1);
  }
  throw new Error('Invalid test environment configuration');
}

export const env = parsed.data;
