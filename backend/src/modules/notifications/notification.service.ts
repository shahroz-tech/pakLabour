import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { boundingBox, haversineKm } from '../../utils/geo';
import { sendMulticastPushNotification } from './push.service';

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  metadata?: Prisma.InputJsonValue;
  /** Deterministic key that prevents duplicate records for the same event. */
  dedupeKey?: string;
}

function channelForType(type: string): string {
  if (type === 'NEW_MESSAGE' || type === 'NEW_VOICE_MESSAGE') return 'paklabour_messages';
  if (type === 'NEW_JOB_NEARBY') return 'paklabour_jobs';
  return 'paklabour_orders';
}

function buildLockScreenSafePushText(
  input: CreateNotificationInput,
  allowMessagePreview: boolean
): { title: string; body: string } {
  const meta =
    input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? (input.metadata as Record<string, unknown>)
      : {};
  const isPrivateMsg =
    meta.isPrivateMessage === true ||
    input.type === 'NEW_MESSAGE' ||
    input.type === 'NEW_VOICE_MESSAGE';

  if (isPrivateMsg && !allowMessagePreview) {
    if (input.type === 'NEW_VOICE_MESSAGE') {
      return { title: 'Pak-Labour', body: 'You have received a new voice message.' };
    }
    return { title: 'Pak-Labour', body: 'You have received a new message.' };
  }
  return { title: input.title, body: input.body };
}

/**
 * Persists an in-app notification and best-effort pushes it to all active
 * registered devices of the user. Any failure (including duplicate dedupeKey)
 * is swallowed so notification errors never break primary business operations.
 */
export async function createNotification(input: CreateNotificationInput) {
  try {
    if (input.dedupeKey) {
      const existing = await prisma.notification.findUnique({ where: { dedupeKey: input.dedupeKey } });
      if (existing) return existing;
    }

    const notification = await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        channel: 'IN_APP',
        title: input.title,
        body: input.body,
        metadata: input.metadata,
        dedupeKey: input.dedupeKey,
        deliveryStatus: 'SENT',
        sentAt: new Date()
      }
    });

    // Best-effort multi-device push delivery
    try {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: {
          fcmToken: true,
          pushEnabled: true,
          messagePreviewOnLockScreen: true,
          deviceTokens: {
            where: { isActive: true },
            select: { token: true }
          }
        }
      });

      if (user && user.pushEnabled) {
        const tokens = new Set<string>(user.deviceTokens.map((d) => d.token));
        if (user.fcmToken) tokens.add(user.fcmToken);

        if (tokens.size > 0) {
          const metaObj =
            input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
              ? (input.metadata as Record<string, unknown>)
              : {};
          const pushText = buildLockScreenSafePushText(input, user.messagePreviewOnLockScreen);

          const result = await sendMulticastPushNotification({
            tokens: [...tokens],
            title: pushText.title,
            body: pushText.body,
            channelId: channelForType(input.type),
            collapseKey: input.dedupeKey,
            data: {
              notificationId: notification.id,
              type: input.type,
              ...metaObj
            }
          });

          if (result.invalidTokens.length > 0) {
            await prisma.deviceToken.updateMany({
              where: { token: { in: result.invalidTokens } },
              data: { isActive: false }
            });
            if (user.fcmToken && result.invalidTokens.includes(user.fcmToken)) {
              await prisma.user.update({
                where: { id: input.userId },
                data: { fcmToken: null }
              });
            }
          }
        }
      }
    } catch (pushErr) {
      logger.debug({ err: pushErr, userId: input.userId }, 'Push delivery failed after in-app save');
    }

    return notification;
  } catch (err) {
    logger.warn({ err, type: input.type, userId: input.userId }, 'Failed to create notification');
    return null;
  }
}

export interface JobAlertInput {
  id: string;
  title: string;
  city: string;
  categoryId: string;
  latitude: number | null;
  longitude: number | null;
}

/**
 * Notifies eligible workers about a newly published job.
 *
 * Eligibility: alerts enabled, active account, has a preferred location, matches
 * the job category (or has no category filter) and is within the worker's own
 * configured radius. Uses a bounding-box DB pre-filter plus an exact haversine
 * check — never city-name matching.
 */
export async function notifyWorkersOfNewJob(job: JobAlertInput): Promise<number> {
  if (job.latitude === null || job.longitude === null) return 0;

  // The largest selectable radius is 100 km, so bound the DB scan by that.
  const box = boundingBox(job.latitude, job.longitude, 100);

  const candidates = await prisma.workerProfile.findMany({
    where: {
      jobAlertsEnabled: true,
      latitude: { gte: box.minLat, lte: box.maxLat },
      longitude: { gte: box.minLng, lte: box.maxLng },
      user: { deletedAt: null, status: 'ACTIVE' }
    },
    select: {
      id: true,
      userId: true,
      latitude: true,
      longitude: true,
      serviceRadiusKm: true,
      alertCategoryIds: true
    }
  });

  const eligible = candidates.filter((worker) => {
    if (worker.latitude === null || worker.longitude === null) return false;
    if (worker.alertCategoryIds.length > 0 && !worker.alertCategoryIds.includes(job.categoryId)) return false;
    const distance = haversineKm(job.latitude!, job.longitude!, worker.latitude, worker.longitude);
    return distance <= worker.serviceRadiusKm;
  });

  await Promise.all(
    eligible.slice(0, 200).map((worker) =>
      createNotification({
        userId: worker.userId,
        type: 'NEW_JOB_NEARBY',
        title: 'New job near you',
        body: `A new job is available near your selected location: "${job.title}".`,
        metadata: { deepLink: `/jobs/${job.id}`, jobId: job.id, city: job.city },
        dedupeKey: `job-nearby:${job.id}:${worker.id}`
      })
    )
  );

  return eligible.length;
}
