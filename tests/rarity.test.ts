import { describe, expect, it } from 'vitest';
import {
  MAX_KM_PER_PROMPT,
  REAL_COUNT_THRESHOLD,
  blendPopularity,
  distanceForPopularity,
  popularityPercent,
  rarityFromPopularity,
  tierFor,
  tierLadder,
} from '../shared/rarity';
import { LANDMARKS, ROUTE_KM, clampToRoute, landmarkAt } from '../shared/route';

describe('rarity blend', () => {
  it('uses only the model baseline when nobody else has answered yet', () => {
    expect(blendPopularity({ count: 0, total: 0, baselineObviousness: 40 })).toBeCloseTo(0.4);
    // The first driver of the day: their own answer is not evidence that it is popular.
    expect(blendPopularity({ count: 1, total: 1, baselineObviousness: 3 })).toBeCloseTo(0.03, 6);
  });

  it('measures the real share against the other drivers, not yourself', () => {
    // 15 others answered, 3 of them said the same thing.
    const p = blendPopularity({ count: 4, total: 16, baselineObviousness: 60 });
    expect(p).toBeCloseTo(0.5 * (3 / 15) + 0.5 * 0.6, 6);
  });

  it('lets real counts take over completely once 30 others have answered', () => {
    expect(REAL_COUNT_THRESHOLD).toBe(30);
    expect(blendPopularity({ count: 7, total: 31, baselineObviousness: 90 })).toBeCloseTo(6 / 30, 6);
    expect(blendPopularity({ count: 151, total: 201, baselineObviousness: 0 })).toBeCloseTo(0.75, 6);
  });

  it('scores a one-of-a-kind answer as the rarest possible once counts take over', () => {
    expect(blendPopularity({ count: 1, total: 31, baselineObviousness: 90 })).toBe(0);
    expect(distanceForPopularity(blendPopularity({ count: 1, total: 500, baselineObviousness: 50 }))).toBe(MAX_KM_PER_PROMPT);
  });

  it('lets a deep cut score as one even on a quiet day', () => {
    // Second driver of the day, nobody else said it, model baseline 2%.
    const p = blendPopularity({ count: 1, total: 2, baselineObviousness: 2 });
    expect(p).toBeLessThan(0.03);
    expect(tierFor(true, p)).toBe('legendary');
    expect(distanceForPopularity(p)).toBeGreaterThan(2);
  });

  it('moves smoothly from baseline to real share as answers come in', () => {
    let previous = blendPopularity({ count: 0, total: 0, baselineObviousness: 80 });
    for (let total = 1; total <= 41; total++) {
      const others = total - 1;
      const p = blendPopularity({ count: 1 + Math.round(others * 0.1), total, baselineObviousness: 80 });
      expect(p).toBeLessThanOrEqual(previous + 0.06);
      previous = p;
    }
    expect(previous).toBeCloseTo(0.1, 6);
  });

  it('stays within 0..1 for junk input', () => {
    expect(blendPopularity({ count: 50, total: 10, baselineObviousness: 500 })).toBeLessThanOrEqual(1);
    expect(blendPopularity({ count: -5, total: 10, baselineObviousness: -20 })).toBeGreaterThanOrEqual(0);
    expect(rarityFromPopularity(0.25)).toBeCloseTo(0.75);
  });
});

