import { describe, expect, it } from 'vitest';
import {
  CARS,
  DEFAULT_CAR_ID,
  carById,
  driveTimeScale,
  garageStats,
  isUnlocked,
  unlockProgress,
  unlockedCarIds,
  type DaySummary,
} from '../shared/garage';
import { addDays } from '../shared/daily';
import { LANDMARKS } from '../shared/route';

const day = (date: string, totalKm: number, rareAnswers = 0, done = true): DaySummary => ({ date, done, totalKm, rareAnswers });
const run = (start: string, length: number, km = 3): DaySummary[] =>
  Array.from({ length }, (_, i) => day(addDays(start, i), km));
const unlocked = (days: DaySummary[]) => unlockedCarIds(garageStats(days));

describe('car data', () => {
  it('has the ten cars with every field filled in', () => {
    expect(CARS.map((car) => car.id)).toEqual([
      'bottom-sedan',
      'ice-runner',
      'motto-classic',
      'continental-drop',
      'starlight-phantom',
      'six-vision',
      'sticky-crawler',
      'wedge-40',
      'upset-hyper',
      'degrassi-chair',
    ]);
    for (const car of CARS) {
      expect(car.name).not.toBe('');
      expect(car.inspired_by).not.toBe('');
      expect(car.unlock_rule.label).not.toBe('');
      expect(car.top_speed).toBeGreaterThan(0);
      expect(car.description.length).toBeGreaterThan(40);
    }
  });

  it('makes the yellow hypercar the fastest', () => {
    const fastest = [...CARS].sort((a, b) => b.top_speed - a.top_speed)[0]!;
    expect(fastest.id).toBe('upset-hyper');
  });

  it('ties the landmark unlocks to the real route', () => {
    const km = (key: string) => LANDMARKS.find((l) => l.key === key)!.km;
    expect(carById('starlight-phantom').unlock_rule).toMatchObject({ type: 'reach_km', km: km('rogers-centre') });
    expect(carById('wedge-40').unlock_rule).toMatchObject({ type: 'reach_km', km: km('cn-tower') });
  });

  it('falls back to the starter car for an unknown id', () => {
    expect(carById('nope').id).toBe(DEFAULT_CAR_ID);
    expect(carById(null).id).toBe(DEFAULT_CAR_ID);
  });
});

describe('garage stats', () => {
  it('counts only finished drives', () => {
    const stats = garageStats([day('2026-12-01', 4), day('2026-12-02', 7.9, 4, false)]);
    expect(stats).toEqual({ plays: 1, bestStreak: 1, bestKm: 4, lowestKm: 4, maxRareInDay: 0 });
  });

  it('finds the longest streak ever, not just the current one', () => {
    const days = [...run('2026-12-01', 3), ...run('2026-12-10', 2), day('2027-01-05', 2)];
    expect(garageStats(days).bestStreak).toBe(3);
    expect(garageStats(days).plays).toBe(6);
  });

  it('keeps a streak across a month and year boundary', () => {
    expect(garageStats(run('2026-12-29', 7)).bestStreak).toBe(7);
  });

  it('starts empty', () => {
    expect(garageStats([])).toEqual({ plays: 0, bestStreak: 0, bestKm: 0, lowestKm: null, maxRareInDay: 0 });
  });
});

