/**
 * Rarity blend and the rarity -> distance curve. Pure functions, shared by the
 * serverless function, the dev mock and the tests.
 */

/** Real counts fully take over once a prompt has this many answers that day. */
export const REAL_COUNT_THRESHOLD = 30;
/** Hard cap on distance for a single prompt. */
export const MAX_KM_PER_PROMPT = 2.5;
/** Where a completely obvious answer bottoms out. */
export const MIN_KM_PER_PROMPT = 0.15;
/** Steepness of the curve. Higher = popularity is punished faster. */
const CURVE_STEEPNESS = 8;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export interface PopularityInput {
  /** How many drivers gave this canonical answer today (including this one). */
  count: number;
  /** How many drivers answered this prompt today (including this one). */
  total: number;
  /** The model's prior: 0 (nobody would say this) to 100 (everyone would). */
  baselineObviousness: number;
}

/**
 * Blended popularity in 0..1: the share of drivers who "said this".
 *
 * With few answers the real share is noise (the first driver of the day would
 * always be at 100%), so we lean on the model's baseline. The real share's
 * weight grows linearly and takes over completely at REAL_COUNT_THRESHOLD.
 */
export function blendPopularity({ count, total, baselineObviousness }: PopularityInput): number {
  const baseline = clamp01(baselineObviousness / 100);
  if (!(total > 0)) return baseline;
  const realShare = clamp01(count / total);
  const weight = clamp01(total / REAL_COUNT_THRESHOLD);
  return clamp01(weight * realShare + (1 - weight) * baseline);
}

/** Rarity is just the inverse of popularity. */
export function rarityFromPopularity(popularity: number): number {
  return 1 - clamp01(popularity);
}

/**
 * Distance for one valid answer, in km.
 *
 *   popularity 60% -> ~0.17 km   (obvious, the car barely moves)
 *   popularity 30% -> ~0.36 km
 *   popularity 12% -> ~1.05 km
 *   popularity  2% -> ~2.15 km   (very rare)
 *   popularity  0% ->  2.50 km   (the cap)
 */
export function distanceForPopularity(popularity: number): number {
  const p = clamp01(popularity);
  const km = MIN_KM_PER_PROMPT + (MAX_KM_PER_PROMPT - MIN_KM_PER_PROMPT) * Math.exp(-CURVE_STEEPNESS * p);
  return Math.round(Math.min(MAX_KM_PER_PROMPT, km) * 100) / 100;
}

export type Tier = 'stall' | 'obvious' | 'solid' | 'rare' | 'legendary';

/** Buckets used for the HUD colour, the speed burst and the share emoji. */
export function tierFor(valid: boolean, popularity: number): Tier {
  if (!valid) return 'stall';
  if (popularity < 0.03) return 'legendary';
  if (popularity < 0.1) return 'rare';
  if (popularity < 0.3) return 'solid';
  return 'obvious';
}

/** Whole percent for the reveal. Never shows 0% for an answer somebody gave. */
export function popularityPercent(popularity: number): number {
  return Math.max(1, Math.round(clamp01(popularity) * 100));
}
