import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { AppError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../audit-logs/audit.service';

const reviewIdParam = z.object({ reviewId: z.string().min(1) });

export const nlpRouter = Router();
nlpRouter.use(requireAuth);

nlpRouter.get('/sentiment', requirePermission('nlp.view'), async (_req, res, next) => {
  try {
    let serviceHealth: { status: 'ok' | 'unavailable'; modelVersion?: string } = {
      status: 'unavailable'
    };

    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1500);
      const resp = await fetch(`${env.NLP_SERVICE_URL}/health`, { signal: controller.signal });
      clearTimeout(t);
      if (resp.ok) {
        const body = (await resp.json()) as { model_version?: string };
        serviceHealth = { status: 'ok', modelVersion: body.model_version };
      }
    } catch {
      serviceHealth = { status: 'unavailable' };
    }

    const [totalAnalyzed, positive, negative, neutral, pending, failed, avgTime, recent] =
      await Promise.all([
        prisma.sentimentAnalysis.count({ where: { status: 'COMPLETED' } }),
        prisma.sentimentAnalysis.count({ where: { label: 'POSITIVE' } }),
        prisma.sentimentAnalysis.count({ where: { label: 'NEGATIVE' } }),
        prisma.sentimentAnalysis.count({ where: { label: 'NEUTRAL' } }),
        prisma.sentimentAnalysis.count({ where: { status: 'PENDING' } }),
        prisma.sentimentAnalysis.count({ where: { status: 'FAILED' } }),
        prisma.sentimentAnalysis.aggregate({ _avg: { processingTimeMs: true } }),
        prisma.sentimentAnalysis.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 25,
          include: {
            review: {
              select: {
                id: true,
                rating: true,
                comment: true,
                worker: { select: { user: { select: { fullName: true } } } }
              }
            }
          }
        })
      ]);

    sendSuccess(res, {
      serviceHealth,
      policyNote:
        'NLP outputs are decision-support only; automated suspension or review removal is disabled.',
      summary: {
        totalAnalyzed,
        positive,
        negative,
        neutral,
        pending,
        failed,
        avgProcessingTimeMs: Math.round(avgTime._avg.processingTimeMs ?? 0)
      },
      recent
    });
  } catch (err) {
    next(err);
  }
});

nlpRouter.post(
  '/reprocess/:reviewId',
  requirePermission('nlp.reprocess'),
  validate({ params: reviewIdParam }),
  async (req, res, next) => {
    try {
      if (!req.admin) throw new UnauthorizedError();
      const reviewId = String(req.params.reviewId);
      const review = await prisma.review.findUnique({ where: { id: reviewId } });
      if (!review) throw new NotFoundError('Review not found');

      let nlpResult: {
        label: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
        confidence: number;
        model_version: string;
        processing_time_ms: number;
      };

      try {
        const resp = await fetch(`${env.NLP_SERVICE_URL}/analyze-sentiment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            review_id: review.id,
            text: review.comment,
            rating: review.rating
          })
        });
        if (!resp.ok) {
          throw new Error(`NLP service returned ${resp.status}`);
        }
        nlpResult = (await resp.json()) as typeof nlpResult;
      } catch {
        throw new AppError(503, 'NLP_UNAVAILABLE', 'FastAPI NLP service is currently unavailable');
      }

      const saved = await prisma.sentimentAnalysis.upsert({
        where: { reviewId: review.id },
        update: {
          label: nlpResult.label,
          confidence: nlpResult.confidence,
          modelVersion: nlpResult.model_version,
          processingTimeMs: nlpResult.processing_time_ms,
          status: 'COMPLETED',
          errorMessage: null,
          analyzedAt: new Date()
        },
        create: {
          reviewId: review.id,
          label: nlpResult.label,
          confidence: nlpResult.confidence,
          modelVersion: nlpResult.model_version,
          processingTimeMs: nlpResult.processing_time_ms,
          status: 'COMPLETED',
          analyzedAt: new Date()
        }
      });

      await recordAuditLog({
        actorId: req.admin.userId,
        actorRole: req.admin.roleSlug,
        action: 'NLP_SENTIMENT_REPROCESSED',
        resourceType: 'SentimentAnalysis',
        resourceId: saved.id,
        correlationId: req.requestId,
        ipAddress: req.ip
      });

      sendSuccess(res, saved);
    } catch (err) {
      next(err);
    }
  }
);

export const recommendationsRouter = Router();
recommendationsRouter.use(requireAuth);

recommendationsRouter.get('/analytics', requirePermission('recommendations.view'), async (_req, res, next) => {
  try {
    const topWorkers = await prisma.workerProfile.findMany({
      where: { user: { deletedAt: null, status: 'ACTIVE' } },
      orderBy: [{ recommendationScore: 'desc' }, { averageRating: 'desc' }],
      take: 15,
      include: {
        user: { select: { id: true, fullName: true, city: true } },
        skills: { include: { skill: { select: { name: true } } } }
      }
    });

    sendSuccess(res, {
      methodology: 'Rule-based weighted scoring (non-ML transparent ranking)',
      factors: [
        { factor: 'Customer Rating & Sentiment', weightPct: 35 },
        { factor: 'Completed Jobs Track Record', weightPct: 25 },
        { factor: 'Skills Relevance Match', weightPct: 20 },
        { factor: 'Years of Experience', weightPct: 10 },
        { factor: 'Proximity & Current Availability', weightPct: 10 }
      ],
      topWorkers
    });
  } catch (err) {
    next(err);
  }
});
