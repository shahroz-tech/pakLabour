/**
 * Minimal ambient type declaration for the `sentiment` npm package, which ships
 * no bundled TypeScript types and has no DefinitelyTyped equivalent.
 */
declare module 'sentiment' {
  export interface SentimentAnalysisResult {
    /** Raw sentiment score (positive word weight minus negative word weight). */
    score: number;
    /** Score normalised by token count (score / tokens.length). */
    comparative: number;
    /** Per-token contribution list. */
    calculation: Array<Record<string, number>>;
    /** Tokenised words of the analysed phrase. */
    tokens: string[];
    /** Tokens that matched the sentiment lexicon. */
    words: string[];
    /** Matched positive tokens. */
    positive: string[];
    /** Matched negative tokens. */
    negative: string[];
  }

  export interface SentimentOptions {
    extras?: Record<string, number>;
    language?: string;
  }

  export default class Sentiment {
    constructor(options?: SentimentOptions);
    analyze(phrase: string, options?: SentimentOptions): SentimentAnalysisResult;
  }
}
