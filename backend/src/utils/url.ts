import { z } from 'zod';

/**
 * Checks that a string is a valid http:// or https:// URL.
 * Rejects javascript:, data:, file:, vbscript:, ftp:, etc.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .refine(isSafeHttpUrl, { message: 'URL must start with http:// or https://' });

export const pakMobileRegex = /^(\+92|0)3\d{9}$/;
export const pakIbanRegex = /^PK\d{2}[A-Z]{4}\d{16}$/i;

export function normalizeAccountNumber(method: string, raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if ((method === 'JAZZCASH' || method === 'EASYPAISA') && cleaned.startsWith('+923') && cleaned.length === 13) {
    return `0${cleaned.slice(3)}`;
  }
  if (method === 'BANK_TRANSFER' && /^PK/i.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return cleaned;
}
