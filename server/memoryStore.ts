/**
 * In-memory Store plus an offline judge. Used by the Vite dev server (so the
 * game is playable with no keys) and by the unit tests. Never used in production.
 */
import { answerKey } from '../shared/normalize.js';
import type { PromptRecord, RunSummary } from '../shared/types.js';
import type { AnswerCounts, Judge, Store, StoredSubmission, Verdict } from './handler.js';
import { LANDMARKS } from '../shared/route.js';
import { STATS_BUCKETS, STATS_BUCKET_KM } from '../shared/types.js';

const TOWER_KM = LANDMARKS.find((landmark) => landmark.key === 'cn-tower')!.km;

export interface MemoryStore extends Store {
  /** Test helper: pretend `count` other drivers already gave this answer. */
  seed(date: string, promptId: string, canonicalAnswer: string, count: number, othersTotal?: number): void;
  judgeCalls: number;
  /** Test helper: how many devices logged this event on this date. */
  eventCount(date: string, event: string): number;
}

export function createMemoryStore(options: { rateLimit?: number } = {}): MemoryStore {
  const rateLimit = options.rateLimit ?? 30;
  const hits = new Map<string, number>();
  const cache = new Map<string, Verdict>();
  const counts = new Map<string, number>();
  const totals = new Map<string, number>();
  const events = new Set<string>();
  const submissions = new Map<string, StoredSubmission & { scored: boolean }>();
  const runs = new Map<string, { totalKm: number; answered: number }>();

  const summary = (date: string, deviceId: string): RunSummary | null => {
    const run = runs.get(`${date}|${deviceId}`);
    if (!run) return null;
    const finished = [...runs.entries()].filter(([k, r]) => k.startsWith(`${date}|`) && r.answered >= 5);
    const others = finished.filter(([k]) => k !== `${date}|${deviceId}`);
    const beaten = others.filter(([, r]) => Math.min(r.totalKm, 8) < Math.min(run.totalKm, 8)).length;
    return {
      totalKm: run.totalKm,
      answered: run.answered,
      finishedPlayers: finished.length,
      percentile: run.answered >= 5 && others.length > 0 ? Math.round((beaten / others.length) * 100) : null,
    };
  };

  return {
    judgeCalls: 0,
    eventCount(date, event) {
      return [...events].filter((k) => k.startsWith(`${date}|`) && k.endsWith(`|${event}`)).length;
    },
    seed(date, promptId, canonicalAnswer, count, othersTotal = count) {
      counts.set(`${date}|${promptId}|${canonicalAnswer}`, count);
      totals.set(`${date}|${promptId}`, (totals.get(`${date}|${promptId}`) ?? 0) + othersTotal);
    },
    async allowRequest(ipKey) {
      const n = (hits.get(ipKey) ?? 0) + 1;
      hits.set(ipKey, n);
      return n <= rateLimit;
    },
    async getCachedVerdict(promptId, key) {
      return cache.get(`${promptId}|${key}`) ?? null;
    },
    async cacheVerdict(promptId, key, verdict) {
      if (!cache.has(`${promptId}|${key}`)) cache.set(`${promptId}|${key}`, verdict);
    },
    async getSubmission(date, promptId, deviceId) {
      return submissions.get(`${date}|${promptId}|${deviceId}`) ?? null;
    },
    async recordAnswer({ date, promptId, deviceId, valid, canonicalAnswer }): Promise<AnswerCounts> {
      const subKey = `${date}|${promptId}|${deviceId}`;
      const countKey = `${date}|${promptId}|${canonicalAnswer}`;
      const totalKey = `${date}|${promptId}`;
      if (!submissions.has(subKey)) {
        submissions.set(subKey, { valid, canonicalAnswer, popularity: 0, distanceKm: 0, scored: false });
        totals.set(totalKey, (totals.get(totalKey) ?? 0) + 1);
        if (valid) counts.set(countKey, (counts.get(countKey) ?? 0) + 1);
      }
      return { count: counts.get(countKey) ?? 0, total: totals.get(totalKey) ?? 0 };
    },
    async recordResult({ date, promptId, deviceId, popularity, distanceKm }) {
      const sub = submissions.get(`${date}|${promptId}|${deviceId}`);
      if (sub && !sub.scored) {
        sub.popularity = popularity;
        sub.distanceKm = distanceKm;
        sub.scored = true;
        const runKey = `${date}|${deviceId}`;
        const run = runs.get(runKey) ?? { totalKm: 0, answered: 0 };
        run.totalKm += distanceKm;
        run.answered += 1;
        runs.set(runKey, run);
      }
      return summary(date, deviceId) ?? { totalKm: distanceKm, answered: 1, percentile: null, finishedPlayers: 0 };
    },
    async peekCounts(date, promptId, canonicalAnswer) {
      return {
        count: counts.get(`${date}|${promptId}|${canonicalAnswer}`) ?? 0,
        total: totals.get(`${date}|${promptId}`) ?? 0,
      };
    },
    async getRun(date, deviceId) {
      return summary(date, deviceId);
    },
    async recordEvent(date, deviceId, event) {
      events.add(`${date}|${deviceId}|${event}`);
    },
    async getDayAnswers(date, promptIds) {
      return promptIds.map((promptId) => {
        const prefix = `${date}|${promptId}|`;
        return {
          promptId,
          total: totals.get(`${date}|${promptId}`) ?? 0,
          answers: [...counts.entries()].filter(([k]) => k.startsWith(prefix)).map(([k, count]) => ({ answer: k.slice(prefix.length), count })),
        };
      });
    },
    async getDayStats(date, deviceId) {
      const finished = [...runs.entries()].filter(([k, r]) => k.startsWith(`${date}|`) && r.answered >= 5);
      const mine = runs.get(`${date}|${deviceId}`);
      if (!finished.length || !mine) return null;
      const kms = finished.map(([, r]) => Math.min(r.totalKm, 8));
      const average = kms.reduce((a, b) => a + b, 0) / kms.length;
      const histogram = Array.from({ length: STATS_BUCKETS }, () => 0);
      for (const km of kms) histogram[Math.min(STATS_BUCKETS - 1, Math.floor(km / STATS_BUCKET_KM))]!++;
      return {
        finished: kms.length,
        rank: 1 + kms.filter((km) => km > Math.min(mine.totalKm, 8)).length,
        averageKm: average,
        sdKm: Math.sqrt(kms.reduce((a, km) => a + (km - average) ** 2, 0) / kms.length),
        bestKm: Math.max(...kms),
        reachedTower: kms.filter((km) => km >= TOWER_KM).length,
        histogram,
      };
    },
  };
}

/**
 * Offline stand-in for the Haiku judge: an answer is valid if it matches one of
 * the prompt's example answers. Earlier examples are treated as more obvious.
 */
export function createExampleJudge(): Judge {
  return async (prompt: PromptRecord, answer: string): Promise<Verdict> => {
    const key = answerKey(answer);
    const examples = prompt.example_valid_answers;
    const index = examples.findIndex((example) => {
      const exampleKey = answerKey(example);
      return exampleKey === key || (key.length >= 4 && (exampleKey.includes(key) || key.includes(exampleKey)));
    });
    if (index < 0) return { valid: false, canonicalAnswer: answer, baselineObviousness: 0 };
    const position = examples.length > 1 ? index / (examples.length - 1) : 0;
    return {
      valid: true,
      canonicalAnswer: examples[index]!,
      baselineObviousness: Math.round(60 * Math.pow(1 - position, 2.2) + 1),
    };
  };
}
