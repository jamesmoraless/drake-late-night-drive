/**
 * Core of POST /api/submit, with the model and the database injected so the
 * whole flow can be unit-tested without network access.
 */
import { LAUNCH_DATE, dayIndex, isDateString, pickDaily, torontoDate, PROMPTS_PER_DAY } from '../shared/daily.js';
import { MAX_ANSWER_LENGTH, answerKey, cleanAnswer } from '../shared/normalize.js';
import { blendPopularity, distanceForPopularity, popularityPercent } from '../shared/rarity.js';
import type { DayStats, EventName, PromptRecord, RunSummary, SubmitError, SubmitResponse } from '../shared/types.js';

export interface Verdict {
  valid: boolean;
  canonicalAnswer: string;
  /** 0-100 */
  baselineObviousness: number;
  /** False when the verdict is a fallback (e.g. the web check failed) and must not be cached. */
  cacheable?: boolean;
}

export interface StoredSubmission {
  valid: boolean;
  canonicalAnswer: string;
  popularity: number;
  distanceKm: number;
}

export interface AnswerCounts {
  /** Drivers who gave this canonical answer today. */
  count: number;
  /** Drivers who answered this prompt today. */
  total: number;
}

export interface Store {
  /** True if this caller is still under the per-IP limit. */
  allowRequest(ipKey: string): Promise<boolean>;
  getCachedVerdict(promptId: string, key: string): Promise<Verdict | null>;
  cacheVerdict(promptId: string, key: string, verdict: Verdict): Promise<void>;
  getSubmission(date: string, promptId: string, deviceId: string): Promise<StoredSubmission | null>;
  /** Atomically counts this answer (once per device per prompt per day) and returns the new counts. */
  recordAnswer(input: {
    date: string;
    promptId: string;
    deviceId: string;
    valid: boolean;
    canonicalAnswer: string;
  }): Promise<AnswerCounts>;
  /** Stores the scored result and returns the driver's running total. */
  recordResult(input: {
    date: string;
    promptId: string;
    deviceId: string;
    popularity: number;
    distanceKm: number;
  }): Promise<RunSummary>;
  /** Read-only counts, used for archive replays. */
  peekCounts(date: string, promptId: string, canonicalAnswer: string): Promise<AnswerCounts>;
  getRun(date: string, deviceId: string): Promise<RunSummary | null>;
  /** Today's field for the results card. Optional: a store without it just shows no stats. */
  getDayStats?(date: string, deviceId: string): Promise<DayStats | null>;
  /** Counts a funnel step once per device per day. */
  recordEvent?(date: string, deviceId: string, event: EventName): Promise<void>;
  /** Valid answers and their counts for each of a day's prompts. */
  getDayAnswers?(date: string, promptIds: string[]): Promise<{ promptId: string; total: number; answers: { answer: string; count: number }[] }[]>;
}

export type Judge = (prompt: PromptRecord, answer: string) => Promise<Verdict>;

export interface HandlerDeps {
  prompts: readonly PromptRecord[];
  store: Store;
  judge: Judge;
  now?: () => Date;
}

export interface HandlerResult {
  status: number;
  body: SubmitResponse | SubmitError;
}

/** Bump to ignore every verdict cached by an older judge. v2: unsure answers are checked with web search. v3: easier-going judge. */
export const VERDICT_CACHE_VERSION = 'v3';

/** Adds the day's stats to a finished run. Stats are a nice-to-have: any failure just leaves them out. */
async function withStats<T extends RunSummary | null>(store: Store, date: string, deviceId: string, run: T): Promise<T> {
  if (!run || run.answered < PROMPTS_PER_DAY || !store.getDayStats) return run;
  try {
    return { ...run, stats: await store.getDayStats(date, deviceId) };
  } catch (error) {
    console.error('day stats unavailable', error);
    return { ...run, stats: null };
  }
}

const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;

function fail(status: number, code: SubmitError['code'], error: string): HandlerResult {
  return { status, body: { code, error } };
}

