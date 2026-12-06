import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'mfaSecret',
  'mfaSecretEncrypted',
  'authorization',
  'cookie'
]);

export function redactSensitiveData(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map(redactSensitiveData);
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v);
      }
    }
    return out;
  }
  return input;
}

export interface RecordAuditParams {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  metadata?: unknown;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  try {
    const sanitized = params.metadata
      ? (redactSensitiveData(params.metadata) as Prisma.InputJsonValue)
      : undefined;

    await prisma.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        actorRole: params.actorRole ?? null,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId ?? null,
        correlationId: params.correlationId ?? null,
        ipAddress: params.ipAddress ?? null,
        metadataJson: sanitized
      }
    });
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : 'Unknown error', action: params.action },
      'Failed to persist audit log entry'
    );
  }
}
