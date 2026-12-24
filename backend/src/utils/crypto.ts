import crypto from 'crypto';
import { env } from '../config/env';

const ENVELOPE_PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

let cachedKey: Buffer | null = null;
let cachedRawSource: string | null = null;

function resolveEncryptionKey(): Buffer | null {
  const raw = env.SETTINGS_ENCRYPTION_KEY?.trim() || '';
  if (!raw) return null;
  if (cachedKey && cachedRawSource === raw) return cachedKey;

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    cachedKey = Buffer.from(raw, 'hex');
  } else {
    // Derive a deterministic 32-byte key from a strong passphrase
    cachedKey = crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  cachedRawSource = raw;
  return cachedKey;
}

export function isEncryptionConfigured(): boolean {
  return resolveEncryptionKey() !== null;
}

export function isEncryptedEnvelope(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(ENVELOPE_PREFIX);
}

/**
 * Encrypts a string value with AES-256-GCM.
 * Returns format: enc:v1:<iv_b64>:<tag_b64>:<cipher_b64>
 */
export function encryptSecret(plaintext: string): string {
  const key = resolveEncryptionKey();
  if (!key) {
    throw new Error(
      'SETTINGS_ENCRYPTION_KEY is not configured. Set a 64-character hex key in backend .env to save encrypted credentials.'
    );
  }
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM envelope. If the value is not encrypted (legacy plaintext),
 * returns it as-is so migrations don't crash.
 */
export function decryptSecret(value: string): string {
  if (!isEncryptedEnvelope(value)) return value;
  const key = resolveEncryptionKey();
  if (!key) {
    throw new Error('SETTINGS_ENCRYPTION_KEY is missing; cannot decrypt stored credential.');
  }
  const body = value.slice(ENVELOPE_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted credential envelope.');
  }
  const [ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(cipherB64, 'base64');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/**
 * Produces a safe masked display string showing at most the last 4 characters.
 */
export function maskSecret(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}
