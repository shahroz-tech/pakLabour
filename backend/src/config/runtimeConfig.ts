import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { env } from './env';
import { decryptSecret, encryptSecret, isEncryptedEnvelope, maskSecret } from '../utils/crypto';
import { logger } from './logger';

export interface EncryptedEnvelope {
  __enc: string;
}

function isEnvelopeObj(val: unknown): val is EncryptedEnvelope {
  return (
    typeof val === 'object' &&
    val !== null &&
    '__enc' in val &&
    typeof (val as EncryptedEnvelope).__enc === 'string' &&
    isEncryptedEnvelope((val as EncryptedEnvelope).__enc)
  );
}

/**
 * Schema registry of every runtime setting controllable from Admin Panel.
 * Database values override .env fallbacks; secret values are AES-256-GCM encrypted.
 */
export interface IntegrationFieldSpec {
  key: string;
  category:
    | 'general'
    | 'maintenance'
    | 'payments'
    | 'storage'
    | 'email'
    | 'push'
    | 'maps'
    | 'security';
  label: string;
  type: 'string' | 'number' | 'boolean' | 'json' | 'multiline';
  isSecret: boolean;
  isPublic?: boolean;
  envKey?: keyof typeof env;
  defaultValue?: unknown;
  description?: string;
}

export const INTEGRATION_FIELD_SPECS: IntegrationFieldSpec[] = [
  // General & Public App Info
  {
    key: 'general.app_name',
    category: 'general',
    label: 'Platform Name',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: 'Pak-Labour',
    description: 'Displayed across web, mobile, and emails.'
  },
  {
    key: 'general.support_email',
    category: 'general',
    label: 'Public Support Email',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: '',
    description: 'Shown on Contact, Privacy Policy, Terms, and Account Deletion pages.'
  },
  {
    key: 'general.support_phone',
    category: 'general',
    label: 'Public Support Phone / WhatsApp',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: '',
    description: 'Optional support number for customers and workers.'
  },
  {
    key: 'general.business_name',
    category: 'general',
    label: 'Legal / Business Name',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: 'Pak-Labour',
    description: 'Used in Privacy Policy and Terms & Conditions.'
  },
  {
    key: 'general.business_address',
    category: 'general',
    label: 'Business City / Address',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: 'Pakistan',
    description: 'Displayed on Contact and legal pages.'
  },
  {
    key: 'general.privacy_url',
    category: 'general',
    label: 'Privacy Policy URL',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: '',
    description: 'External or web-app Privacy Policy URL used in mobile app & Play Store.'
  },
  {
    key: 'general.terms_url',
    category: 'general',
    label: 'Terms of Service URL',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: '',
    description: 'External or web-app Terms URL used in mobile app.'
  },
  {
    key: 'general.delete_account_url',
    category: 'general',
    label: 'Account Deletion Web URL',
    type: 'string',
    isSecret: false,
    isPublic: true,
    defaultValue: '',
    description: 'Public URL for Google Play Data Safety account deletion requests.'
  },

  // Direct P2P Payments (0% Platform Fee) + Optional Future Gateway Credentials
  {
    key: 'payments.direct_enabled_methods',
    category: 'payments',
    label: 'Allowed Direct P2P Methods',
    type: 'json',
    isSecret: false,
    isPublic: true,
    defaultValue: ['JAZZCASH', 'EASYPAISA', 'RAAST', 'BANK_TRANSFER', 'CASH'],
    description: 'Zero-fee peer-to-peer payment methods workers can add.'
  },
  {
    key: 'payments.require_receipt_proof',
    category: 'payments',
    label: 'Require Receipt Screenshot on Report',
    type: 'boolean',
    isSecret: false,
    isPublic: true,
    defaultValue: false,
    description: 'When enabled, customers must attach a receipt photo when tapping "I\'ve Paid".'
  },
  {
    key: 'payments.gateway_enabled',
    category: 'payments',
    label: 'Enable Merchant Payment Gateway',
    type: 'boolean',
    isSecret: false,
    isPublic: true,
    defaultValue: false,
    description: 'Keep OFF for 0% fee Direct P2P mode. Enable only after merchant onboarding.'
  },
  {
    key: 'payments.provider',
    category: 'payments',
    label: 'Active Gateway Provider',
    type: 'string',
    isSecret: false,
    envKey: 'PAYMENT_PROVIDER',
    defaultValue: '',
    description: 'Optional: easypaisa, jazzcash, payfast, or blank for Direct P2P only.'
  },
  {
    key: 'payments.easypaisa_store_id',
    category: 'payments',
    label: 'Easypaisa Store ID',
    type: 'string',
    isSecret: false,
    envKey: 'EASYPAISA_STORE_ID',
    defaultValue: ''
  },
  {
    key: 'payments.easypaisa_hash_key',
    category: 'payments',
    label: 'Easypaisa Hash Key',
    type: 'string',
    isSecret: true,
    envKey: 'EASYPAISA_HASH_KEY',
    defaultValue: ''
  },
  {
    key: 'payments.easypaisa_sandbox',
    category: 'payments',
    label: 'Easypaisa Sandbox Mode',
    type: 'boolean',
    isSecret: false,
    envKey: 'EASYPAISA_SANDBOX',
    defaultValue: true
  },
  {
    key: 'payments.jazzcash_merchant_id',
    category: 'payments',
    label: 'JazzCash Merchant ID',
    type: 'string',
    isSecret: false,
    envKey: 'JAZZCASH_MERCHANT_ID',
    defaultValue: ''
  },
  {
    key: 'payments.jazzcash_password',
    category: 'payments',
    label: 'JazzCash Password',
    type: 'string',
    isSecret: true,
    envKey: 'JAZZCASH_PASSWORD',
    defaultValue: ''
  },
  {
    key: 'payments.jazzcash_integrity_salt',
    category: 'payments',
    label: 'JazzCash Integrity Salt',
    type: 'string',
    isSecret: true,
    envKey: 'JAZZCASH_INTEGRITY_SALT',
    defaultValue: ''
  },
  {
    key: 'payments.jazzcash_sandbox',
    category: 'payments',
    label: 'JazzCash Sandbox Mode',
    type: 'boolean',
    isSecret: false,
    envKey: 'JAZZCASH_SANDBOX',
    defaultValue: true
  },

  // Object Storage (Cloudflare R2 / Supabase Storage / S3-compatible)
  {
    key: 'storage.provider',
    category: 'storage',
    label: 'Storage Provider',
    type: 'string',
    isSecret: false,
    envKey: 'STORAGE_PROVIDER',
    defaultValue: 'r2',
    description: 'Use "r2" for Cloudflare R2, Supabase S3, Backblaze B2, or MinIO.'
  },
  {
    key: 'storage.region',
    category: 'storage',
    label: 'Storage Region',
    type: 'string',
    isSecret: false,
    envKey: 'STORAGE_REGION',
    defaultValue: 'auto',
    description: '"auto" for Cloudflare R2, or exact AWS/Supabase region (e.g. ap-south-1).'
  },
  {
    key: 'storage.account_id',
    category: 'storage',
    label: 'Cloudflare R2 Account ID',
    type: 'string',
    isSecret: false,
    envKey: 'R2_ACCOUNT_ID',
    defaultValue: ''
  },
  {
    key: 'storage.endpoint',
    category: 'storage',
    label: 'S3 Endpoint URL',
    type: 'string',
    isSecret: false,
    envKey: 'R2_ENDPOINT',
    defaultValue: '',
    description: 'Required for Supabase S3 / custom endpoints; optional for R2 if Account ID is set.'
  },
  {
    key: 'storage.bucket_name',
    category: 'storage',
    label: 'Bucket Name',
    type: 'string',
    isSecret: false,
    envKey: 'R2_BUCKET_NAME',
    defaultValue: ''
  },
  {
    key: 'storage.public_base_url',
    category: 'storage',
    label: 'Public CDN Base URL',
    type: 'string',
    isSecret: false,
    envKey: 'R2_PUBLIC_BASE_URL',
    defaultValue: '',
    description: 'Optional public delivery URL for avatars and job images.'
  },
  {
    key: 'storage.access_key_id',
    category: 'storage',
    label: 'Access Key ID',
    type: 'string',
    isSecret: true,
    envKey: 'R2_ACCESS_KEY_ID',
    defaultValue: ''
  },
  {
    key: 'storage.secret_access_key',
    category: 'storage',
    label: 'Secret Access Key',
    type: 'string',
    isSecret: true,
    envKey: 'R2_SECRET_ACCESS_KEY',
    defaultValue: ''
  },

  // Email (SMTP — supports Gmail App Password)
  {
    key: 'email.enabled',
    category: 'email',
    label: 'Enable SMTP Emails',
    type: 'boolean',
    isSecret: false,
    defaultValue: true
  },
  {
    key: 'email.smtp_host',
    category: 'email',
    label: 'SMTP Host',
    type: 'string',
    isSecret: false,
    envKey: 'SMTP_HOST',
    defaultValue: 'smtp.gmail.com',
    description: 'Gmail: smtp.gmail.com | Brevo: smtp-relay.brevo.com | Resend: smtp.resend.com'
  },
  {
    key: 'email.smtp_port',
    category: 'email',
    label: 'SMTP Port',
    type: 'number',
    isSecret: false,
    envKey: 'SMTP_PORT',
    defaultValue: 587,
    description: 'Use 587 for STARTTLS or 465 for SSL.'
  },
  {
    key: 'email.smtp_secure',
    category: 'email',
    label: 'Use SSL/TLS (port 465)',
    type: 'boolean',
    isSecret: false,
    envKey: 'SMTP_SECURE',
    defaultValue: false
  },
  {
    key: 'email.smtp_user',
    category: 'email',
    label: 'SMTP Username / Gmail Address',
    type: 'string',
    isSecret: false,
    envKey: 'SMTP_USER',
    defaultValue: ''
  },
  {
    key: 'email.smtp_pass',
    category: 'email',
    label: 'SMTP Password / Gmail App Password',
    type: 'string',
    isSecret: true,
    envKey: 'SMTP_PASS',
    defaultValue: '',
    description: 'For Gmail, generate a 16-character App Password under Google Account → Security.'
  },
  {
    key: 'email.smtp_from',
    category: 'email',
    label: 'From Email / Sender Name',
    type: 'string',
    isSecret: false,
    envKey: 'SMTP_FROM',
    defaultValue: '',
    description: 'e.g. Pak-Labour <your@gmail.com>'
  },

  // Push Notifications (Firebase Admin SDK — FCM HTTP v1)
  {
    key: 'push.enabled',
    category: 'push',
    label: 'Enable Push Notifications',
    type: 'boolean',
    isSecret: false,
    defaultValue: true
  },
  {
    key: 'push.firebase_project_id',
    category: 'push',
    label: 'Firebase Project ID',
    type: 'string',
    isSecret: false,
    envKey: 'FIREBASE_PROJECT_ID',
    defaultValue: ''
  },
  {
    key: 'push.firebase_client_email',
    category: 'push',
    label: 'Firebase Client Email',
    type: 'string',
    isSecret: false,
    envKey: 'FIREBASE_CLIENT_EMAIL',
    defaultValue: ''
  },
  {
    key: 'push.firebase_private_key',
    category: 'push',
    label: 'Firebase Private Key',
    type: 'multiline',
    isSecret: true,
    envKey: 'FIREBASE_PRIVATE_KEY',
    defaultValue: ''
  },
  {
    key: 'push.firebase_service_account_json',
    category: 'push',
    label: 'Firebase Service Account JSON',
    type: 'multiline',
    isSecret: true,
    envKey: 'FIREBASE_SERVICE_ACCOUNT_JSON',
    defaultValue: '',
    description: 'Paste full JSON from Firebase Console → Project Settings → Service Accounts.'
  },

  // Maps & Geocoding
  {
    key: 'maps.provider',
    category: 'maps',
    label: 'Maps Provider',
    type: 'string',
    isSecret: false,
    envKey: 'MAPS_PROVIDER',
    defaultValue: 'osm',
    description: 'osm (OpenStreetMap, free) or google'
  },
  {
    key: 'maps.api_key',
    category: 'maps',
    label: 'Maps API Key',
    type: 'string',
    isSecret: true,
    envKey: 'MAPS_API_KEY',
    defaultValue: ''
  }
];