describe('unlock rules', () => {
  it('gives a new player only the starter car', () => {
    expect(unlocked([])).toEqual(['bottom-sedan']);
    expect(unlocked([day('2026-12-01', 5, 3, false)])).toEqual(['bottom-sedan']); // unfinished
  });

  it('unlocks Ice Runner after the first finished drive', () => {
    expect(unlocked([day('2026-12-01', 3)])).toEqual(['bottom-sedan', 'ice-runner']);
  });

  it('unlocks Motto Classic on a 3-day streak, not on 3 scattered days', () => {
    expect(unlocked(run('2026-12-01', 3))).toContain('motto-classic');
    expect(unlocked([day('2026-12-01', 3), day('2026-12-03', 3), day('2026-12-05', 3)])).not.toContain('motto-classic');
  });

  it('unlocks Continental Drop at 5 total plays, streak or not', () => {
    const scattered = [1, 3, 5, 7, 9].map((d) => day(`2026-12-0${d}`, 3));
    expect(unlocked(scattered.slice(0, 4))).not.toContain('continental-drop');
    expect(unlocked(scattered)).toContain('continental-drop');
  });

  it('unlocks Starlight Phantom for reaching Rogers Centre in one day', () => {
    expect(unlocked([day('2026-12-01', 6.39)])).not.toContain('starlight-phantom');
    expect(unlocked([day('2026-12-01', 6.4)])).toContain('starlight-phantom');
    // Two short days do not add up.
    expect(unlocked([day('2026-12-01', 3.5), day('2026-12-02', 3.5)])).not.toContain('starlight-phantom');
  });

  it('unlocks Six Vision at 7 days and Upset Hyper at 14 days in a row', () => {
    expect(unlocked(run('2026-12-01', 6))).not.toContain('six-vision');
    expect(unlocked(run('2026-12-01', 7))).toContain('six-vision');
    expect(unlocked(run('2026-12-01', 13))).not.toContain('upset-hyper');
    expect(unlocked(run('2026-12-01', 14))).toContain('upset-hyper');
  });

  it('unlocks Sticky Crawler for 3 rare answers in one day', () => {
    expect(unlocked([day('2026-12-01', 4, 2), day('2026-12-02', 4, 2)])).not.toContain('sticky-crawler');
    expect(unlocked([day('2026-12-01', 6, 3)])).toContain('sticky-crawler');
  });

  it('unlocks Wedge 40 for reaching the CN Tower', () => {
    expect(unlocked([day('2026-12-01', 7.39)])).not.toContain('wedge-40');
    expect(unlocked([day('2026-12-01', 7.4)])).toContain('wedge-40');
  });

  it('unlocks the Degrassi Chair for a finished day under 1 km', () => {
    expect(unlocked([day('2026-12-01', 1)])).not.toContain('degrassi-chair');
    expect(unlocked([day('2026-12-01', 0.99)])).toContain('degrassi-chair');
    expect(unlocked([day('2026-12-01', 0)])).toContain('degrassi-chair');
    expect(unlocked([day('2026-12-01', 0.2, 0, false)])).not.toContain('degrassi-chair'); // gave up part-way
  });

  it('never re-locks a car after a bad day', () => {
    const days = [...run('2026-12-01', 7, 7.6), day('2026-12-20', 0.4)];
    const ids = unlocked(days);
    expect(ids).toContain('six-vision');
    expect(ids).toContain('wedge-40');
    expect(ids).toContain('degrassi-chair');
  });

  it('describes progress toward a locked car', () => {
    const stats = garageStats(run('2026-12-01', 2, 5.2));
    expect(unlockProgress(carById('continental-drop').unlock_rule, stats)).toBe('2 of 5 drives');
    expect(unlockProgress(carById('six-vision').unlock_rule, stats)).toBe('Best streak: 2 of 7 days');
    expect(unlockProgress(carById('wedge-40').unlock_rule, stats)).toBe('Best so far: 5.20 of 7.40 km');
    expect(isUnlocked(carById('bottom-sedan').unlock_rule, garageStats([]))).toBe(true);
  });
});

describe('car speed is cosmetic', () => {
  it('only stretches or shortens the drive animation, within limits', () => {
    expect(driveTimeScale(180)).toBe(1);
    expect(driveTimeScale(420)).toBeGreaterThanOrEqual(0.6);
    expect(driveTimeScale(420)).toBeLessThan(1);
    expect(driveTimeScale(110)).toBeGreaterThan(1);
    expect(driveTimeScale(12)).toBe(1.6);
  });
});
