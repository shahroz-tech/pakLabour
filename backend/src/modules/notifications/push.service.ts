import {
  App,
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  ServiceAccount
} from 'firebase-admin/app';
import { getMessaging, Messaging, MulticastMessage } from 'firebase-admin/messaging';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export interface PushPayload {
  token: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channelId?: string;
  collapseKey?: string;
}

export interface MulticastPushPayload {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channelId?: string;
  collapseKey?: string;
}

export interface MulticastPushResult {
  sentCount: number;
  failedCount: number;
  invalidTokens: string[];
}

let cachedFirebaseApp: App | null = null;
let firebaseInitAttempted = false;

function parseServiceAccountFromEnv(): ServiceAccount | null {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const raw = env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
      const jsonText = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText) as Record<string, string>;
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, '\n')
        };
      }
    } catch (err) {
      logger.warn({ err }, 'Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration');
    }
  }

  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    };
  }

  return null;
}

export function getFirebaseMessaging(): Messaging | null {
  if (cachedFirebaseApp) {
    return getMessaging(cachedFirebaseApp);
  }
  if (firebaseInitAttempted) {
    return null;
  }
  firebaseInitAttempted = true;

  try {
    const existing = getApps().find((a) => a.name === 'paklabour');
    if (existing) {
      cachedFirebaseApp = existing;
      return getMessaging(cachedFirebaseApp);
    }

    const sa = parseServiceAccountFromEnv();
    if (sa) {
      cachedFirebaseApp = initializeApp(
        { credential: cert(sa), projectId: sa.projectId },
        'paklabour'
      );
      return getMessaging(cachedFirebaseApp);
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      cachedFirebaseApp = initializeApp({ credential: applicationDefault() }, 'paklabour');
      return getMessaging(cachedFirebaseApp);
    }
  } catch (err) {
    logger.warn({ err }, 'Failed to initialize Firebase Admin SDK');
  }
  return null;
}

export function isPushConfigured(): boolean {
  return Boolean(getFirebaseMessaging() || env.FCM_SERVER_KEY);
}

function stringifyData(data?: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!data) return out;
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    out[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return out;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

const TRANSIENT_ERROR_CODES = new Set([
  'messaging/internal-error',
  'messaging/server-unavailable',
  'messaging/quota-exceeded'
]);

/**
 * Sends a push notification to multiple device tokens using Firebase Admin SDK
 * (FCM HTTP v1). Automatically retries once on transient FCM errors and returns
 * any permanently invalid/unregistered tokens for cleanup.
 */
export async function sendMulticastPushNotification(
  payload: MulticastPushPayload
): Promise<MulticastPushResult> {
  const tokens = [...new Set(payload.tokens.map((t) => t.trim()).filter(Boolean))];
  if (tokens.length === 0) {
    return { sentCount: 0, failedCount: 0, invalidTokens: [] };
  }

  const messaging = getFirebaseMessaging();
  if (messaging) {
    const channelId = payload.channelId ?? 'paklabour_general';
    const data = stringifyData(payload.data);

    const buildMessage = (targetTokens: string[]): MulticastMessage => ({
      tokens: targetTokens,
      notification: {
        title: payload.title,
        body: payload.body
      },
      data,
      android: {
        priority: 'high',
        collapseKey: payload.collapseKey,
        notification: {
          channelId,
          sound: 'default',
          tag: payload.collapseKey
        }
      },
      apns: {
        headers: {
          'apns-push-type': 'alert',
          'apns-priority': '10'
        },
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
            'mutable-content': 1
          }
        }
      }
    });

    try {
      const response = await messaging.sendEachForMulticast(buildMessage(tokens));
      const invalidTokens: string[] = [];
      const retryTokens: string[] = [];
      let sentCount = response.successCount;

      response.responses.forEach((resp, idx) => {
        if (resp.success) return;
        const code = resp.error?.code ?? '';
        if (INVALID_TOKEN_CODES.has(code)) {
          invalidTokens.push(tokens[idx]);
        } else if (TRANSIENT_ERROR_CODES.has(code)) {
          retryTokens.push(tokens[idx]);
        }
      });

      if (retryTokens.length > 0) {
        const retryResp = await messaging.sendEachForMulticast(buildMessage(retryTokens));
        sentCount += retryResp.successCount;
        retryResp.responses.forEach((resp, idx) => {
          if (!resp.success && INVALID_TOKEN_CODES.has(resp.error?.code ?? '')) {
            invalidTokens.push(retryTokens[idx]);
          }
        });
      }

      return {
        sentCount,
        failedCount: tokens.length - sentCount,
        invalidTokens
      };
    } catch (err) {
      logger.warn({ err }, 'Firebase Admin FCM multicast failed');
      return { sentCount: 0, failedCount: tokens.length, invalidTokens: [] };
    }
  }

  // Legacy FCM fallback only if Firebase Admin credentials are absent but FCM_SERVER_KEY is set
  if (!env.FCM_SERVER_KEY) {
    logger.debug({ type: 'push_skipped_unconfigured' }, 'Firebase Admin not configured; skipping push delivery');
    return { sentCount: 0, failedCount: 0, invalidTokens: [] };
  }

  let sentCount = 0;
  const invalidTokens: string[] = [];
  for (const token of tokens) {
    try {
      const res = await fetch('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          Authorization: `key=${env.FCM_SERVER_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          to: token,
          priority: 'high',
          notification: { title: payload.title, body: payload.body },
          data: payload.data ?? {}
        })
      });
      if (res.ok) {
        sentCount += 1;
      } else if (res.status === 404 || res.status === 410) {
        invalidTokens.push(token);
      }
    } catch (err) {
      logger.warn({ err }, 'Legacy FCM push delivery error');
    }
  }

  return { sentCount, failedCount: tokens.length - sentCount, invalidTokens };
}

/** Backwards-compatible single-token helper. */
export async function sendPushNotification(payload: PushPayload): Promise<boolean> {
  const res = await sendMulticastPushNotification({
    tokens: [payload.token],
    title: payload.title,
    body: payload.body,
    data: payload.data,
    channelId: payload.channelId,
    collapseKey: payload.collapseKey
  });
  return res.sentCount > 0;
}
