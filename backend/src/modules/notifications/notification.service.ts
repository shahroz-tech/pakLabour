import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { boundingBox, haversineKm } from '../../utils/geo';
import { sendPushNotification } from './push.service';

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  metadata?: Prisma.InputJsonValue;
  /** Deterministic key that prevents duplicate records for the same event. */
  dedupeKey?: string;
}

/**
 * Persists an in-app notification and best-effort pushes it to the user's
 * devices. Any failure (including a duplicate dedupeKey) is swallowed so that
 * notification problems can never break the primary business operation.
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

    // Best-effort push; the in-app record above is already stored regardless.
    try {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { fcmToken: true }
      });
      if (user?.fcmToken) {
        await sendPushNotification({
          token: user.fcmToken,
          title: input.title,
          body: input.body,
          data: { type: input.type }
        });
      }
    } catch {
      // ignore push failures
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
        body: `New construction job near your location: "${job.title}". Open PakLabour to view details.`,
        metadata: { deepLink: `/jobs/${job.id}`, jobId: job.id, city: job.city },
        dedupeKey: `job-nearby:${job.id}:${worker.id}`
      })
    )
  );

  return eligible.length;
}
