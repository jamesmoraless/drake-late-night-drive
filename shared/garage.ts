/**
 * The garage: which cars exist and what unlocks them. Pure logic, shared by
 * the game and the tests. A car only changes how the drive looks and feels;
 * nothing here feeds into scoring.
 */
import carData from '../data/cars.json' with { type: 'json' };
import { addDays } from './daily.js';

export type UnlockRule =
  | { type: 'default'; label: string }
  | { type: 'plays'; count: number; label: string }
  | { type: 'streak'; days: number; label: string }
  | { type: 'reach_km'; km: number; label: string }
  | { type: 'rare_answers_in_day'; count: number; label: string }
  | { type: 'under_km'; km: number; label: string };

export type HandlingFeel =
  | 'steady'
  | 'heavy'
  | 'bouncy'
  | 'smooth'
  | 'floaty'
  | 'planted'
  | 'rugged'
  | 'twitchy'
  | 'razor'
  | 'wobbly';

export interface CarRecord {
  id: string;
  name: string;
  inspired_by: string;
  unlock_rule: UnlockRule;
  /** km/h. Visual only. */
  top_speed: number;
  handling_feel: HandlingFeel;
  description: string;
}

export const CARS = carData as CarRecord[];
export const DEFAULT_CAR_ID = 'bottom-sedan';

export function carById(id: string | null | undefined): CarRecord {
  return CARS.find((car) => car.id === id) ?? CARS.find((car) => car.id === DEFAULT_CAR_ID)!;
}

/** One finished or unfinished daily drive, reduced to what the unlock rules need. */
export interface DaySummary {
  date: string;
  done: boolean;
  totalKm: number;
  /** Answers in the rare or deep-cut tier. */
  rareAnswers: number;
}

export interface GarageStats {
  /** Finished daily drives. Archive replays never count. */
  plays: number;
  /** Longest run of consecutive days with a finished drive, ever. */
  bestStreak: number;
  /** Furthest distance in a single finished day. */
  bestKm: number;
  /** Shortest distance in a single finished day, or null with no plays. */
  lowestKm: number | null;
  /** Most rare answers in a single finished day. */
  maxRareInDay: number;
}

export function garageStats(days: DaySummary[]): GarageStats {
  const finished = days.filter((day) => day.done);
  const dates = new Set(finished.map((day) => day.date));
  let bestStreak = 0;
  for (const date of dates) {
    if (dates.has(addDays(date, -1))) continue; // not the start of a run
    let length = 1;
    for (let next = addDays(date, 1); dates.has(next); next = addDays(next, 1)) length++;
    bestStreak = Math.max(bestStreak, length);
  }
  return {
    plays: dates.size,
    bestStreak,
    bestKm: finished.reduce((best, day) => Math.max(best, day.totalKm), 0),
    lowestKm: finished.length ? finished.reduce((low, day) => Math.min(low, day.totalKm), Infinity) : null,
    maxRareInDay: finished.reduce((most, day) => Math.max(most, day.rareAnswers), 0),
  };
}

export function isUnlocked(rule: UnlockRule, stats: GarageStats): boolean {
  switch (rule.type) {
    case 'default':
      return true;
    case 'plays':
      return stats.plays >= rule.count;
    case 'streak':
      return stats.bestStreak >= rule.days;
    case 'reach_km':
      return stats.bestKm >= rule.km;
    case 'rare_answers_in_day':
      return stats.maxRareInDay >= rule.count;
    case 'under_km':
      return stats.lowestKm !== null && stats.lowestKm < rule.km;
  }
}

/** Short progress note for a locked car, e.g. "2 of 5". */
export function unlockProgress(rule: UnlockRule, stats: GarageStats): string {
  switch (rule.type) {
    case 'default':
      return '';
    case 'plays':
      return `${Math.min(stats.plays, rule.count)} of ${rule.count} drives`;
    case 'streak':
      return `Best streak: ${Math.min(stats.bestStreak, rule.days)} of ${rule.days} days`;
    case 'reach_km':
      return `Best so far: ${stats.bestKm.toFixed(2)} of ${rule.km.toFixed(2)} km`;
    case 'rare_answers_in_day':
      return `Best so far: ${Math.min(stats.maxRareInDay, rule.count)} of ${rule.count} in a day`;
    case 'under_km':
      return stats.lowestKm === null ? 'No finished drives yet' : `Lowest so far: ${stats.lowestKm.toFixed(2)} km`;
  }
}

export function unlockedCarIds(stats: GarageStats): string[] {
  return CARS.filter((car) => isUnlocked(car.unlock_rule, stats)).map((car) => car.id);
}

/** How long a drive animation takes relative to the starter car. Never changes the distance. */
export function driveTimeScale(topSpeed: number): number {
  return Math.min(1.6, Math.max(0.6, Math.pow(180 / Math.max(1, topSpeed), 0.6)));
}
