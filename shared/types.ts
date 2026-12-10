export type Category = 'music' | 'features' | 'beef' | 'timeline' | 'memes' | 'toronto';

/** Full prompt record as stored in data/prompts.json. Server-side only. */
export interface PromptRecord {
  id: string;
  category: Category;
  prompt: string;
  validity_notes: string;
  example_valid_answers: string[];
  needs_review?: boolean;
}

/** What the browser is allowed to see: no answers, no judge notes. */
export interface PublicPrompt {
  id: string;
  category: Category;
  prompt: string;
}

export interface SubmitRequest {
  date: string;
  promptId: string;
  answer: string;
  deviceId: string;
  /** Archive replays are validated but never counted or scored. */
  archive?: boolean;
}

export interface RunSummary {
  totalKm: number;
  answered: number;
  /** 0-100: share of today's finished drivers you went further than. Null until you finish or if you're first. */
  percentile: number | null;
  finishedPlayers: number;
  /** Today's field, sent once the run is finished. Null if unavailable. */
  stats?: DayStats | null;
}

/** The field a finished drive is compared with. Distances are capped at the 8 km route. */
export interface DayStats {
  /** 'all': every finished drive since launch. 'day' (or missing, in older saved results): that day only. */
  scope?: 'all' | 'day';
  /** Drives in the field that went less far than this one. Only sent with the all-time scope. */
  beaten?: number;
  finished: number;
  /** 1 = furthest today. Ties share a rank. */
  rank: number;
  averageKm: number;
  /** Standard deviation of the finished drivers' distances. */
  sdKm: number;
  bestKm: number;
  reachedTower: number;
  /** Drivers per 0.5 km bucket, from 0 to 8 km (16 buckets). */
  histogram: number[];
}

export const STATS_BUCKETS = 16;
export const STATS_BUCKET_KM = 0.5;

export interface SubmitResponse {
  valid: boolean;
  canonicalAnswer: string;
  /** 0-1: blended share of drivers who gave this answer. */
  popularity: number;
  /** Whole-number percent shown in the rarity reveal. */
  popularityPct: number;
  distanceKm: number;
  /** How many drivers have answered this prompt today. */
  totalAnswers: number;
  run: RunSummary | null;
}

export interface SubmitError {
  error: string;
  code: 'bad_request' | 'rate_limited' | 'not_today' | 'unavailable' | 'method';
}
