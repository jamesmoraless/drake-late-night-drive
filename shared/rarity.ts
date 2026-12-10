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
 * Blended popularity in 0..1: the share of the *other* drivers who "said this".
 *
 * Your own answer is left out of the real share. Counting it would put the
 * first driver of the day at 100%, and on a quiet day it would stop even a
 * one-of-a-kind answer from ever scoring as rare. With few other answers the
 * real share is noise, so we lean on the model's baseline; the real share's
 * weight grows linearly and takes over completely once REAL_COUNT_THRESHOLD
 * other drivers have answered.
 */
export function blendPopularity({ count, total, baselineObviousness }: PopularityInput): number {
  const baseline = clamp01(baselineObviousness / 100);
  const others = Math.max(0, total - 1);
  if (others === 0) return baseline;
  const realShare = clamp01(Math.max(0, count - 1) / others);
  const weight = clamp01(others / REAL_COUNT_THRESHOLD);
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

/** Popularity below `under` earns the tier. Checked rarest first. */
export const TIER_BANDS: readonly { tier: Exclude<Tier, 'stall'>; under: number }[] = [
  { tier: 'legendary', under: 0.03 },
  { tier: 'rare', under: 0.1 },
  { tier: 'solid', under: 0.3 },
  { tier: 'obvious', under: Infinity },
];

/** Buckets used for the HUD colour, the speed burst and the share emoji. */
export function tierFor(valid: boolean, popularity: number): Tier {
  if (!valid) return 'stall';
  return TIER_BANDS.find((band) => popularity < band.under)!.tier;
}

export interface TierRung {
  tier: Tier;
  /** e.g. "Under 3%" */
  share: string;
  /** e.g. "2.00 to 2.50 km" */
  km: string;
}

/** The tier ladder shown to players, rarest first, derived from the real curve. */
export function tierLadder(): TierRung[] {
  const rungs: TierRung[] = [];
  let from = 0;
  for (const band of TIER_BANDS) {
    const to = Math.min(1, band.under);
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    rungs.push({
      tier: band.tier,
      share: from === 0 ? `Under ${pct(to)}` : to === 1 ? `${pct(from)} or more` : `${pct(from)} to ${pct(to)}`,
      km: `${distanceForPopularity(to).toFixed(2)} to ${distanceForPopularity(from).toFixed(2)} km`,
    });
    from = to;
  }
  rungs.push({ tier: 'stall', share: 'Not valid', km: '0 km' });
  return rungs;
}

/** Whole percent for the reveal. 0 means "under 1%". */
export function popularityPercent(popularity: number): number {
  return Math.round(clamp01(popularity) * 100);
}