export async function handleSubmit(rawBody: unknown, ipKey: string, deps: HandlerDeps): Promise<HandlerResult> {
  const { prompts, store, judge } = deps;
  const now = deps.now ? deps.now() : new Date();

  if (!(await store.allowRequest(ipKey))) {
    return fail(429, 'rate_limited', 'Easy on the gas. Too many requests, try again in a minute.');
  }

  if (typeof rawBody !== 'object' || rawBody === null) return fail(400, 'bad_request', 'Expected a JSON body.');
  const body = rawBody as Record<string, unknown>;
  const { date, promptId, deviceId } = body;
  const archive = body.archive === true;
  if (!isDateString(date)) return fail(400, 'bad_request', 'Invalid date.');
  if (typeof promptId !== 'string') return fail(400, 'bad_request', 'Invalid promptId.');
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) return fail(400, 'bad_request', 'Invalid deviceId.');
  if (typeof body.answer !== 'string' || body.answer.length > MAX_ANSWER_LENGTH * 4) {
    return fail(400, 'bad_request', 'Invalid answer.');
  }
  const answer = cleanAnswer(body.answer);
  if (!answer) return fail(400, 'bad_request', 'Type an answer first.');

  const today = torontoDate(now);
  if (archive) {
    if (dayIndex(date) < 0 || date >= today) return fail(400, 'not_today', 'That day is not in the archive.');
  } else if (date !== today) {
    return fail(409, 'not_today', 'A new day has started. Refresh for today’s prompts.');
  }
  if (date < LAUNCH_DATE) return fail(400, 'not_today', 'That day is before launch.');

  const prompt = pickDaily(date, prompts).find((p) => p.id === promptId);
  if (!prompt) return fail(400, 'bad_request', 'That prompt is not part of this day.');

  // One counted answer per device per prompt per day: replays get the stored result back.
  if (!archive) {
    const previous = await store.getSubmission(date, promptId, deviceId);
    if (previous) {
      return {
        status: 200,
        body: {
          valid: previous.valid,
          canonicalAnswer: previous.canonicalAnswer,
          popularity: previous.popularity,
          popularityPct: popularityPercent(previous.popularity),
          distanceKm: previous.distanceKm,
          totalAnswers: 0,
          run: await withStats(store, date, deviceId, await store.getRun(date, deviceId)),
        },
      };
    }
  }

  // Validity is cached per (prompt, normalized answer) so repeats skip the model call.
  const versioned = (k: string) => `${VERDICT_CACHE_VERSION}:${k}`;
  const key = answerKey(answer);
  let verdict = key ? await store.getCachedVerdict(promptId, versioned(key)) : null;
  if (!verdict) {
    const judged = await judge(prompt, answer);
    verdict = {
      valid: judged.valid,
      canonicalAnswer: cleanAnswer(judged.canonicalAnswer) || answer,
      baselineObviousness: Math.min(100, Math.max(0, Math.round(judged.baselineObviousness))),
    };
    if (key && judged.cacheable !== false) {
      await store.cacheVerdict(promptId, versioned(key), verdict);
      // Also cache under the canonical spelling so "Views" hits after "veiws" taught us the name.
      const canonicalKey = answerKey(verdict.canonicalAnswer);
      if (verdict.valid && canonicalKey && canonicalKey !== key) {
        await store.cacheVerdict(promptId, versioned(canonicalKey), verdict);
      }
    }
  }

  if (archive) {
    const counts = verdict.valid
      ? await store.peekCounts(date, promptId, verdict.canonicalAnswer)
      : { count: 0, total: 0 };
    // Archive answers are never stored, so add this one on top of the day's real counts.
    const popularity = verdict.valid
      ? blendPopularity({ count: counts.count + 1, total: counts.total + 1, baselineObviousness: verdict.baselineObviousness })
      : 0;
    return {
      status: 200,
      body: {
        valid: verdict.valid,
        canonicalAnswer: verdict.canonicalAnswer,
        popularity,
        popularityPct: verdict.valid ? popularityPercent(popularity) : 0,
        distanceKm: verdict.valid ? distanceForPopularity(popularity) : 0,
        totalAnswers: counts.total,
        run: null,
      },
    };
  }

  const counts = await store.recordAnswer({
    date,
    promptId,
    deviceId,
    valid: verdict.valid,
    canonicalAnswer: verdict.canonicalAnswer,
  });
  const popularity = verdict.valid
    ? blendPopularity({ ...counts, baselineObviousness: verdict.baselineObviousness })
    : 0;
  const distanceKm = verdict.valid ? distanceForPopularity(popularity) : 0;
  const run = await withStats(store, date, deviceId, await store.recordResult({ date, promptId, deviceId, popularity, distanceKm }));

  return {
    status: 200,
    body: {
      valid: verdict.valid,
      canonicalAnswer: verdict.canonicalAnswer,
      popularity,
      popularityPct: verdict.valid ? popularityPercent(popularity) : 0,
      distanceKm,
      totalAnswers: counts.total,
      run,
    },
  };
}
