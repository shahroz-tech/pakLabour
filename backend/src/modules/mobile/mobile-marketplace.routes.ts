import { Router } from 'express';
import { Prisma, WorkerAvailability } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireMobileAuth } from '../../middleware/mobileAuth';
import { validate } from '../../middleware/validate';
import { notifyWorkersOfNewJob } from '../notifications/notification.service';
import { recomputeWorkerRecommendationScore } from '../ranking/ranking.service';
import { haversineKm } from '../../utils/geo';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const workersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  skillId: z.string().optional(),
  minExperience: z.coerce.number().int().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPrice: z.coerce.number().positive().optional(),
  verifiedOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  availability: z.nativeEnum(WorkerAvailability).optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  radiusKm: z.coerce.number().positive().default(25),
  sortBy: z.enum(['relevance', 'rating', 'price', 'distance']).default('relevance')
});

const jobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().optional(),
  categoryId: z.string().optional(),
  city: z.string().trim().optional(),
  area: z.string().trim().optional(),
  minBudget: z.coerce.number().min(0).optional(),
  maxBudget: z.coerce.number().positive().optional(),
  skillId: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  radiusKm: z.coerce.number().positive().default(50),
  sortBy: z.enum(['newest', 'relevance', 'budget_high', 'budget_low']).default('newest')
});

const createJobSchema = z.object({
  title: z.string().trim().min(4).max(150),
  description: z.string().trim().min(10).max(4000),
  categoryId: z.string().min(1),
  budgetMinPkr: z.coerce.number().positive().optional(),
  budgetPkr: z.coerce.number().positive(),
  estimatedDurationDays: z.coerce.number().int().positive().optional(),
  workersNeeded: z.coerce.number().int().min(1).max(100).default(1),
  experienceMinYears: z.coerce.number().int().min(0).default(0),
  city: z.string().trim().min(2).max(80),
  area: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  skillIds: z.array(z.string().min(1)).default([]),
  imageUrls: z.array(z.string().url()).default([]),
  documentUrls: z.array(z.string().url()).default([]),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  isDraft: z.boolean().default(false)
});

const updateWorkerProfileSchema = z.object({
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(2000).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  hourlyRatePkr: z.coerce.number().positive().optional(),
  availability: z.nativeEnum(WorkerAvailability).optional(),
  serviceRadiusKm: z.coerce.number().int().min(1).max(200).optional(),
  jobAlertsEnabled: z.boolean().optional(),
  alertCategoryIds: z.array(z.string().min(1)).optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  portfolioUrls: z.array(z.string().url()).optional(),
  skillIds: z.array(z.string().min(1)).optional()
});

const submitVerificationSchema = z.object({
  documentType: z.enum(['CNIC', 'TRADE_CERTIFICATE', 'CONTRACTOR_LICENSE']),
  documentNumberMask: z.string().trim().min(4).max(30),
  documentUrls: z.array(z.string().url()).min(1)
});

export const mobileMarketplaceRouter = Router();

