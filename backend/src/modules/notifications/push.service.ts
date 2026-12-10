import { env } from '../../config/env';
import { logger } from '../../config/logger';

export interface PushPayload {
  token: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/**
 * Best-effort Firebase Cloud Messaging delivery.
 *
 * Uses the legacy FCM HTTP endpoint when `FCM_SERVER_KEY` is configured. When it
 * is not configured (default in development) this is a no-op so the in-app
 * notification record is still stored in PostgreSQL. See
 * `docs/11-notifications-and-push.md` for production setup (FCM HTTP v1 / APNs).
 */
export async function sendPushNotification(payload: PushPayload): Promise<boolean> {
  if (!env.FCM_SERVER_KEY) {
    logger.debug({ type: 'push_skipped_unconfigured' }, 'FCM_SERVER_KEY not set; skipping push delivery');
    return false;
  }

  try {
    const res = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        Authorization: `key=${env.FCM_SERVER_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        to: payload.token,
        notification: { title: payload.title, body: payload.body },
        data: payload.data ?? {}
      })
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, 'FCM push delivery failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err }, 'FCM push delivery error');
    return false;
  }
}
