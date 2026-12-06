import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';

const dateRangeSchema = z.object({
  from: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  granularity: z.enum(['daily', 'weekly', 'monthly']).default('daily')
});

function buildDateFilter(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {})
  };
}

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get(
  '/overview',
  requirePermission('dashboard.view'),
  validate({ query: dateRangeSchema }),
  async (req, res, next) => {
    try {
      const { from, to } = req.query as { from?: string; to?: string };
      const createdFilter = buildDateFilter(from, to);

      const [
        totalUsers,
        totalCustomers,
        totalWorkers,
        verifiedWorkers,
        pendingWorkerVerifications,
        activeJobs,
        completedJobs,
        openJobs,
        pendingBids,
        acceptedBids,
        totalTransactions,
        successfulPayments,
        pendingPayments,
        reportedUsers,
        openComplaints,
        ratingAgg
      ] = await Promise.all([
        prisma.user.count({ where: { deletedAt: null, ...(createdFilter ? { createdAt: createdFilter } : {}) } }),
        prisma.user.count({
          where: { deletedAt: null, accountType: 'CUSTOMER', ...(createdFilter ? { createdAt: createdFilter } : {}) }
        }),
        prisma.user.count({
          where: { deletedAt: null, accountType: 'WORKER', ...(createdFilter ? { createdAt: createdFilter } : {}) }
        }),
        prisma.workerProfile.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.workerVerification.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
        prisma.job.count({ where: { deletedAt: null, status: 'IN_PROGRESS' } }),
        prisma.job.count({ where: { deletedAt: null, status: 'COMPLETED' } }),
        prisma.job.count({ where: { deletedAt: null, status: 'OPEN' } }),
        prisma.bid.count({ where: { status: 'PENDING' } }),
        prisma.bid.count({ where: { status: 'ACCEPTED' } }),
        prisma.payment.count({ where: createdFilter ? { createdAt: createdFilter } : undefined }),
        prisma.payment.count({
          where: { status: 'SUCCEEDED', ...(createdFilter ? { createdAt: createdFilter } : {}) }
        }),
        prisma.payment.count({
          where: { status: 'PENDING', ...(createdFilter ? { createdAt: createdFilter } : {}) }
        }),
        prisma.report.count({ where: { reportedUserId: { not: null } } }),
        prisma.report.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW', 'ESCALATED'] } } }),
        prisma.workerProfile.aggregate({ _avg: { averageRating: true } })
      ]);

      sendSuccess(res, {
        status: 'ok',
        metrics: {
          totalUsers,
          totalCustomers,
          totalWorkers,
          verifiedWorkers,
          pendingWorkerVerifications,
          activeJobs,
          completedJobs,
          openJobs,
          pendingBids,
          acceptedBids,
          totalTransactions,
          successfulPayments,
          pendingPayments,
          reportedUsers,
          openComplaints,
          averageWorkerRating: Number((ratingAgg._avg.averageRating ?? 0).toFixed(2))
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

dashboardRouter.get(
  '/analytics',
  requirePermission('dashboard.view'),
  validate({ query: dateRangeSchema }),
  async (req, res, next) => {
    try {
      const { from, to } = req.query as { from?: string; to?: string };
      const createdFilter = buildDateFilter(from, to);

      const [users, jobs, bids, payments, categories, sentimentGroups, cityUsers, cityJobs] =
        await Promise.all([
          prisma.user.findMany({
            where: { deletedAt: null, ...(createdFilter ? { createdAt: createdFilter } : {}) },
            select: { accountType: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
            take: 1000
          }),
          prisma.job.findMany({
            where: { deletedAt: null, ...(createdFilter ? { createdAt: createdFilter } : {}) },
            select: { status: true, createdAt: true, categoryId: true },
            orderBy: { createdAt: 'asc' },
            take: 1000
          }),
          prisma.bid.findMany({
            where: createdFilter ? { createdAt: createdFilter } : undefined,
            select: { status: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
            take: 1000
          }),
          prisma.payment.findMany({
            where: { status: 'SUCCEEDED', ...(createdFilter ? { createdAt: createdFilter } : {}) },
            select: { amountPkr: true, platformFeePkr: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
            take: 1000
          }),
          prisma.category.findMany({
            where: { isActive: true },
            select: { id: true, name: true, _count: { select: { jobs: true } } },
            orderBy: { sortOrder: 'asc' }
          }),
          prisma.sentimentAnalysis.groupBy({
            by: ['label'],
            _count: { _all: true }
          }),
          prisma.user.groupBy({
            by: ['city'],
            where: { deletedAt: null, city: { not: null } },
            _count: { _all: true }
          }),
          prisma.job.groupBy({
            by: ['city'],
            where: { deletedAt: null },
            _count: { _all: true }
          })
        ]);

      const dayBucket = (d: Date) => d.toISOString().slice(0, 10);
      const trendMap = new Map<
        string,
        {
          date: string;
          customers: number;
          workers: number;
          jobsPosted: number;
          jobsCompleted: number;
          bidsSubmitted: number;
          bidsAccepted: number;
          transactionVolumePkr: number;
          platformRevenuePkr: number;
        }
      >();

      const ensureBucket = (date: string) => {
        let entry = trendMap.get(date);
        if (!entry) {
          entry = {
            date,
            customers: 0,
            workers: 0,
            jobsPosted: 0,
            jobsCompleted: 0,
            bidsSubmitted: 0,
            bidsAccepted: 0,
            transactionVolumePkr: 0,
            platformRevenuePkr: 0
          };
          trendMap.set(date, entry);
        }
        return entry;
      };

      for (const u of users) {
        const b = ensureBucket(dayBucket(u.createdAt));
        if (u.accountType === 'CUSTOMER') b.customers += 1;
        if (u.accountType === 'WORKER') b.workers += 1;
      }
      for (const j of jobs) {
        const b = ensureBucket(dayBucket(j.createdAt));
        b.jobsPosted += 1;
        if (j.status === 'COMPLETED') b.jobsCompleted += 1;
      }
      for (const bid of bids) {
        const b = ensureBucket(dayBucket(bid.createdAt));
        b.bidsSubmitted += 1;
        if (bid.status === 'ACCEPTED') b.bidsAccepted += 1;
      }
      for (const p of payments) {
        const b = ensureBucket(dayBucket(p.createdAt));
        b.transactionVolumePkr += Number(p.amountPkr);
        b.platformRevenuePkr += Number(p.platformFeePkr);
      }

      const timeline = Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      sendSuccess(res, {
        timeline,
        popularCategories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          jobCount: c._count.jobs
        })),
        sentimentDistribution: sentimentGroups.map((s) => ({
          label: s.label ?? 'UNCLASSIFIED',
          count: s._count._all
        })),
        geographicUsers: cityUsers.map((c) => ({ city: c.city ?? 'Unknown', count: c._count._all })),
        geographicJobs: cityJobs.map((c) => ({ city: c.city, count: c._count._all }))
      });
    } catch (err) {
      next(err);
    }
  }
);

dashboardRouter.get('/activity', requirePermission('dashboard.view'), async (_req, res, next) => {
  try {
    const [
      recentRegistrations,
      recentJobs,
      recentBids,
      recentPayments,
      pendingVerifications,
      pendingReports,
      latestAdminActivity
    ] = await Promise.all([
      prisma.user.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, fullName: true, email: true, accountType: true, status: true, createdAt: true }
      }),
      prisma.job.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, title: true, city: true, budgetPkr: true, status: true, createdAt: true }
      }),
      prisma.bid.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          proposedAmountPkr: true,
          status: true,
          createdAt: true,
          job: { select: { id: true, title: true } }
        }
      }),
      prisma.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, amountPkr: true, method: true, status: true, createdAt: true }
      }),
      prisma.workerVerification.findMany({
        where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } },
        orderBy: { submittedAt: 'asc' },
        take: 5,
        select: {
          id: true,
          workerId: true,
          documentType: true,
          status: true,
          submittedAt: true,
          worker: { select: { user: { select: { fullName: true } } } }
        }
      }),
      prisma.report.findMany({
        where: { status: { in: ['OPEN', 'UNDER_REVIEW', 'ESCALATED'] } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, category: true, priority: true, status: true, createdAt: true }
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          action: true,
          resourceType: true,
          actorRole: true,
          createdAt: true,
          actor: { select: { fullName: true } }
        }
      })
    ]);

    sendSuccess(res, {
      recentRegistrations,
      recentJobs,
      recentBids,
      recentPayments,
      pendingVerifications,
      pendingReports,
      latestAdminActivity
    });
  } catch (err) {
    next(err);
  }
});
