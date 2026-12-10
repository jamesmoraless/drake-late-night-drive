/**
 * Daily prompt picker. Pure and deterministic so the browser and the server
 * always agree on which 5 prompts belong to a given Toronto calendar day.
 */

export const TIME_ZONE = 'America/Toronto';
/** Day #1. Archive mode goes back to this date. */
export const LAUNCH_DATE = '2026-12-01';
export const PROMPTS_PER_DAY = 5;

const DAY_MS = 86_400_000;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date in Toronto for a given instant, as YYYY-MM-DD. */
export function torontoDate(now: Date = new Date()): string {
  const parts = dateFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** Whole days from LAUNCH_DATE to `date` (0 on launch day, negative before it). */
export function dayIndex(date: string): number {
  const a = Date.parse(`${LAUNCH_DATE}T00:00:00Z`);
  const b = Date.parse(`${date}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}

/** Human-facing day number: launch day is #1. */
export function dayNumber(date: string): number {
  return dayIndex(date) + 1;
}

export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`) + days * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Milliseconds until the next Toronto midnight (DST-safe: scans for the date flip). */
export function msUntilNextToronto(now: Date = new Date()): number {
  const today = torontoDate(now);
  // Toronto midnight is between 03:00Z and 06:00Z; search a 30h window by bisection.
  let lo = now.getTime();
  let hi = lo + 30 * 3_600_000;
  while (hi - lo > 500) {
    const mid = Math.floor((lo + hi) / 2);
    if (torontoDate(new Date(mid)) === today) lo = mid;
    else hi = mid;
  }
  return hi - now.getTime();
}

/** Small, fast, well-distributed PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice();
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const deckCache = new Map<string, string[]>();

function deckForCycle(sorted: readonly string[], cycle: number, daysPerCycle: number): string[] {
  const key = `${cycle}:${sorted.join(',')}`;
  const cached = deckCache.get(key);
  if (cached) return cached;
  const shuffled = (c: number) => seededShuffle(sorted, hashString(`late-night-drive:${c}`));
  // The first cycle (and anything before launch) is the plain shuffle.
  let deck = shuffled(Math.min(cycle, 0));
  for (let c = 1; c <= cycle; c++) {
    const used = daysPerCycle * PROMPTS_PER_DAY;
    // Prompts from the second half of the last cycle go to the second half of this one.
    const recent = new Set(deck.slice(Math.ceil(daysPerCycle / 2) * PROMPTS_PER_DAY, used));
    const next = shuffled(c);
    deck = [...next.filter((id) => !recent.has(id)), ...next.filter((id) => recent.has(id))];
  }
  if (deckCache.size > 64) deckCache.clear();
  deckCache.set(key, deck);
  return deck;
}

/**
 * The 5 prompt ids for a Toronto date.
 *
 * The pool is shuffled once per cycle (seeded by the cycle number) and dealt
 * out 5 a day, so no prompt repeats until the pool is used up. Leftovers that
 * don't fill a whole day are skipped for that cycle. From the second cycle on,
 * the prompts from the second half of the previous cycle are dealt in the
 * second half again, so a prompt never comes straight back at a reshuffle.
 */
export function pickDailyIds(date: string, poolIds: readonly string[]): string[] {
  const daysPerCycle = Math.floor(poolIds.length / PROMPTS_PER_DAY);
  if (daysPerCycle < 1) throw new Error('Prompt pool is smaller than one day of prompts');
  const index = dayIndex(date);
  const cycle = Math.floor(index / daysPerCycle);
  const dayInCycle = ((index % daysPerCycle) + daysPerCycle) % daysPerCycle;
  const sorted = poolIds.slice().sort();
  const deck = deckForCycle(sorted, cycle, daysPerCycle);
  const start = dayInCycle * PROMPTS_PER_DAY;
  return deck.slice(start, start + PROMPTS_PER_DAY);
}

/** Prompts eligible for rotation: anything flagged needs_review is left out. */
export function rotationPool<T extends { id: string; needs_review?: boolean }>(all: readonly T[]): T[] {
  return all.filter((p) => !p.needs_review);
}

export function pickDaily<T extends { id: string; needs_review?: boolean }>(date: string, all: readonly T[]): T[] {
  const pool = rotationPool(all);
  const byId = new Map(pool.map((p) => [p.id, p]));
  return pickDailyIds(
    date,
    pool.map((p) => p.id),
  ).map((id) => byId.get(id)!);
}