const SPEC_MAP = new Map<string, IntegrationFieldSpec>(
  INTEGRATION_FIELD_SPECS.map((s) => [s.key, s])
);

const CACHE_TTL_MS = 30_000;
let cachedRows: Map<string, { valueJson: unknown; isSecret: boolean; updatedAt: Date }> | null = null;
let cacheLoadedAt = 0;

export function invalidateRuntimeConfigCache(): void {
  cachedRows = null;
  cacheLoadedAt = 0;
}

async function loadSettingRows(force = false): Promise<Map<string, { valueJson: unknown; isSecret: boolean; updatedAt: Date }>> {
  const now = Date.now();
  if (!force && cachedRows && now - cacheLoadedAt < CACHE_TTL_MS) {
    return cachedRows;
  }
  try {
    const rows = await prisma.platformSetting.findMany();
    const map = new Map<string, { valueJson: unknown; isSecret: boolean; updatedAt: Date }>();
    for (const r of rows) {
      map.set(r.key, { valueJson: r.valueJson, isSecret: r.isSecret, updatedAt: r.updatedAt });
    }
    cachedRows = map;
    cacheLoadedAt = now;
    return map;
  } catch (err) {
    logger.warn({ err }, 'Failed to load PlatformSetting rows; falling back to env');
    return cachedRows ?? new Map();
  }
}

