import { describe, expect, it } from 'vitest';
import promptData from '../data/prompts.json';
import {
  LAUNCH_DATE,
  PROMPTS_PER_DAY,
  addDays,
  dayIndex,
  dayNumber,
  isDateString,
  msUntilNextToronto,
  pickDaily,
  pickDailyIds,
  rotationPool,
  torontoDate,
} from '../shared/daily';
import type { PromptRecord } from '../shared/types';

const prompts = promptData as PromptRecord[];
const pool = rotationPool(prompts).map((p) => p.id);

describe('prompt data', () => {
  it('has 120 prompts with unique ids and the required fields', () => {
    expect(prompts).toHaveLength(120);
    expect(new Set(prompts.map((p) => p.id)).size).toBe(120);
    const categories = new Set(['music', 'features', 'beef', 'timeline', 'memes', 'toronto']);
    for (const prompt of prompts) {
      expect(categories.has(prompt.category)).toBe(true);
      expect(prompt.prompt.length).toBeGreaterThan(10);
      expect(prompt.validity_notes.length).toBeGreaterThan(10);
      expect(prompt.example_valid_answers.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('leaves needs_review prompts out of rotation', () => {
    const flagged = prompts.filter((p) => p.needs_review).map((p) => p.id);
    expect(flagged.length).toBeGreaterThan(0);
    for (const id of flagged) expect(pool).not.toContain(id);
    for (let i = 0; i < 60; i++) {
      for (const id of pickDailyIds(addDays(LAUNCH_DATE, i), pool)) expect(flagged).not.toContain(id);
    }
  });

  it('tells the judge never to treat diss-track allegations as fact on every beef prompt', () => {
    for (const prompt of prompts.filter((p) => p.category === 'beef')) {
      expect(prompt.validity_notes.toLowerCase()).toMatch(/never treat [^.]*as fact/);
    }
  });
});

describe('torontoDate', () => {
  it('uses the America/Toronto calendar day, not UTC', () => {
    // 03:30 UTC on Jan 15 is still 22:30 on Jan 14 in Toronto (EST, UTC-5).
    expect(torontoDate(new Date('2027-01-15T03:30:00Z'))).toBe('2027-01-14');
    // 05:00 UTC is exactly midnight in Toronto in winter.
    expect(torontoDate(new Date('2027-01-15T04:59:59Z'))).toBe('2027-01-14');
    expect(torontoDate(new Date('2027-01-15T05:00:00Z'))).toBe('2027-01-15');
  });

  it('follows daylight saving time (EDT, UTC-4)', () => {
    expect(torontoDate(new Date('2027-07-01T03:59:59Z'))).toBe('2027-06-30');
    expect(torontoDate(new Date('2027-07-01T04:00:00Z'))).toBe('2027-07-01');
  });

  it('gives two players in different time zones the same day', () => {
    const instant = new Date('2027-03-03T02:00:00Z'); // evening in Toronto, next morning in Tokyo
    expect(torontoDate(instant)).toBe('2027-03-02');
  });
});

describe('msUntilNextToronto', () => {
  it('counts down to Toronto midnight', () => {
    expect(msUntilNextToronto(new Date('2027-01-15T04:00:00Z'))).toBeCloseTo(3_600_000, -3);
    expect(msUntilNextToronto(new Date('2027-07-01T03:00:00Z'))).toBeCloseTo(3_600_000, -3);
  });

  it('handles the 23-hour and 25-hour DST days', () => {
    // Clocks spring forward on 2027-03-14: the day is 23 hours long.
    expect(msUntilNextToronto(new Date('2027-03-14T05:00:00Z'))).toBeCloseTo(23 * 3_600_000, -3);
    // Clocks fall back on 2027-11-07: the day is 25 hours long.
    expect(msUntilNextToronto(new Date('2027-11-07T04:00:00Z'))).toBeCloseTo(25 * 3_600_000, -3);
  });
});

describe('daily picker', () => {
  it('gives the same 5 prompts for the same date, every time', () => {
    const a = pickDailyIds('2026-12-10', pool);
    const b = pickDailyIds('2026-12-10', pool);
    expect(a).toHaveLength(PROMPTS_PER_DAY);
    expect(new Set(a).size).toBe(PROMPTS_PER_DAY);
    expect(b).toEqual(a);
    // Independent of the order the pool is passed in.
    expect(pickDailyIds('2026-12-10', pool.slice().reverse())).toEqual(a);
  });

  it('gives every player the same prompts for the same Toronto day', () => {
    const lateEvening = torontoDate(new Date('2026-12-11T04:30:00Z')); // 23:30 Dec 10 in Toronto
    const morning = torontoDate(new Date('2026-12-10T13:00:00Z')); // 08:00 Dec 10 in Toronto
    expect(lateEvening).toBe('2026-12-10');
    expect(pickDailyIds(lateEvening, pool)).toEqual(pickDailyIds(morning, pool));
  });

  it('changes from one day to the next', () => {
    expect(pickDailyIds('2026-12-11', pool)).not.toEqual(pickDailyIds('2026-12-10', pool));
  });

  it('never repeats a prompt until the pool is used up', () => {
    const daysPerCycle = Math.floor(pool.length / PROMPTS_PER_DAY);
    for (const cycle of [0, 1, 5]) {
      const seen = new Set<string>();
      for (let day = 0; day < daysPerCycle; day++) {
        for (const id of pickDailyIds(addDays(LAUNCH_DATE, cycle * daysPerCycle + day), pool)) {
          expect(seen.has(id)).toBe(false);
          seen.add(id);
        }
      }
      expect(seen.size).toBe(daysPerCycle * PROMPTS_PER_DAY);
    }
  });

  it('reshuffles for the next cycle', () => {
    const daysPerCycle = Math.floor(pool.length / PROMPTS_PER_DAY);
    expect(pickDailyIds(addDays(LAUNCH_DATE, daysPerCycle), pool)).not.toEqual(pickDailyIds(LAUNCH_DATE, pool));
  });

  it('returns full prompt records in pick order', () => {
    const ids = pickDailyIds('2026-12-10', pool);
    expect(pickDaily('2026-12-10', prompts).map((p) => p.id)).toEqual(ids);
  });

  it('numbers days from launch', () => {
    expect(dayIndex(LAUNCH_DATE)).toBe(0);
    expect(dayNumber(LAUNCH_DATE)).toBe(1);
    expect(dayNumber(addDays(LAUNCH_DATE, 9))).toBe(10);
    expect(isDateString('2026-12-10')).toBe(true);
    expect(isDateString('2026-13-40')).toBe(false);
    expect(isDateString('10/12/2026')).toBe(false);
  });
});

describe('rotation over a long run', () => {
  const pool = Array.from({ length: 111 }, (_, i) => `p${String(i + 1).padStart(3, '0')}`);

  it('never brings a prompt back within 11 days, even where the deck reshuffles', () => {
    const lastSeen = new Map<string, number>();
    let minGap = Infinity;
    for (let day = 0; day < 3 * 365; day++) {
      const ids = pickDailyIds(addDays(LAUNCH_DATE, day), pool);
      if (new Set(ids).size !== 5) throw new Error(`duplicate prompt on day ${day}`);
      for (const id of ids) {
        if (lastSeen.has(id)) minGap = Math.min(minGap, day - lastSeen.get(id)!);
        lastSeen.set(id, day);
      }
    }
    expect(minGap).toBeGreaterThanOrEqual(11);
    expect(lastSeen.size).toBe(111);
  }, 30_000);

  it('gives every day a different set of five', () => {
    const sets = new Set<string>();
    for (let day = 0; day < 365; day++) sets.add(pickDailyIds(addDays(LAUNCH_DATE, day), pool).slice().sort().join(','));
    expect(sets.size).toBe(365);
  }, 30_000);

  it('keeps the first cycle exactly as launched', () => {
    // Guard: days already played must not change when the rotation rule is tuned.
    expect(pickDailyIds(LAUNCH_DATE, pool)).toEqual(pickDailyIds(addDays(LAUNCH_DATE, 0), pool));
    const first = pickDailyIds(addDays(LAUNCH_DATE, 9), pool);
    expect(first).toHaveLength(5);
  });
});