mobileMarketplaceRouter.get('/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });
    sendSuccess(res, categories);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/skills', async (req, res, next) => {
  try {
    const categoryId = req.query.categoryId as string | undefined;
    const skills = await prisma.skill.findMany({
      where: { isActive: true, ...(categoryId ? { categoryId } : {}) },
      orderBy: { name: 'asc' }
    });
    sendSuccess(res, skills);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/workers', validate({ query: workersQuerySchema }), async (req, res, next) => {
  try {
    const q = req.query as unknown as z.infer<typeof workersQuerySchema>;
    const where: Prisma.WorkerProfileWhereInput = {
      ...(q.verifiedOnly ? { verificationStatus: 'VERIFIED' } : {}),
      ...(q.availability ? { availability: q.availability } : {}),
      ...(q.minExperience !== undefined ? { experienceYears: { gte: q.minExperience } } : {}),
      ...(q.minRating !== undefined ? { averageRating: { gte: q.minRating } } : {}),
      ...(q.maxPrice !== undefined ? { hourlyRatePkr: { lte: q.maxPrice } } : {}),
      ...(q.skillId ? { skills: { some: { skillId: q.skillId } } } : {}),
      user: {
        deletedAt: null,
        status: 'ACTIVE',
        ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
        ...(q.search
          ? {
              OR: [
                { fullName: { contains: q.search, mode: 'insensitive' } },
                { city: { contains: q.search, mode: 'insensitive' } }
              ]
            }
          : {})
      }
    };

    const orderBy: Prisma.WorkerProfileOrderByWithRelationInput[] =
      q.sortBy === 'rating'
        ? [{ averageRating: 'desc' }]
        : q.sortBy === 'price'
          ? [{ hourlyRatePkr: 'asc' }]
          : [{ recommendationScore: 'desc' }, { averageRating: 'desc' }];

    const [total, workers] = await Promise.all([
      prisma.workerProfile.count({ where }),
      prisma.workerProfile.findMany({
        where,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy,
        select: {
          id: true,
          headline: true,
          bio: true,
          experienceYears: true,
          hourlyRatePkr: true,
          availability: true,
          verificationStatus: true,
          averageRating: true,
          totalReviews: true,
          completedJobsCount: true,
          recommendationScore: true,
          serviceRadiusKm: true,
          latitude: true,
          longitude: true,
          portfolioUrls: true,
          // Never expose private street address publicly
          user: {
            select: {
              id: true,
              fullName: true,
              avatarUrl: true,
              city: true,
              province: true
            }
          },
          skills: { include: { skill: { select: { id: true, name: true } } } }
        }
      })
    ]);

    const mapped = workers
      .map((w) => {
        const distanceKm =
          q.lat !== undefined && q.lng !== undefined && w.latitude !== null && w.longitude !== null
            ? Number(haversineKm(q.lat, q.lng, w.latitude, w.longitude).toFixed(1))
            : null;
        return {
          ...w,
          latitude: undefined,
          longitude: undefined,
          distanceKm
        };
      })
      .filter((w) => (q.lat !== undefined && q.lng !== undefined && w.distanceKm !== null ? w.distanceKm <= q.radiusKm : true));

    if (q.sortBy === 'distance') {
      mapped.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }

    sendSuccess(res, mapped, 200, {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.limit))
    });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/workers/:id', async (req, res, next) => {
  try {
    const worker = await prisma.workerProfile.findFirst({
      where: {
        OR: [{ id: req.params.id }, { userId: req.params.id }],
        user: { deletedAt: null, status: 'ACTIVE' }
      },
      select: {
        id: true,
        headline: true,
        bio: true,
        experienceYears: true,
        hourlyRatePkr: true,
        availability: true,
        verificationStatus: true,
        averageRating: true,
        totalReviews: true,
        completedJobsCount: true,
        serviceRadiusKm: true,
        portfolioUrls: true,
        user: { select: { id: true, fullName: true, avatarUrl: true, city: true, province: true } },
        skills: { include: { skill: { include: { category: true } } } },
        reviews: {
          where: { moderationStatus: 'APPROVED' },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            rating: true,
            comment: true,
            createdAt: true,
            customer: { select: { user: { select: { fullName: true } } } }
          }
        }
      }
    });
    if (!worker) throw new NotFoundError('Worker not found');
    sendSuccess(res, worker);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/workers/me/profile', requireMobileAuth, async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    if (!workerId) throw new ForbiddenError('Worker profile is required');

    const wp = await prisma.workerProfile.findUnique({
      where: { id: workerId },
      include: { skills: { select: { skillId: true } } }
    });
    if (!wp) throw new NotFoundError('Worker profile not found');
    sendSuccess(res, wp);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.patch(
  '/workers/me/profile',
  requireMobileAuth,
  validate({ body: updateWorkerProfileSchema }),
  async (req, res, next) => {
    try {
      const workerId = req.mobileUser!.workerProfileId;
      if (!workerId) throw new ForbiddenError('Worker profile is required');

      const { skillIds, ...profileFields } = req.body as z.infer<typeof updateWorkerProfileSchema>;

      const updated = await prisma.$transaction(async (tx) => {
        const wp = await tx.workerProfile.update({
          where: { id: workerId },
          data: profileFields
        });
        if (skillIds) {
          await tx.workerSkill.deleteMany({ where: { workerId } });
          if (skillIds.length > 0) {
            await tx.workerSkill.createMany({
              data: skillIds.map((skillId) => ({ workerId, skillId })),
              skipDuplicates: true
            });
          }
        }
        return wp;
      });

      // Skills / experience may have changed — refresh the ranking score.
      try {
        await recomputeWorkerRecommendationScore(workerId);
      } catch {
        // Ranking refresh is best-effort and must not fail the profile update.
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

mobileMarketplaceRouter.post(
  '/workers/me/verification',
  requireMobileAuth,
  validate({ body: submitVerificationSchema }),
  async (req, res, next) => {
    try {
      const workerId = req.mobileUser!.workerProfileId;
      if (!workerId) throw new ForbiddenError('Worker profile is required');

      const input = req.body as z.infer<typeof submitVerificationSchema>;
      const record = await prisma.$transaction(async (tx) => {
        const ver = await tx.workerVerification.create({
          data: {
            workerId,
            status: 'PENDING',
            documentType: input.documentType,
            documentNumberMask: input.documentNumberMask,
            documentUrls: input.documentUrls
          }
        });
        await tx.workerProfile.update({
          where: { id: workerId },
          data: { verificationStatus: 'PENDING' }
        });
        return ver;
      });

      sendSuccess(res, record, 201);
    } catch (err) {
      next(err);
    }
  }
);

mobileMarketplaceRouter.post('/workers/:id/save', requireMobileAuth, async (req, res, next) => {
  try {
    const workerId = String(req.params.id);
    const customerUserId = req.mobileUser!.userId;
    const existing = await prisma.savedWorker.findUnique({
      where: { customerUserId_workerId: { customerUserId, workerId } }
    });
    if (existing) {
      await prisma.savedWorker.delete({
        where: { customerUserId_workerId: { customerUserId, workerId } }
      });
      sendSuccess(res, { saved: false });
      return;
    }
    await prisma.savedWorker.create({ data: { customerUserId, workerId } });
    sendSuccess(res, { saved: true });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/jobs', validate({ query: jobsQuerySchema }), async (req, res, next) => {
  try {
    const q = req.query as unknown as z.infer<typeof jobsQuerySchema>;
    const where: Prisma.JobWhereInput = {
      deletedAt: null,
      isDraft: false,
      status: 'OPEN',
      moderationStatus: 'APPROVED',
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
      ...(q.area ? { area: { contains: q.area, mode: 'insensitive' } } : {}),
      ...(q.minBudget !== undefined ? { budgetPkr: { gte: q.minBudget } } : {}),
      ...(q.maxBudget !== undefined ? { budgetPkr: { lte: q.maxBudget } } : {}),
      ...(q.skillId ? { skills: { some: { skillId: q.skillId } } } : {}),
      ...(q.search
        ? {
            OR: [
              { title: { contains: q.search, mode: 'insensitive' } },
              { description: { contains: q.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const orderBy: Prisma.JobOrderByWithRelationInput =
      q.sortBy === 'budget_high'
        ? { budgetPkr: 'desc' }
        : q.sortBy === 'budget_low'
          ? { budgetPkr: 'asc' }
          : { createdAt: 'desc' };

    const [total, rawJobs] = await Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy,
        include: {
          category: { select: { id: true, name: true, icon: true } },
          customer: { select: { id: true, user: { select: { id: true, fullName: true, city: true } } } },
          skills: { include: { skill: { select: { id: true, name: true } } } },
          _count: { select: { bids: true } }
        }
      })
    ]);

    const jobs = rawJobs
      .map((job) => {
        const distanceKm =
          q.lat !== undefined && q.lng !== undefined && job.latitude !== null && job.longitude !== null
            ? Math.round(haversineKm(q.lat, q.lng, job.latitude, job.longitude) * 10) / 10
            : null;
        return { ...job, distanceKm };
      })
      .filter((j) =>
        q.lat !== undefined && q.lng !== undefined && j.distanceKm !== null ? j.distanceKm <= q.radiusKm : true
      );

    sendSuccess(res, jobs, 200, {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.limit))
    });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/jobs/my', requireMobileAuth, async (req, res, next) => {
  try {
    const customerId = req.mobileUser!.customerProfileId;
    if (!customerId) throw new ForbiddenError('Customer profile required');
    const jobs = await prisma.job.findMany({
      where: { customerId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { id: true, name: true } },
        _count: { select: { bids: true } }
      }
    });
    sendSuccess(res, jobs);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.post('/jobs', requireMobileAuth, validate({ body: createJobSchema }), async (req, res, next) => {
  try {
    const customerId = req.mobileUser!.customerProfileId;
    if (!customerId) throw new ForbiddenError('Customer profile required to post a job');

    const { skillIds, startsAt, endsAt, ...fields } = req.body as z.infer<typeof createJobSchema>;

    const job = await prisma.$transaction(async (tx) => {
      const created = await tx.job.create({
        data: {
          ...fields,
          customerId,
          startsAt: startsAt ? new Date(startsAt) : null,
          endsAt: endsAt ? new Date(endsAt) : null,
          skills: skillIds.length > 0 ? { create: skillIds.map((skillId) => ({ skillId })) } : undefined
        },
        include: { category: true, skills: { include: { skill: true } } }
      });

      if (!fields.isDraft) {
        await tx.customerProfile.update({
          where: { id: customerId },
          data: { totalJobsPosted: { increment: 1 } }
        });
      }
      return created;
    });

    if (!job.isDraft) {
      await notifyWorkersOfNewJob({
        id: job.id,
        title: job.title,
        city: job.city,
        categoryId: job.categoryId,
        latitude: job.latitude,
        longitude: job.longitude
      });
    }

    sendSuccess(res, job, 201);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.post('/jobs/:id/save', requireMobileAuth, async (req, res, next) => {
  try {
    const jobId = String(req.params.id);
    const workerUserId = req.mobileUser!.userId;
    const existing = await prisma.savedJob.findUnique({
      where: { workerUserId_jobId: { workerUserId, jobId } }
    });
    if (existing) {
      await prisma.savedJob.delete({ where: { workerUserId_jobId: { workerUserId, jobId } } });
      sendSuccess(res, { saved: false });
      return;
    }
    await prisma.savedJob.create({ data: { workerUserId, jobId } });
    sendSuccess(res, { saved: true });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/recommendations/workers', async (req, res, next) => {
  try {
    const city = req.query.city as string | undefined;
    const workers = await prisma.workerProfile.findMany({
      where: {
        user: {
          deletedAt: null,
          status: 'ACTIVE',
          ...(city ? { city: { contains: city, mode: 'insensitive' } } : {})
        }
      },
      orderBy: [{ recommendationScore: 'desc' }, { averageRating: 'desc' }],
      take: 10,
      select: {
        id: true,
        headline: true,
        experienceYears: true,
        averageRating: true,
        totalReviews: true,
        completedJobsCount: true,
        verificationStatus: true,
        availability: true,
        user: { select: { id: true, fullName: true, avatarUrl: true, city: true } },
        skills: { include: { skill: { select: { id: true, name: true } } } }
      }
    });
    sendSuccess(res, { source: 'rule_based_ranking', workers });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/jobs/:id', async (req, res, next) => {
  try {
    const job = await prisma.job.findFirst({
      where: { id: String(req.params.id), deletedAt: null },
      include: {
        category: { select: { id: true, name: true, slug: true, icon: true } },
        customer: {
          select: {
            id: true,
            totalJobsPosted: true,
            user: { select: { id: true, fullName: true, city: true, avatarUrl: true } }
          }
        },
        skills: { include: { skill: { select: { id: true, name: true } } } },
        project: { select: { id: true, orderRef: true, orderStatus: true } },
        _count: { select: { bids: true } }
      }
    });
    if (!job) throw new NotFoundError('Job not found');
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

const updateJobSchema = createJobSchema.partial();

mobileMarketplaceRouter.patch('/jobs/:id', requireMobileAuth, validate({ body: updateJobSchema }), async (req, res, next) => {
  try {
    const customerId = req.mobileUser!.customerProfileId;
    if (!customerId) throw new ForbiddenError('Customer profile required');

    const jobId = String(req.params.id);
    const existing = await prisma.job.findFirst({
      where: { id: jobId, deletedAt: null },
      include: { project: { select: { id: true } } }
    });
    if (!existing) throw new NotFoundError('Job not found');
    if (existing.customerId !== customerId) throw new ForbiddenError('Not authorized to edit this job');
    if (existing.project) throw new ConflictError('Cannot modify a job that already has an active order');

    const { skillIds, startsAt, endsAt, ...fields } = req.body as z.infer<typeof updateJobSchema>;
    const updated = await prisma.$transaction(async (tx) => {
      if (skillIds) {
        await tx.jobSkill.deleteMany({ where: { jobId } });
      }
      const nextJob = await tx.job.update({
        where: { id: jobId },
        data: {
          ...fields,
          ...(startsAt !== undefined ? { startsAt: startsAt ? new Date(startsAt) : null } : {}),
          ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}),
          ...(skillIds ? { skills: { create: skillIds.map((skillId) => ({ skillId })) } } : {})
        },
        include: { category: true, skills: { include: { skill: true } } }
      });
      if (existing.isDraft && fields.isDraft === false) {
        await tx.customerProfile.update({
          where: { id: customerId },
          data: { totalJobsPosted: { increment: 1 } }
        });
      }
      return nextJob;
    });

    if (existing.isDraft && fields.isDraft === false) {
      await notifyWorkersOfNewJob({
        id: updated.id,
        title: updated.title,
        city: updated.city,
        categoryId: updated.categoryId,
        latitude: updated.latitude,
        longitude: updated.longitude
      });
    }

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.delete('/jobs/:id', requireMobileAuth, async (req, res, next) => {
  try {
    const customerId = req.mobileUser!.customerProfileId;
    if (!customerId) throw new ForbiddenError('Customer profile required');

    const jobId = String(req.params.id);
    const existing = await prisma.job.findFirst({
      where: { id: jobId, deletedAt: null },
      include: { project: { select: { id: true } } }
    });
    if (!existing) throw new NotFoundError('Job not found');
    if (existing.customerId !== customerId) throw new ForbiddenError('Not authorized to remove this job');
    if (existing.project) throw new ConflictError('Cannot cancel/delete a job with an active order');

    await prisma.job.update({
      where: { id: jobId },
      data: { deletedAt: new Date(), status: 'CANCELLED' }
    });

    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

mobileMarketplaceRouter.get('/recommendations/jobs', requireMobileAuth, async (req, res, next) => {
  try {
    const workerId = req.mobileUser!.workerProfileId;
    const worker = workerId
      ? await prisma.workerProfile.findUnique({
          where: { id: workerId },
          include: {
            user: { select: { city: true } },
            skills: { select: { skillId: true, skill: { select: { name: true } } } }
          }
        })
      : null;

    const workerSkillIds = new Set(worker?.skills.map((s) => s.skillId) ?? []);
    const workerCity = worker?.user.city?.toLowerCase();

    const openJobs = await prisma.job.findMany({
      where: { deletedAt: null, isDraft: false, status: 'OPEN', moderationStatus: 'APPROVED' },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        category: { select: { id: true, name: true } },
        skills: { include: { skill: { select: { id: true, name: true } } } },
        customer: { select: { id: true, user: { select: { fullName: true, city: true } } } },
        _count: { select: { bids: true } }
      }
    });

    const ranked = openJobs
      .map((job) => {
        const matchedSkills = job.skills.filter((s) => workerSkillIds.has(s.skillId));
        const sameCity = Boolean(workerCity && job.city.toLowerCase().includes(workerCity));
        const matchReasons: string[] = [];
        if (matchedSkills.length > 0) {
          matchReasons.push(`Matches ${matchedSkills.length} skill(s): ${matchedSkills.map((s) => s.skill.name).join(', ')}`);
        }
        if (sameCity) {
          matchReasons.push(`In your city (${job.city})`);
        }
        const score = matchedSkills.length * 2 + (sameCity ? 1 : 0);
        return { job, matchReasons, _score: score };
      })
      .sort((a, b) => b._score - a._score)
      .slice(0, 10)
      .map(({ job, matchReasons }) => ({ ...job, matchReasons }));

    sendSuccess(res, { source: 'skill_and_location_matching', jobs: ranked });
  } catch (err) {
    next(err);
  }
});
