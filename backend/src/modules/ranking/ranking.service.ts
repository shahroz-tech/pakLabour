import { prisma } from '../../config/prisma';

/**
 * Transparent, rule-based worker recommendation scoring.
 *
 * The score is a weighted blend (0–100) of the factors below. It is persisted
 * on `WorkerProfile.recommendationScore` and used as the primary ordering key by
 * the existing worker discovery endpoint, so no API response shape changes.
 *
 * Sentiment is one input signal among several — never the sole basis for ranking.
 * New workers are never penalised for having no reviews: review-derived factors
 * fall back to a neutral baseline and are blended in by review count.
 */

export const RANKING_WEIGHTS = {
  rating: 0.3,
  completion: 0.25,
  skills: 0.2,
  sentiment: 0.15,
  experience: 0.1
} as const;

/** Neutral baseline (0–100) used when a factor has insufficient data. */
export const NEUTRAL_SCORE = 50;

/** Reviews needed before review-derived factors count fully (confidence ramp). */
export const MIN_RATING_REVIEWS = 3;
export const MIN_SENTIMENT_REVIEWS = 3;

/** Experience (years) at which the experience factor saturates. */
export const EXPERIENCE_SATURATION_YEARS = 10;

/** Number of listed skills at which the skills-breadth factor saturates. */
export const SKILL_BREADTH_SATURATION = 5;

export interface WorkerRankingInput {
  averageRating: number;
  totalReviews: number;
  completedJobsCount: number;
  /** All projects ever assigned to the worker (any status). 0 = brand new. */
  totalAssignedProjects: number;
  skillCount: number;
  experienceYears: number;
  /** Comparative sentiment scores of supported, analysed reviews. */
  reviewComparatives: number[];
  /** Optional query-relative skill/category matches for context-aware ranking. */
  matchedSkillCount?: number;
  requiredSkillCount?: number;
}

export interface RankingFactors {
  ratingScore: number;
  completionScore: number;
  skillsScore: number;
  sentimentScore: number;
  experienceScore: number;
}

export interface RankingBreakdown {
  score: number;
  factors: RankingFactors;
  sentimentReviewCount: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

/** Blend a raw 0–100 value toward the neutral baseline by a confidence ramp. */
function withConfidence(raw: number, count: number, needed: number): number {
  if (count <= 0) return NEUTRAL_SCORE;
  const factor = Math.min(1, count / needed);
  return NEUTRAL_SCORE + (raw - NEUTRAL_SCORE) * factor;
}

export function computeRatingScore(averageRating: number, totalReviews: number): number {
  if (totalReviews <= 0) return NEUTRAL_SCORE;
  const raw = clamp((averageRating / 5) * 100, 0, 100);
  return withConfidence(raw, totalReviews, MIN_RATING_REVIEWS);
}

export function computeCompletionScore(completedJobsCount: number, totalAssignedProjects: number): number {
  if (totalAssignedProjects <= 0) return NEUTRAL_SCORE;
  const rate = clamp(completedJobsCount / totalAssignedProjects, 0, 1);
  return rate * 100;
}

export function computeSkillsScore(input: Pick<WorkerRankingInput, 'skillCount' | 'matchedSkillCount' | 'requiredSkillCount'>): number {
  const { matchedSkillCount, requiredSkillCount, skillCount } = input;
  if (requiredSkillCount && requiredSkillCount > 0) {
    const matched = Math.min(matchedSkillCount ?? 0, requiredSkillCount);
    return clamp((matched / requiredSkillCount) * 100, 0, 100);
  }
  const breadth = clamp(skillCount / SKILL_BREADTH_SATURATION, 0, 1);
  return breadth * 100;
}

/**
 * Normalise a set of comparative sentiment scores to a 0–100 factor.
 * Neutral baseline (50) for no/insufficient reviews; blended toward neutral so
 * a single short review cannot produce an extreme score.
 */
export function computeSentimentScore(reviewComparatives: number[]): number {
  const values = reviewComparatives.filter((v) => Number.isFinite(v));
  if (values.length === 0) return NEUTRAL_SCORE;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const raw = clamp(NEUTRAL_SCORE + mean * 100, 0, 100);
  return withConfidence(raw, values.length, MIN_SENTIMENT_REVIEWS);
}

export function computeExperienceScore(experienceYears: number): number {
  const years = clamp(experienceYears, 0, EXPERIENCE_SATURATION_YEARS);
  return (years / EXPERIENCE_SATURATION_YEARS) * 100;
}

/** Pure, deterministic recommendation score computation. */
export function computeWorkerRanking(input: WorkerRankingInput): RankingBreakdown {
  const factors: RankingFactors = {
    ratingScore: computeRatingScore(input.averageRating, input.totalReviews),
    completionScore: computeCompletionScore(input.completedJobsCount, input.totalAssignedProjects),
    skillsScore: computeSkillsScore(input),
    sentimentScore: computeSentimentScore(input.reviewComparatives),
    experienceScore: computeExperienceScore(input.experienceYears)
  };

  const score =
    factors.ratingScore * RANKING_WEIGHTS.rating +
    factors.completionScore * RANKING_WEIGHTS.completion +
    factors.skillsScore * RANKING_WEIGHTS.skills +
    factors.sentimentScore * RANKING_WEIGHTS.sentiment +
    factors.experienceScore * RANKING_WEIGHTS.experience;

  return {
    score: round2(clamp(score, 0, 100)),
    factors,
    sentimentReviewCount: input.reviewComparatives.length
  };
}

/**
 * Recompute and persist a single worker's recommendation score from persisted
 * data. Sentiment results are read from storage — analysis is never re-run here.
 * Returns the new score, or null when the worker no longer exists.
 */
export async function recomputeWorkerRecommendationScore(workerId: string): Promise<number | null> {
  const worker = await prisma.workerProfile.findUnique({
    where: { id: workerId },
    select: {
      id: true,
      averageRating: true,
      totalReviews: true,
      completedJobsCount: true,
      experienceYears: true,
      _count: { select: { skills: true } }
    }
  });
  if (!worker) return null;

  const [totalAssignedProjects, sentimentRows] = await Promise.all([
    prisma.project.count({ where: { workerId } }),
    prisma.sentimentAnalysis.findMany({
      where: {
        status: 'COMPLETED',
        languageSupported: true,
        review: { workerId }
      },
      select: { comparativeScore: true }
    })
  ]);

  const reviewComparatives = sentimentRows
    .map((row) => row.comparativeScore)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const { score } = computeWorkerRanking({
    averageRating: worker.averageRating,
    totalReviews: worker.totalReviews,
    completedJobsCount: worker.completedJobsCount,
    totalAssignedProjects,
    skillCount: worker._count.skills,
    experienceYears: worker.experienceYears,
    reviewComparatives
  });

  await prisma.workerProfile.update({
    where: { id: workerId },
    data: { recommendationScore: score, rankingUpdatedAt: new Date() }
  });

  return score;
}
