import { describe, expect, it } from 'vitest';
import {
  MAX_KM_PER_PROMPT,
  REAL_COUNT_THRESHOLD,
  blendPopularity,
  distanceForPopularity,
  popularityPercent,
  rarityFromPopularity,
  tierFor,
} from '../shared/rarity';
import { LANDMARKS, ROUTE_KM, clampToRoute, landmarkAt } from '../shared/route';

describe('rarity blend', () => {
  it('uses only the model baseline when nobody has answered yet', () => {
    expect(blendPopularity({ count: 0, total: 0, baselineObviousness: 40 })).toBeCloseTo(0.4);
  });

  it('leans on the baseline for the first driver of the day', () => {
    // The real share is 1/1 = 100%, which would be nonsense on its own.
    const p = blendPopularity({ count: 1, total: 1, baselineObviousness: 3 });
    expect(p).toBeCloseTo((1 / 30) * 1 + (29 / 30) * 0.03, 6);
    expect(p).toBeLessThan(0.07);
  });

  it('is an even mix halfway to the threshold', () => {
    const p = blendPopularity({ count: 3, total: REAL_COUNT_THRESHOLD / 2, baselineObviousness: 60 });
    expect(p).toBeCloseTo(0.5 * (3 / 15) + 0.5 * 0.6, 6);
  });

  it('lets real counts take over completely at 30+ answers', () => {
    expect(blendPopularity({ count: 6, total: 30, baselineObviousness: 90 })).toBeCloseTo(0.2, 6);
    expect(blendPopularity({ count: 1, total: 200, baselineObviousness: 90 })).toBeCloseTo(0.005, 6);
    expect(blendPopularity({ count: 150, total: 200, baselineObviousness: 0 })).toBeCloseTo(0.75, 6);
  });

  it('moves smoothly from baseline to real share as answers come in', () => {
    let previous = blendPopularity({ count: 0, total: 0, baselineObviousness: 80 });
    for (let total = 1; total <= 40; total++) {
      const p = blendPopularity({ count: Math.round(total * 0.1), total, baselineObviousness: 80 });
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
    expect(distanceForPopularity(0.6)).toBeGreaterThanOrEqual(0.15);
    expect(distanceForPopularity(0.6)).toBeLessThanOrEqual(0.25);
    expect(distanceForPopularity(1)).toBeCloseTo(0.15, 2);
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
    expect(5 * distanceForPopularity(0.6)).toBeLessThan(1);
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

  it('never shows 0% for an answer somebody gave', () => {
    expect(popularityPercent(0.001)).toBe(1);
    expect(popularityPercent(0.124)).toBe(12);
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
