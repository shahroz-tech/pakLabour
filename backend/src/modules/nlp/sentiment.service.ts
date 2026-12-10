import Sentiment from 'sentiment';

/**
 * Local, API-free sentiment analysis for customer reviews.
 *
 * Uses the open-source `sentiment` npm package (English lexicon) and runs fully
 * in-process — no external NLP API, no API key. This replaces the previous
 * FastAPI `/analyze-sentiment` HTTP dependency for worker ranking.
 *
 * IMPORTANT: the underlying lexicon is English-only. Urdu / Roman-Urdu and other
 * languages are detected and flagged (`languageSupported = false`) and excluded
 * from sentiment scoring rather than being scored incorrectly.
 */

export const SENTIMENT_MODEL_VERSION = 'sentiment-npm-v1.0.0';

export type SentimentClassification = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';

/** Reason recorded in `languageNote` when a review is not scored. */
export type SentimentSkipReason =
  | 'empty'
  | 'too_short'
  | 'no_letters'
  | 'non_latin_script'
  | 'roman_urdu';

export interface SentimentInput {
  text?: string | null;
  /** Optional 1–5 star rating used only as a neutral tie-breaker signal. */
  rating?: number | null;
}

export interface SentimentResult {
  /** Null when the review was excluded from scoring (unsupported language). */
  label: SentimentClassification | null;
  /** 0–1 certainty of the classification. */
  confidence: number;
  /** Raw lexicon score. */
  score: number;
  /** Score normalised by token count. */
  comparativeScore: number;
  positiveWords: number;
  negativeWords: number;
  languageSupported: boolean;
  languageNote: SentimentSkipReason | null;
  modelVersion: string;
  processingTimeMs: number;
}

const MIN_PHRASE_LENGTH = 3;
const MIN_ALPHA_TOKENS = 2;

// Arabic / Urdu script ranges.
const NON_LATIN_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

// Common Roman-Urdu tokens. Presence of several is a strong signal that the
// review is not English and therefore not safe to score with an English lexicon.
const ROMAN_URDU_MARKERS = new Set([
  'acha', 'achha', 'achhi', 'achi', 'bohat', 'bohot', 'bahut', 'bahot', 'buhat',
  'kaam', 'kam', 'nahi', 'nai', 'nahin', 'hai', 'hain', 'kya', 'kia', 'kyaa',
  'theek', 'thik', 'bhai', 'zaroor', 'zuror', 'bakwas', 'bakwaas', 'ganda',
  'gandi', 'shukriya', 'mehnt', 'mehnat', 'jaldi', 'wakt', 'waqt', 'paisa',
  'paise', 'kar', 'karo', 'kiya', 'ho', 'hua', 'hui', 'raha', 'rahi'
]);
const ROMAN_URDU_MIN_MARKERS = 2;
const ROMAN_URDU_MARKER_RATIO = 0.3;

export interface LanguageAssessment {
  supported: boolean;
  reason: SentimentSkipReason | null;
  alphaTokens: string[];
}

/**
 * Decide whether a review can be reliably scored by the English lexicon.
 * Returns a skip reason for empty / non-text / non-English content.
 */
export function assessLanguageSupport(raw: string): LanguageAssessment {
  const text = (raw ?? '').trim();

  if (text.length === 0) {
    return { supported: false, reason: 'empty', alphaTokens: [] };
  }

  if (NON_LATIN_SCRIPT.test(text)) {
    return { supported: false, reason: 'non_latin_script', alphaTokens: [] };
  }

  const tokens = text.toLowerCase().match(/[a-z]+/g) ?? [];

  if (tokens.length === 0) {
    // Only numbers / symbols / non-latin punctuation.
    return { supported: false, reason: 'no_letters', alphaTokens: [] };
  }

  if (tokens.length < MIN_ALPHA_TOKENS && text.length < MIN_PHRASE_LENGTH) {
    return { supported: false, reason: 'too_short', alphaTokens: tokens };
  }

  const markerHits = tokens.filter((t) => ROMAN_URDU_MARKERS.has(t)).length;
  if (
    markerHits >= ROMAN_URDU_MIN_MARKERS &&
    markerHits / tokens.length >= ROMAN_URDU_MARKER_RATIO
  ) {
    return { supported: false, reason: 'roman_urdu', alphaTokens: tokens };
  }

  return { supported: true, reason: null, alphaTokens: tokens };
}

const analyzer = new Sentiment();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Analyse a single customer review. Never throws: unexpected input is treated as
 * an unscored neutral result so review submission can never fail on NLP.
 */
export function analyzeReviewSentiment(input: SentimentInput): SentimentResult {
  const started = process.hrtime.bigint();
  const text = (input?.text ?? '').trim();
  const assessment = assessLanguageSupport(text);

  const elapsedMs = () => Number((process.hrtime.bigint() - started) / 1_000_000n);

  const unscored = (label: SentimentClassification | null, supported: boolean, reason: SentimentSkipReason | null): SentimentResult => ({
    label,
    confidence: 0,
    score: 0,
    comparativeScore: 0,
    positiveWords: 0,
    negativeWords: 0,
    languageSupported: supported,
    languageNote: reason,
    modelVersion: SENTIMENT_MODEL_VERSION,
    processingTimeMs: Math.max(1, elapsedMs())
  });

  // Unsupported language (Urdu script / Roman Urdu) → flagged and excluded.
  if (assessment.reason === 'non_latin_script' || assessment.reason === 'roman_urdu') {
    return unscored(null, false, assessment.reason);
  }

  // Empty / numbers-only / too-short → unscored neutral (not a language issue).
  if (!assessment.supported) {
    return unscored('NEUTRAL', true, assessment.reason);
  }

  let result: ReturnType<Sentiment['analyze']>;
  try {
    result = analyzer.analyze(text);
  } catch {
    return unscored('NEUTRAL', true, null);
  }

  // Repeated words: the lexicon matches each occurrence, so clamp the raw hit
  // counts to the number of distinct matched words to avoid spam amplification.
  const positiveWords = new Set(result.positive).size;
  const negativeWords = new Set(result.negative).size;
  const tokens = Math.max(result.tokens.length, 1);
  const comparativeScore = Number(clamp(result.comparative, -1, 1).toFixed(4));

  let label: SentimentClassification;
  if (result.score > 0) label = 'POSITIVE';
  else if (result.score < 0) label = 'NEGATIVE';
  else label = 'NEUTRAL';

  // Rating only breaks ties when the lexicon found no signal.
  const rating = input?.rating;
  if (result.score === 0 && typeof rating === 'number') {
    if (rating >= 4) label = 'POSITIVE';
    else if (rating <= 2) label = 'NEGATIVE';
  }

  const hits = positiveWords + negativeWords;
  const density = hits / tokens;
  const magnitude = Math.min(1, Math.abs(comparativeScore) * 3);
  let confidence: number;
  if (hits === 0) {
    confidence = label === 'NEUTRAL' ? 0.3 : 0.45;
  } else {
    confidence = 0.4 + 0.35 * magnitude + 0.25 * Math.min(1, density * 4);
  }
  confidence = Number(clamp(confidence, 0, 0.98).toFixed(4));

  return {
    label,
    confidence,
    score: result.score,
    comparativeScore,
    positiveWords,
    negativeWords,
    languageSupported: true,
    languageNote: null,
    modelVersion: SENTIMENT_MODEL_VERSION,
    processingTimeMs: Math.max(1, elapsedMs())
  };
}
