import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  validatePasswordPolicy,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken
} from '../src/utils/jwt';
import { redactSensitiveData } from '../src/modules/audit-logs/audit.service';

describe('Security & JWT Utilities', () => {
  it('enforces strong password policy', () => {
    expect(validatePasswordPolicy('short').valid).toBe(false);
    expect(validatePasswordPolicy('alllowercase123!').valid).toBe(false);
    expect(validatePasswordPolicy('NoSpecialChar123').valid).toBe(false);
    expect(validatePasswordPolicy('ValidPass!2026').valid).toBe(true);
  });

  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('StrongPass!2026');
    expect(hash).not.toBe('StrongPass!2026');
    expect(await verifyPassword('StrongPass!2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass!2026', hash)).toBe(false);
  });

  it('signs and verifies access and refresh tokens separately', () => {
    const access = signAccessToken({ sub: 'u1', sessionId: 's1', roleSlug: 'super-admin' });
    const refresh = signRefreshToken({ sub: 'u1', sessionId: 's1', tokenFamily: 'f1' });

    const decodedAccess = verifyAccessToken(access);
    expect(decodedAccess.sub).toBe('u1');
    expect(decodedAccess.type).toBe('admin_access');

    const decodedRefresh = verifyRefreshToken(refresh);
    expect(decodedRefresh.tokenFamily).toBe('f1');
    expect(decodedRefresh.type).toBe('admin_refresh');

    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
  });

  it('hashes tokens deterministically with SHA-256', () => {
    const h1 = hashToken('sample-token');
    const h2 = hashToken('sample-token');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });

  it('redacts sensitive secrets from audit metadata', () => {
    const clean = redactSensitiveData({
      email: 'admin@paklabour.pk',
      password: 'secret-password',
      nested: { refreshToken: 'abc', safeField: 42 }
    }) as Record<string, unknown>;

    expect(clean.email).toBe('admin@paklabour.pk');
    expect(clean.password).toBe('[REDACTED]');
    expect((clean.nested as Record<string, unknown>).refreshToken).toBe('[REDACTED]');
    expect((clean.nested as Record<string, unknown>).safeField).toBe(42);
  });
});