function unwrapStoredValue(raw: unknown, isSecret: boolean): unknown {
  if (isEnvelopeObj(raw)) {
    return decryptSecret(raw.__enc);
  }
  if (isSecret && typeof raw === 'string' && isEncryptedEnvelope(raw)) {
    return decryptSecret(raw);
  }
  return raw;
}

export function wrapValueForStorage(value: unknown, isSecret: boolean): Prisma.InputJsonValue {
  if (!isSecret) {
    return value as Prisma.InputJsonValue;
  }
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  return { __enc: encryptSecret(str) } as unknown as Prisma.InputJsonValue;
}

export function getFieldSpec(key: string): IntegrationFieldSpec | undefined {
  return SPEC_MAP.get(key);
}

/**
 * Resolves a single setting: DB (decrypted) -> .env fallback -> spec default.
 */
export async function getConfigValue<T = string>(key: string): Promise<T> {
  const rows = await loadSettingRows();
  const row = rows.get(key);
  const spec = SPEC_MAP.get(key);

  if (row !== undefined) {
    try {
      const unwrapped = unwrapStoredValue(row.valueJson, row.isSecret || Boolean(spec?.isSecret));
      if (unwrapped !== null && unwrapped !== undefined && unwrapped !== '') {
        return unwrapped as T;
      }
    } catch (err) {
      logger.warn({ err, key }, 'Failed to decrypt setting; falling back to env');
    }
  }

  if (spec?.envKey) {
    const envVal = env[spec.envKey];
    if (envVal !== undefined && envVal !== null && envVal !== '') {
      return envVal as unknown as T;
    }
  }

  return (spec?.defaultValue ?? '') as T;
}

