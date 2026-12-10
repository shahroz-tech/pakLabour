import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { signMobileAccessToken } from '../src/utils/jwt';
import { analyzeReviewSentiment, assessLanguageSupport } from '../src/modules/nlp/sentiment.service';
import {
  NEUTRAL_SCORE,
  RANKING_WEIGHTS,
  computeCompletionScore,
  computeExperienceScore,
  computeRatingScore,
  computeSentimentScore,
  computeSkillsScore,
  computeWorkerRanking
} from '../src/modules/ranking/ranking.service';

const mockPrisma = vi.hoisted(() => ({
  mobileSession: { findUnique: vi.fn() },
  user: { findUnique: vi.fn(), findFirst: vi.fn() },
  project: { findUnique: vi.fn(), count: vi.fn() },
  review: { findFirst: vi.fn(), create: vi.fn(), aggregate: vi.fn() },
  workerProfile: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  sentimentAnalysis: { create: vi.fn(), findMany: vi.fn() },
  notification: { create: vi.fn() },
  $transaction: vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') return arg(mockPrisma);
    return Promise.all(arg as Promise<unknown>[]);
  })
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

import { createApp } from '../src/app';

function mockMobileAuth(role: 'CUSTOMER' | 'WORKER') {
  const token = signMobileAccessToken({ sub: 'mob-u1', sessionId: 'mob-s1', activeRole: role });
  mockPrisma.mobileSession.findUnique.mockResolvedValue({
    id: 'mob-s1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'mob-u1',
      email: 'user@paklabour.pk',
      fullName: 'Bilal Ahmad',
      accountType: role,
      activeRole: role,
      status: 'ACTIVE',
      deletedAt: null,
      customerProfile: { id: 'cust-1' },
      workerProfile: { id: 'work-1' }
    }
  });
  return token;
}

describe('Local sentiment analysis (sentiment npm package)', () => {
  it('1. classifies a clearly positive review as POSITIVE', () => {
    const r = analyzeReviewSentiment({
      text: 'Excellent work, very professional and clean. Highly recommended!',
      rating: 5
    });
    expect(r.label).toBe('POSITIVE');
    expect(r.languageSupported).toBe(true);
    expect(r.comparativeScore).toBeGreaterThan(0);
    expect(r.positiveWords).toBeGreaterThan(0);
    expect(r.negativeWords).toBe(0);
    expect(r.confidence).toBeGreaterThan(0.5);
    expect(r.modelVersion).toBe('sentiment-npm-v1.0.0');
  });

  it('2. classifies a clearly negative review as NEGATIVE', () => {
    const r = analyzeReviewSentiment({
      text: 'Terrible and careless work, very late and poor quality',
      rating: 1
    });
    expect(r.label).toBe('NEGATIVE');
    expect(r.comparativeScore).toBeLessThan(0);
    expect(r.negativeWords).toBeGreaterThan(0);
  });

  it('3. classifies a review with no lexicon signal as NEUTRAL', () => {
    const r = analyzeReviewSentiment({
      text: 'The bricks were delivered and a timeline was discussed with me',
      rating: 3
    });
    expect(r.label).toBe('NEUTRAL');
    expect(r.score).toBe(0);
    expect(r.comparativeScore).toBe(0);
  });

  it('4. handles an empty review without throwing', () => {
    const r = analyzeReviewSentiment({ text: '', rating: null });
    expect(r.label).toBe('NEUTRAL');
    expect(r.confidence).toBe(0);
    expect(r.comparativeScore).toBe(0);
    expect(r.languageNote).toBe('empty');
    expect(r.languageSupported).toBe(true);
  });

  it('5. handles a very short review', () => {
    const r = analyzeReviewSentiment({ text: 'ok', rating: null });
    expect(r.label).toBe('NEUTRAL');
    expect(r.confidence).toBe(0);
    expect(r.languageNote).toBe('too_short');
  });

  it('6a. flags a review containing only numbers/symbols', () => {
    const r = analyzeReviewSentiment({ text: '...!!! 12345 ???', rating: null });
    expect(r.label).toBe('NEUTRAL');
    expect(r.languageNote).toBe('no_letters');
    expect(r.comparativeScore).toBe(0);
  });

  it('6b. excludes Urdu-script reviews from scoring (flagged)', () => {
    const r = analyzeReviewSentiment({ text: '\u0628\u06be\u062a \u0627\u0686\u06be\u0627 \u06a9\u0627\u0645', rating: 5 });
    expect(r.languageSupported).toBe(false);
    expect(r.label).toBeNull();
    expect(r.languageNote).toBe('non_latin_script');
    expect(r.comparativeScore).toBe(0);
  });

  it('6c. excludes Roman-Urdu reviews from scoring (flagged)', () => {
    const r = analyzeReviewSentiment({ text: 'bohat acha kaam kiya bhai zaroor dobara', rating: 5 });
    expect(r.languageSupported).toBe(false);
    expect(r.label).toBeNull();
    expect(r.languageNote).toBe('roman_urdu');
  });

  it('detects language support heuristics directly', () => {
    expect(assessLanguageSupport('Great professional work').supported).toBe(true);
    expect(assessLanguageSupport('').reason).toBe('empty');
    expect(assessLanguageSupport('\u0645\u0627\u0644\u06a9').reason).toBe('non_latin_script');
  });

  it('de-duplicates repeated words so spam cannot inflate word counts', () => {
    const r = analyzeReviewSentiment({
      text: 'good good good good good excellent excellent',
      rating: 5
    });
    expect(r.positiveWords).toBe(2); // "good" + "excellent" counted once each
    expect(r.negativeWords).toBe(0);
    expect(r.label).toBe('POSITIVE');
  });
});

