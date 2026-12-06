import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { sendSuccess } from '../../utils/response';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get('/platform', requirePermission('analytics.view'), async (_req, res, next) => {
  try {
    const [
      totalJobs,
      completedJobs,
      totalBids,
      acceptedBids,
      activeUsers30d,
      openTickets,
      resolvedTickets,
      categoryDemand
    ] = await Promise.all([
      prisma.job.count({ where: { deletedAt: null } }),
      prisma.job.count({ where: { deletedAt: null, status: 'COMPLETED' } }),
      prisma.bid.count(),
      prisma.bid.count({ where: { status: 'ACCEPTED' } }),
      prisma.user.count({
        where: {
          deletedAt: null,
          lastLoginAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        }
      }),
      prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] } } }),
      prisma.supportTicket.count({ where: { status: { in: ['RESOLVED', 'CLOSED'] } } }),
      prisma.category.findMany({
        where: { isActive: true },
        select: { id: true, name: true, _count: { select: { jobs: true } } },
        orderBy: { sortOrder: 'asc' }
      })
    ]);

    const bidAcceptanceRate = totalBids > 0 ? Number(((acceptedBids / totalBids) * 100).toFixed(1)) : 0;
    const jobCompletionRate = totalJobs > 0 ? Number(((completedJobs / totalJobs) * 100).toFixed(1)) : 0;

    sendSuccess(res, {
      activeUsers30d,
      totalJobs,
      completedJobs,
      totalBids,
      acceptedBids,
      bidAcceptanceRate,
      jobCompletionRate,
      openTickets,
      resolvedTickets,
      categoryDemand: categoryDemand.map((c) => ({ name: c.name, jobs: c._count.jobs }))
    });
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/geographic', requirePermission('analytics.view'), async (_req, res, next) => {
  try {
    const [jobsByCity, workersByCity] = await Promise.all([
      prisma.job.groupBy({
        by: ['city', 'province'],
        where: { deletedAt: null },
        _count: { _all: true }
      }),
      prisma.user.groupBy({
        by: ['city', 'province'],
        where: { deletedAt: null, accountType: 'WORKER', city: { not: null } },
        _count: { _all: true }
      })
    ]);

    const cityMap = new Map<
      string,
      { city: string; province: string | null; jobCount: number; workerCount: number }
    >();

    for (const j of jobsByCity) {
      const key = j.city.toLowerCase();
      cityMap.set(key, {
        city: j.city,
        province: j.province,
        jobCount: j._count._all,
        workerCount: 0
      });
    }

    for (const w of workersByCity) {
      if (!w.city) continue;
      const key = w.city.toLowerCase();
      const existing = cityMap.get(key);
      if (existing) {
        existing.workerCount += w._count._all;
      } else {
        cityMap.set(key, {
          city: w.city,
          province: w.province,
          jobCount: 0,
          workerCount: w._count._all
        });
      }
    }

    sendSuccess(res, {
      privacyNotice: 'Aggregated city/province counts only; exact private user coordinates are omitted.',
      regions: Array.from(cityMap.values()).sort((a, b) => b.jobCount - a.jobCount)
    });
  } catch (err) {
    next(err);
  }
});
