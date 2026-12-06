import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from '../config/env';

export interface AccessTokenPayload {
  sub: string;
  sessionId: string;
  roleSlug: string;
  type: 'admin_access';
}

export interface RefreshTokenPayload {
  sub: string;
  sessionId: string;
  tokenFamily: string;
  type: 'admin_refresh';
}

export interface MobileAccessTokenPayload {
  sub: string;
  sessionId: string;
  activeRole: string;
  type: 'mobile_access';
}

export interface MobileRefreshTokenPayload {
  sub: string;
  sessionId: string;
  tokenFamily: string;
  type: 'mobile_refresh';
}

export function signMobileAccessToken(payload: Omit<MobileAccessTokenPayload, 'type'>): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn']
  };
  return jwt.sign({ ...payload, type: 'mobile_access' }, env.JWT_ACCESS_SECRET, options);
}

export function signMobileRefreshToken(payload: Omit<MobileRefreshTokenPayload, 'type'>): string {
  const options: SignOptions = {
    expiresIn: '30d'
  };
  return jwt.sign({ ...payload, type: 'mobile_refresh' }, env.JWT_REFRESH_SECRET, options);
}

export function verifyMobileAccessToken(token: string): MobileAccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as MobileAccessTokenPayload;
  if (decoded.type !== 'mobile_access') {
    throw new Error('Invalid mobile access token type');
  }
  return decoded;
}

export function verifyMobileRefreshToken(token: string): MobileRefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as MobileRefreshTokenPayload;
  if (decoded.type !== 'mobile_refresh') {
    throw new Error('Invalid mobile refresh token type');
  }
  return decoded;
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type'>): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn']
  };
  return jwt.sign({ ...payload, type: 'admin_access' }, env.JWT_ACCESS_SECRET, options);
}

export function signRefreshToken(payload: Omit<RefreshTokenPayload, 'type'>): string {
  const options: SignOptions = {
    expiresIn: `${env.JWT_REFRESH_EXPIRES_DAYS}d` as SignOptions['expiresIn']
  };
  return jwt.sign({ ...payload, type: 'admin_refresh' }, env.JWT_REFRESH_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
  if (decoded.type !== 'admin_access') {
    throw new Error('Invalid access token type');
  }
  return decoded;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
  if (decoded.type !== 'admin_refresh') {
    throw new Error('Invalid refresh token type');
  }
  return decoded;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function validatePasswordPolicy(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (password.length < 10) errors.push('Password must be at least 10 characters');
  if (!/[A-Z]/.test(password)) errors.push('Password must contain an uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('Password must contain a lowercase letter');
  if (!/[0-9]/.test(password)) errors.push('Password must contain a number');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('Password must contain a special character');
  return { valid: errors.length === 0, errors };
}
