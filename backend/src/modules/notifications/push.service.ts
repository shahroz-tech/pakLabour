import {
  App,
  applicationDefault,
  cert,
  deleteApp,
  getApps,
  initializeApp,
  ServiceAccount
} from 'firebase-admin/app';
import { getMessaging, Messaging, MulticastMessage } from 'firebase-admin/messaging';
import { getFirebaseConfig, FirebaseRuntimeConfig } from '../../config/runtimeConfig';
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
let cachedSignature = '';

function configSignature(cfg: FirebaseRuntimeConfig): string {
  return `${cfg.enabled}|${cfg.projectId}|${cfg.clientEmail}|${cfg.privateKey.slice(0, 32)}|${cfg.serviceAccountJson.slice(0, 32)}`;
}

export function resetFirebaseCache(): void {
  if (cachedFirebaseApp) {
    const appToDelete = cachedFirebaseApp;
    cachedFirebaseApp = null;
    cachedSignature = '';
    deleteApp(appToDelete).catch(() => {});
  } else {
    cachedSignature = '';
  }
}

function parseServiceAccount(cfg: FirebaseRuntimeConfig): ServiceAccount | null {
  if (cfg.serviceAccountJson) {
    try {
      const raw = cfg.serviceAccountJson.trim();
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
      logger.warn({ err }, 'Invalid Firebase Service Account JSON configuration');
    }
  }

  if (cfg.projectId && cfg.clientEmail && cfg.privateKey) {
    return {
      projectId: cfg.projectId,
      clientEmail: cfg.clientEmail,
      privateKey: cfg.privateKey.replace(/\\n/g, '\n')
    };
  }

  return null;
}

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  const cfg = await getFirebaseConfig();
  if (!cfg.enabled) return null;

  const sig = configSignature(cfg);
  if (cachedFirebaseApp && cachedSignature === sig) {
    return getMessaging(cachedFirebaseApp);
  }

  // Re-initialize when credentials changed in Admin Panel
  if (cachedFirebaseApp && cachedSignature !== sig) {
    const oldApp = cachedFirebaseApp;
    cachedFirebaseApp = null;
    try {
      await deleteApp(oldApp);
    } catch {
      // ignore
    }
  }

  try {
    const existing = getApps().find((a) => a.name === 'paklabour');
    if (existing && cachedSignature === sig) {
      cachedFirebaseApp = existing;
      return getMessaging(cachedFirebaseApp);
    }
    if (existing) {
      try {
        await deleteApp(existing);
      } catch {
        // ignore
      }
    }

    const sa = parseServiceAccount(cfg);
    if (sa) {
      cachedFirebaseApp = initializeApp(
        { credential: cert(sa), projectId: sa.projectId },
        'paklabour'
      );
      cachedSignature = sig;
      return getMessaging(cachedFirebaseApp);
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      cachedFirebaseApp = initializeApp({ credential: applicationDefault() }, 'paklabour');
      cachedSignature = sig;
      return getMessaging(cachedFirebaseApp);
    }
  } catch (err) {
    logger.warn({ err }, 'Failed to initialize Firebase Admin SDK');
  }

  cachedSignature = '';
  return null;
}

export async function isPushConfigured(): Promise<boolean> {
  const cfg = await getFirebaseConfig();
  if (!cfg.enabled) return false;
  if (parseServiceAccount(cfg)) return true;
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return true;
  return false;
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
 * (FCM HTTP v1). Automatically retries once on transient errors and returns
 * permanently invalid/unregistered tokens for cleanup.
 */
export async function sendMulticastPushNotification(
  payload: MulticastPushPayload
): Promise<MulticastPushResult> {
  const tokens = [...new Set(payload.tokens.map((t) => t.trim()).filter(Boolean))];
  if (tokens.length === 0) {
    return { sentCount: 0, failedCount: 0, invalidTokens: [] };
  }

  const messaging = await getFirebaseMessaging();
  if (!messaging) {
    logger.debug({ type: 'push_skipped_unconfigured' }, 'Firebase Admin (FCM HTTP v1) not configured; skipping push');
    return { sentCount: 0, failedCount: 0, invalidTokens: [] };
  }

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