describe('Weighted worker ranking', () => {
  it('uses the documented factor weights that sum to 1', () => {
    const sum =
      RANKING_WEIGHTS.rating +
      RANKING_WEIGHTS.completion +
      RANKING_WEIGHTS.skills +
      RANKING_WEIGHTS.sentiment +
      RANKING_WEIGHTS.experience;
    expect(sum).toBeCloseTo(1, 5);
  });

  it('rating factor: neutral with no reviews, full at 5.0 with enough reviews', () => {
    expect(computeRatingScore(0, 0)).toBe(NEUTRAL_SCORE);
    expect(computeRatingScore(5, 10)).toBe(100);
    const oneReview = computeRatingScore(5, 1);
    expect(oneReview).toBeGreaterThan(NEUTRAL_SCORE);
    expect(oneReview).toBeLessThan(100);
  });

  it('completion factor: neutral when no projects, ratio otherwise', () => {
    expect(computeCompletionScore(0, 0)).toBe(NEUTRAL_SCORE);
    expect(computeCompletionScore(10, 10)).toBe(100);
    expect(computeCompletionScore(5, 10)).toBe(50);
  });

  it('skills factor: breadth by default, match ratio when a query provides requirements', () => {
    expect(computeSkillsScore({ skillCount: 0 })).toBe(0);
    expect(computeSkillsScore({ skillCount: 5 })).toBe(100);
    expect(computeSkillsScore({ skillCount: 5, matchedSkillCount: 1, requiredSkillCount: 2 })).toBe(50);
  });

  it('experience factor: saturates at the documented cap', () => {
    expect(computeExperienceScore(0)).toBe(0);
    expect(computeExperienceScore(5)).toBe(50);
    expect(computeExperienceScore(15)).toBe(100);
  });

  it('sentiment factor: neutral baseline, blends in by review count', () => {
    expect(computeSentimentScore([])).toBe(NEUTRAL_SCORE);
    const one = computeSentimentScore([1]);
    const many = computeSentimentScore([1, 1, 1, 1]);
    expect(one).toBeGreaterThan(NEUTRAL_SCORE);
    expect(one).toBeLessThan(many);
    expect(many).toBe(100);
    expect(computeSentimentScore([-1, -1, -1])).toBeLessThan(NEUTRAL_SCORE);
  });

  it('7. worker with no reviews is not penalised (neutral review factors)', () => {
    const { factors, score } = computeWorkerRanking({
      averageRating: 0,
      totalReviews: 0,
      completedJobsCount: 0,
      totalAssignedProjects: 0,
      skillCount: 3,
      experienceYears: 2,
      reviewComparatives: []
    });
    expect(factors.ratingScore).toBe(NEUTRAL_SCORE);
    expect(factors.sentimentScore).toBe(NEUTRAL_SCORE);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it('8 & 9. one review moves sentiment partially; many reviews move it fully', () => {
    const base = {
      averageRating: 0,
      totalReviews: 0,
      completedJobsCount: 0,
      totalAssignedProjects: 0,
      skillCount: 0,
      experienceYears: 0
    };
    const one = computeWorkerRanking({ ...base, reviewComparatives: [0.875] }).factors.sentimentScore;
    const many = computeWorkerRanking({ ...base, reviewComparatives: [0.875, 0.875, 0.875] }).factors.sentimentScore;
    expect(many).toBeGreaterThan(one);
  });

  it('11. a new negative review lowers the ranking vs a positive one', () => {
    const base = {
      averageRating: 4,
      totalReviews: 5,
      completedJobsCount: 8,
      totalAssignedProjects: 10,
      skillCount: 4,
      experienceYears: 6
    };
    const positive = computeWorkerRanking({ ...base, reviewComparatives: [0.6, 0.5, 0.7] }).score;
    const negative = computeWorkerRanking({ ...base, reviewComparatives: [-0.6, -0.5, -0.7] }).score;
    expect(positive).toBeGreaterThan(negative);
  });

  it('12. query-relative skill/category match changes the skills factor', () => {
    const broad = computeWorkerRanking({
      averageRating: 4, totalReviews: 3, completedJobsCount: 2, totalAssignedProjects: 2,
      skillCount: 5, experienceYears: 3, reviewComparatives: []
    });
    const matched = computeWorkerRanking({
      averageRating: 4, totalReviews: 3, completedJobsCount: 2, totalAssignedProjects: 2,
      skillCount: 1, experienceYears: 3, reviewComparatives: [], matchedSkillCount: 1, requiredSkillCount: 1
    });
    expect(matched.factors.skillsScore).toBe(100);
    expect(broad.factors.skillsScore).toBe(100);
  });
});

describe('Review submission wiring (local sentiment + ranking)', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function completedOrder() {
    return { id: 'ord-1', customerId: 'cust-1', workerId: 'work-1', orderStatus: 'COMPLETED' };
  }

  it('10. rejects a duplicate review for the same order', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.project.findUnique.mockResolvedValue(completedOrder());
    mockPrisma.review.findFirst.mockResolvedValue({ id: 'rev-existing' });

    const res = await request(app)
      .post('/api/v1/orders/ord-1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: 'Excellent professional work, very clean.' });

    expect(res.status).toBe(409);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects reviews from users who are not the order customer', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.project.findUnique.mockResolvedValue({ ...completedOrder(), customerId: 'someone-else' });

    const res = await request(app)
      .post('/api/v1/orders/ord-1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: 'Excellent professional work, very clean.' });

    expect(res.status).toBe(403);
  });

  it('rejects reviews before the order is completed', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.project.findUnique.mockResolvedValue({ ...completedOrder(), orderStatus: 'IN_PROGRESS' });

    const res = await request(app)
      .post('/api/v1/orders/ord-1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: 'Excellent professional work, very clean.' });

    expect(res.status).toBe(409);
  });

  it('stores local sentiment and recomputes the worker ranking score', async () => {
    const token = mockMobileAuth('CUSTOMER');
    mockPrisma.project.findUnique.mockResolvedValue(completedOrder());
    mockPrisma.review.findFirst.mockResolvedValue(null);
    mockPrisma.review.create.mockResolvedValue({
      id: 'rev-1', projectId: 'ord-1', customerId: 'cust-1', workerId: 'work-1',
      rating: 5, comment: 'Excellent professional work, very clean.'
    });
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 5 }, _count: { _all: 1 } });
    mockPrisma.workerProfile.update.mockResolvedValue({ id: 'work-1' });
    mockPrisma.sentimentAnalysis.create.mockResolvedValue({ id: 'sa-1' });
    // Ranking recompute reads persisted data.
    mockPrisma.workerProfile.findUnique.mockResolvedValue({
      id: 'work-1', averageRating: 5, totalReviews: 1, completedJobsCount: 0,
      experienceYears: 0, _count: { skills: 0 }
    });
    mockPrisma.project.count.mockResolvedValue(0);
    mockPrisma.sentimentAnalysis.findMany.mockResolvedValue([{ comparativeScore: 0.875 }]);

    const res = await request(app)
      .post('/api/v1/orders/ord-1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: 'Excellent professional work, very clean.' });

    expect(res.status).toBe(201);

    // Local sentiment persisted with the extended fields (no external API).
    const sentimentArg = mockPrisma.sentimentAnalysis.create.mock.calls[0][0].data;
    expect(sentimentArg.label).toBe('POSITIVE');
    expect(sentimentArg.languageSupported).toBe(true);
    expect(typeof sentimentArg.comparativeScore).toBe('number');
    expect(sentimentArg.modelVersion).toBe('sentiment-npm-v1.0.0');

    // The ranking score was persisted to the worker profile.
    const rankingCall = mockPrisma.workerProfile.update.mock.calls.find(
      (call) => typeof call[0]?.data?.recommendationScore === 'number'
    );
    expect(rankingCall).toBeTruthy();
    expect(rankingCall![0].data.recommendationScore).toBeGreaterThan(0);
    expect(rankingCall![0].data.recommendationScore).toBeLessThanOrEqual(100);
  });

  it('13. worker discovery still supports filters, sorting and pagination', async () => {
    mockPrisma.workerProfile.count.mockResolvedValue(1);
    mockPrisma.workerProfile.findMany.mockResolvedValue([
      { id: 'work-1', averageRating: 4.5, totalReviews: 3, recommendationScore: 70, latitude: null, longitude: null, user: {}, skills: [] }
    ]);

    const res = await request(app).get(
      '/api/v1/workers?sortBy=rating&minRating=4&verifiedOnly=true&availability=AVAILABLE&page=2&limit=10'
    );

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 10, total: 1 });
    const args = mockPrisma.workerProfile.findMany.mock.calls[0][0];
    expect(args.orderBy).toEqual([{ averageRating: 'desc' }]);
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    expect(args.where.averageRating).toEqual({ gte: 4 });
    expect(args.where.verificationStatus).toBe('VERIFIED');
    expect(args.where.availability).toBe('AVAILABLE');
  });
});