describe('distance curve', () => {
  it('barely moves the car for an obvious answer (about 0.2 km)', () => {
    expect(distanceForPopularity(0.6)).toBeGreaterThanOrEqual(0.2);
    expect(distanceForPopularity(0.6)).toBeLessThanOrEqual(0.3);
    expect(distanceForPopularity(1)).toBeCloseTo(0.21, 2);
  });

  it('sends a very rare answer about 2 km', () => {
    expect(distanceForPopularity(0.02)).toBeGreaterThan(1.9);
    expect(distanceForPopularity(0.02)).toBeLessThan(2.3);
  });

  it('is capped at 2.5 km per prompt', () => {
    expect(distanceForPopularity(0)).toBe(MAX_KM_PER_PROMPT);
    expect(distanceForPopularity(-1)).toBe(MAX_KM_PER_PROMPT);
    for (let p = 0; p <= 1; p += 0.01) expect(distanceForPopularity(p)).toBeLessThanOrEqual(MAX_KM_PER_PROMPT);
  });

  it('always rewards rarer answers with more distance', () => {
    let previous = Infinity;
    for (let p = 0; p <= 1.0001; p += 0.02) {
      const km = distanceForPopularity(p);
      expect(km).toBeLessThanOrEqual(previous);
      previous = km;
    }
  });

  it('makes the full 8 km route reachable only with mostly rare answers', () => {
    expect(5 * distanceForPopularity(0.02)).toBeGreaterThan(ROUTE_KM);
    expect(5 * distanceForPopularity(0.12)).toBeLessThan(ROUTE_KM);
    expect(5 * distanceForPopularity(0.6)).toBeLessThan(1.5);
  });

  it('rounds to whole centimetres of a km for display', () => {
    const km = distanceForPopularity(0.137);
    expect(Math.round(km * 100)).toBeCloseTo(km * 100, 9);
  });
});

describe('tiers and display', () => {
  it('buckets answers for the HUD and the share string', () => {
    expect(tierFor(false, 0)).toBe('stall');
    expect(tierFor(true, 0.6)).toBe('obvious');
    expect(tierFor(true, 0.2)).toBe('solid');
    expect(tierFor(true, 0.05)).toBe('rare');
    expect(tierFor(true, 0.01)).toBe('legendary');
  });

  it('rounds the share to a whole percent, with 0 meaning under 1%', () => {
    expect(popularityPercent(0.001)).toBe(0);
    expect(popularityPercent(0.124)).toBe(12);
  });

  it('publishes a tier ladder that matches the curve', () => {
    const ladder = tierLadder();
    expect(ladder.map((r) => r.tier)).toEqual(['legendary', 'rare', 'solid', 'obvious', 'stall']);
    expect(ladder[0]).toEqual({ tier: 'legendary', share: 'Under 3%', km: '2.12 to 2.50 km' });
    expect(ladder[1]).toMatchObject({ share: '3% to 10%', km: '1.46 to 2.12 km' });
    expect(ladder[3]).toMatchObject({ share: '30% or more', km: '0.21 to 0.58 km' });
    expect(ladder[4]).toEqual({ tier: 'stall', share: 'Not valid', km: '0 km' });
  });

  it('makes the tower reachable with four deep cuts and one stall', () => {
    expect(4 * distanceForPopularity(0.02)).toBeGreaterThan(ROUTE_KM);
  });

  it('gets a good but not perfect day to the CN Tower', () => {
    // Three rare answers (5%) and two solid ones (20%).
    const km = 3 * distanceForPopularity(0.05) + 2 * distanceForPopularity(0.2);
    expect(km).toBeGreaterThanOrEqual(7.4);
    // Five solid answers still fall well short.
    expect(5 * distanceForPopularity(0.2)).toBeLessThan(5);
  });
});

describe('route', () => {
  it('maps distance to where you ended up', () => {
    expect(landmarkAt(0).name).toBe('Humber Bay');
    expect(landmarkAt(2.7).name).toBe('Ontario Place');
    expect(landmarkAt(5.4).name).toBe('Fort York');
    expect(landmarkAt(6.9).name).toBe('Rogers Centre');
    expect(landmarkAt(7.6).name).toBe('CN Tower');
    expect(landmarkAt(ROUTE_KM).name).toBe('CN Tower');
  });

  it('keeps landmarks in order and inside the route', () => {
    for (let i = 1; i < LANDMARKS.length; i++) expect(LANDMARKS[i]!.km).toBeGreaterThan(LANDMARKS[i - 1]!.km);
    expect(LANDMARKS.at(-1)!.km).toBeLessThan(ROUTE_KM);
    expect(clampToRoute(11)).toBe(ROUTE_KM);
    expect(clampToRoute(-1)).toBe(0);
  });
});