export async function getConfigString(key: string): Promise<string> {
  const v = await getConfigValue<unknown>(key);
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v.trim() : String(v);
}

export async function getConfigBoolean(key: string, fallback = false): Promise<boolean> {
  const v = await getConfigValue<unknown>(key);
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    if (v.toLowerCase() === 'true') return true;
    if (v.toLowerCase() === 'false') return false;
  }
  return fallback;
}

export async function getConfigNumber(key: string, fallback = 0): Promise<number> {
  const v = await getConfigValue<unknown>(key);
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export interface SmtpRuntimeConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export async function getSmtpConfig(): Promise<SmtpRuntimeConfig> {
  const [enabled, host, port, secure, user, pass, from, appName] = await Promise.all([
    getConfigBoolean('email.enabled', true),
    getConfigString('email.smtp_host'),
    getConfigNumber('email.smtp_port', 587),
    getConfigBoolean('email.smtp_secure', false),
    getConfigString('email.smtp_user'),
    getConfigString('email.smtp_pass'),
    getConfigString('email.smtp_from'),
    getConfigString('general.app_name')
  ]);
  const effectiveFrom = from || (user ? `${appName || 'Pak-Labour'} <${user}>` : '');
  return { enabled, host, port, secure: secure || port === 465, user, pass, from: effectiveFrom };
}

export interface StorageRuntimeConfig {
  provider: string;
  region: string;
  accountId: string;
  endpoint: string;
  bucketName: string;
  publicBaseUrl: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export async function getStorageConfig(): Promise<StorageRuntimeConfig> {
  const [provider, region, accountId, endpoint, bucketName, publicBaseUrl, accessKeyId, secretAccessKey] =
    await Promise.all([
      getConfigString('storage.provider'),
      getConfigString('storage.region'),
      getConfigString('storage.account_id'),
      getConfigString('storage.endpoint'),
      getConfigString('storage.bucket_name'),
      getConfigString('storage.public_base_url'),
      getConfigString('storage.access_key_id'),
      getConfigString('storage.secret_access_key')
    ]);
  const resolvedEndpoint = endpoint
    ? endpoint.replace(/\/+$/, '')
    : accountId
      ? `https://${accountId}.r2.cloudflarestorage.com`
      : '';
  return {
    provider: provider || 'r2',
    region: region || 'auto',
    accountId,
    endpoint: resolvedEndpoint,
    bucketName,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ''),
    accessKeyId,
    secretAccessKey
  };
}

export interface FirebaseRuntimeConfig {
  enabled: boolean;
  projectId: string;
  clientEmail: string;
  privateKey: string;
  serviceAccountJson: string;
}

export async function getFirebaseConfig(): Promise<FirebaseRuntimeConfig> {
  const [enabled, projectId, clientEmail, privateKey, serviceAccountJson] = await Promise.all([
    getConfigBoolean('push.enabled', true),
    getConfigString('push.firebase_project_id'),
    getConfigString('push.firebase_client_email'),
    getConfigString('push.firebase_private_key'),
    getConfigString('push.firebase_service_account_json')
  ]);
  return { enabled, projectId, clientEmail, privateKey, serviceAccountJson };
}

export async function getMaintenanceConfig(): Promise<{
  enabled: boolean;
  notice: string;
  windowStart: string | null;
  windowEnd: string | null;
}> {
  const rows = await loadSettingRows();
  const row = rows.get('maintenance_mode');
  const val = row?.valueJson as
    | { enabled?: boolean; notice?: string; windowStart?: string | null; windowEnd?: string | null }
    | undefined;
  return {
    enabled: Boolean(val?.enabled),
    notice: val?.notice ?? '',
    windowStart: val?.windowStart ?? null,
    windowEnd: val?.windowEnd ?? null
  };
}

/**
 * Safe public projection returned by GET /api/v1/config/app for mobile & web apps.
 * Never exposes any secret or internal credential.
 */
export async function getPublicAppConfig() {
  const [
    appName,
    businessName,
    businessAddress,
    supportEmail,
    supportPhone,
    privacyUrl,
    termsUrl,
    deleteAccountUrl,
    enabledMethods,
    requireReceiptProof,
    gatewayEnabled,
    maintenance
  ] = await Promise.all([
    getConfigString('general.app_name'),
    getConfigString('general.business_name'),
    getConfigString('general.business_address'),
    getConfigString('general.support_email'),
    getConfigString('general.support_phone'),
    getConfigString('general.privacy_url'),
    getConfigString('general.terms_url'),
    getConfigString('general.delete_account_url'),
    getConfigValue<string[]>('payments.direct_enabled_methods'),
    getConfigBoolean('payments.require_receipt_proof', false),
    getConfigBoolean('payments.gateway_enabled', false),
    getMaintenanceConfig()
  ]);

  return {
    appName: appName || 'Pak-Labour',
    businessName: businessName || 'Pak-Labour',
    businessAddress: businessAddress || 'Pakistan',
    supportEmail: supportEmail || null,
    supportPhone: supportPhone || null,
    privacyUrl: privacyUrl || null,
    termsUrl: termsUrl || null,
    deleteAccountUrl: deleteAccountUrl || null,
    platformFeePercent: 0,
    payments: {
      mode: 'DIRECT_P2P',
      enabledMethods: Array.isArray(enabledMethods)
        ? enabledMethods
        : ['JAZZCASH', 'EASYPAISA', 'RAAST', 'BANK_TRANSFER', 'CASH'],
      requireReceiptProof,
      gatewayEnabled
    },
    maintenance
  };
}

/**
 * Returns all integration field specs annotated with masked value, source (db/env/default),
 * isConfigured status, and updatedAt — safe for the Admin Panel Settings console.
 */
export async function listIntegrationSettingsForAdmin() {
  const rows = await loadSettingRows(true);
  return INTEGRATION_FIELD_SPECS.map((spec) => {
    const row = rows.get(spec.key);
    let source: 'database' | 'env' | 'default' = 'default';
    let effectiveRaw: unknown = spec.defaultValue ?? '';
    let isEncrypted = false;
    let decryptError = false;

    if (row !== undefined) {
      source = 'database';
      isEncrypted = isEnvelopeObj(row.valueJson) || (row.isSecret && isEncryptedEnvelope(row.valueJson));
      try {
        effectiveRaw = unwrapStoredValue(row.valueJson, row.isSecret || spec.isSecret);
      } catch {
        decryptError = true;
        effectiveRaw = '';
      }
    } else if (spec.envKey && env[spec.envKey] !== undefined && env[spec.envKey] !== '') {
      source = 'env';
      effectiveRaw = env[spec.envKey];
    }

    const stringVal =
      effectiveRaw === null || effectiveRaw === undefined
        ? ''
        : typeof effectiveRaw === 'string'
          ? effectiveRaw
          : JSON.stringify(effectiveRaw);
    const isConfigured = spec.type === 'boolean' ? true : stringVal.trim().length > 0;

    return {
      key: spec.key,
      category: spec.category,
      label: spec.label,
      type: spec.type,
      isSecret: spec.isSecret,
      description: spec.description ?? null,
      source,
      isEncrypted,
      decryptError,
      isConfigured,
      value: spec.isSecret ? null : effectiveRaw,
      maskedValue: spec.isSecret ? maskSecret(stringVal) : null,
      updatedAt: row?.updatedAt ?? null
    };
  });
}
