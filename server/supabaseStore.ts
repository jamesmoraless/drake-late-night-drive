/** Supabase-backed Store. Uses the service role key, so it must only ever run server-side. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RunSummary } from '../shared/types.js';
import type { AnswerCounts, Store, StoredSubmission, Verdict } from './handler.js';
import { LANDMARKS } from '../shared/route.js';
import { STATS_BUCKETS, type DayStats } from '../shared/types.js';

export const RATE_LIMIT_WINDOW_SECONDS = 60;
export const RATE_LIMIT_MAX_REQUESTS = 30;

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Supabase ${what} failed: ${result.error.message}`);
  return result.data;
}

const TOWER_KM = LANDMARKS.find((landmark) => landmark.key === 'cn-tower')!.km;

interface StatsRow {
  finished: number;
  player_rank: number;
  average_km: number;
  sd_km: number;
  best_km: number;
  reached_tower: number;
  histogram: number[] | null;
}

interface RunRow {
  total_km: number;
  answered: number;
  finished_players: number;
  players_beaten: number;
}

function toRun(row: RunRow | null | undefined): RunSummary | null {
  if (!row) return null;
  const finished = Number(row.answered) >= 5;
  const others = Number(row.finished_players) - (finished ? 1 : 0);
  return {
    totalKm: Number(row.total_km),
    answered: Number(row.answered),
    finishedPlayers: Number(row.finished_players),
    percentile: finished && others > 0 ? Math.round((Number(row.players_beaten) / others) * 100) : null,
  };
}

export function createSupabaseStore(url: string, serviceRoleKey: string): Store {
  const db: SupabaseClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async allowRequest(ipKey) {
      const allowed = check(
        await db.rpc('check_rate_limit', {
          p_key: ipKey,
          p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
          p_max: RATE_LIMIT_MAX_REQUESTS,
        }),
        'check_rate_limit',
      );
      return allowed === true;
    },

    async getCachedVerdict(promptId, key): Promise<Verdict | null> {
      const row = check(
        await db
          .from('validity_cache')
          .select('valid, canonical_answer, baseline_obviousness')
          .eq('prompt_id', promptId)
          .eq('answer_key', key)
          .maybeSingle(),
        'validity_cache read',
      );
      if (!row) return null;
      return {
        valid: row.valid,
        canonicalAnswer: row.canonical_answer,
        baselineObviousness: row.baseline_obviousness,
      };
    },

    async cacheVerdict(promptId, key, verdict) {
      check(
        await db.from('validity_cache').upsert(
          {
            prompt_id: promptId,
            answer_key: key,
            valid: verdict.valid,
            canonical_answer: verdict.canonicalAnswer,
            baseline_obviousness: verdict.baselineObviousness,
          },
          { onConflict: 'prompt_id,answer_key', ignoreDuplicates: true },
        ),
        'validity_cache write',
      );
    },

    async getSubmission(date, promptId, deviceId): Promise<StoredSubmission | null> {
      const row = check(
        await db
          .from('submissions')
          .select('valid, canonical_answer, popularity, distance_km')
          .eq('date', date)
          .eq('prompt_id', promptId)
          .eq('device_id', deviceId)
          .maybeSingle(),
        'submissions read',
      );
      if (!row) return null;
      return {
        valid: row.valid,
        canonicalAnswer: row.canonical_answer,
        popularity: Number(row.popularity),
        distanceKm: Number(row.distance_km),
      };
    },

    async recordAnswer({ date, promptId, deviceId, valid, canonicalAnswer }): Promise<AnswerCounts> {
      const rows = check(
        await db.rpc('record_answer', {
          p_date: date,
          p_prompt_id: promptId,
          p_device_id: deviceId,
          p_valid: valid,
          p_canonical_answer: canonicalAnswer,
        }),
        'record_answer',
      ) as { answer_count: number; prompt_total: number }[] | null;
      const row = rows?.[0];
      return { count: Number(row?.answer_count ?? 1), total: Number(row?.prompt_total ?? 1) };
    },

    async recordResult({ date, promptId, deviceId, popularity, distanceKm }): Promise<RunSummary> {
      const rows = check(
        await db.rpc('record_result', {
          p_date: date,
          p_prompt_id: promptId,
          p_device_id: deviceId,
          p_popularity: popularity,
          p_distance_km: distanceKm,
        }),
        'record_result',
      ) as RunRow[] | null;
      return toRun(rows?.[0]) ?? { totalKm: distanceKm, answered: 1, percentile: null, finishedPlayers: 0 };
    },

    async peekCounts(date, promptId, canonicalAnswer): Promise<AnswerCounts> {
      const [answer, total] = await Promise.all([
        db
          .from('answer_counts')
          .select('count')
          .eq('date', date)
          .eq('prompt_id', promptId)
          .eq('canonical_answer', canonicalAnswer)
          .maybeSingle(),
        db.from('prompt_totals').select('total').eq('date', date).eq('prompt_id', promptId).maybeSingle(),
      ]);
      return {
        count: Number(check(answer, 'answer_counts read')?.count ?? 0),
        total: Number(check(total, 'prompt_totals read')?.total ?? 0),
      };
    },

    async getRun(date, deviceId): Promise<RunSummary | null> {
      const rows = check(await db.rpc('get_run', { p_date: date, p_device_id: deviceId }), 'get_run') as
        | RunRow[]
        | null;
      return toRun(rows?.[0]);
    },

    async recordEvent(date, deviceId, event): Promise<void> {
      check(
        await db.from('device_events').upsert({ date, device_id: deviceId, event }, { onConflict: 'date,device_id,event', ignoreDuplicates: true }),
        'device_events upsert',
      );
    },

    async getDayAnswers(date, promptIds) {
      const [answers, totals] = await Promise.all([
        db.from('answer_counts').select('prompt_id, canonical_answer, count').eq('date', date).in('prompt_id', promptIds).order('count', { ascending: false }).limit(2000),
        db.from('prompt_totals').select('prompt_id, total').eq('date', date).in('prompt_id', promptIds),
      ]);
      const answerRows = (check(answers, 'answer_counts read') ?? []) as { prompt_id: string; canonical_answer: string; count: number }[];
      const totalRows = (check(totals, 'prompt_totals read') ?? []) as { prompt_id: string; total: number }[];
      return promptIds.map((promptId) => ({
        promptId,
        total: Number(totalRows.find((row) => row.prompt_id === promptId)?.total ?? 0),
        answers: answerRows.filter((row) => row.prompt_id === promptId).map((row) => ({ answer: row.canonical_answer, count: Number(row.count) })),
      }));
    },

    async getDayStats(date, deviceId): Promise<DayStats | null> {
      const rows = check(
        await db.rpc('get_day_stats', { p_date: date, p_device_id: deviceId, p_tower_km: TOWER_KM }),
        'get_day_stats',
      ) as StatsRow[] | null;
      const row = rows?.[0];
      if (!row || !Number(row.finished)) return null;
      const histogram = Array.from({ length: STATS_BUCKETS }, (_, i) => Number(row.histogram?.[i] ?? 0));
      return {
        finished: Number(row.finished),
        rank: Number(row.player_rank),
        averageKm: Number(row.average_km),
        sdKm: Number(row.sd_km),
        bestKm: Number(row.best_km),
        reachedTower: Number(row.reached_tower),
        histogram,
      };
    },
  };
}
