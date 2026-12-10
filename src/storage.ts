/**
 * All persistence goes through here. Every localStorage call is wrapped in
 * try/catch (private mode, blocked storage, quota), with an in-memory fallback
 * so the game still plays for the session.
 */
import type { Tier } from '../shared/rarity';
import type { DayStats } from '../shared/types';

const PREFIX = 'lnd:';
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    const value = window.localStorage.getItem(PREFIX + key);
    if (value !== null) return value;
  } catch {
    /* storage unavailable */
  }
  return memory.get(key) ?? null;
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(PREFIX + key, value);
  } catch {
    /* storage unavailable: kept in memory for this session */
  }
}

function readJson<T>(key: string): T | null {
  const raw = read(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export interface AnswerRecord {
  promptId: string;
  answer: string;
  canonical: string;
  valid: boolean;
  popularityPct: number;
  distanceKm: number;
  tier: Tier;
}

export interface DayState {
  date: string;
  answers: AnswerRecord[];
  done: boolean;
  percentile: number | null;
  finishedPlayers: number;
  /** Today's field as it stood when this drive finished. */
  stats?: DayStats | null;
}

function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, '');
  } catch {
    /* fall through */
  }
  let id = '';
  for (let i = 0; i < 32; i++) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/** Anonymous per-browser id. Not tied to any account or personal data. */
export function deviceId(): string {
  let id = read('device');
  if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    id = randomId();
    write('device', id);
  }
  return id;
}

export function loadDay(date: string): DayState | null {
  const state = readJson<DayState>(`day:${date}`);
  if (!state || state.date !== date || !Array.isArray(state.answers)) return null;
  return state;
}

export function saveDay(state: DayState): void {
  write(`day:${state.date}`, JSON.stringify(state));
}

export function loadMuted(): boolean {
  return read('muted') === '1';
}

export function saveMuted(muted: boolean): void {
  write('muted', muted ? '1' : '0');
}

/** Every stored daily drive on this browser, for the garage's unlock rules. */
export function loadAllDays(): DayState[] {
  const keys = new Set<string>();
  for (const key of memory.keys()) if (key.startsWith('day:')) keys.add(key);
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(`${PREFIX}day:`)) keys.add(key.slice(PREFIX.length));
    }
  } catch {
    /* storage unavailable: only this session's days count */
  }
  const days: DayState[] = [];
  for (const key of keys) {
    const state = loadDay(key.slice('day:'.length));
    if (state) days.push(state);
  }
  return days;
}

export function loadCar(): string | null {
  return read('car');
}

export function saveCar(id: string): void {
  write('car', id);
}

export interface Settings {
  /** 0..1 */
  music: number;
  /** 0..1: engine and answer sounds. */
  effects: number;
  scanlines: boolean;
  /** Camera shake and speed lines on a rare answer. */
  speedEffects: boolean;
}

export const DEFAULT_SETTINGS: Settings = { music: 0.8, effects: 0.8, scanlines: true, speedEffects: true };

export function loadSettings(): Settings {
  const saved = readJson<Partial<Settings>>('settings') ?? {};
  const level = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  return {
    music: level(saved.music, DEFAULT_SETTINGS.music),
    effects: level(saved.effects, DEFAULT_SETTINGS.effects),
    scanlines: typeof saved.scanlines === 'boolean' ? saved.scanlines : DEFAULT_SETTINGS.scanlines,
    speedEffects: typeof saved.speedEffects === 'boolean' ? saved.speedEffects : DEFAULT_SETTINGS.speedEffects,
  };
}

export function saveSettings(settings: Settings): void {
  write('settings', JSON.stringify(settings));
}

/** A distance a friend's shared link asked this player to beat. */
export function loadChallenge(): { km: number; day: number } | null {
  try {
    const value = JSON.parse(read('challenge') ?? 'null') as { km?: unknown; day?: unknown } | null;
    if (value && typeof value.km === 'number' && typeof value.day === 'number') return { km: value.km, day: value.day };
  } catch {
    /* ignore a corrupt value */
  }
  return null;
}

export function saveChallenge(challenge: { km: number; day: number }): void {
  write('challenge', JSON.stringify(challenge));
}
