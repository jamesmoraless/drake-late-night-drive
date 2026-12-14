import { describe, expect, it } from 'vitest';
import { heightAt, slide, touches, zoneAt, type Collider } from '../src/crib/collide';

const wall: Collider = { x0: -5, x1: 5, z0: -0.15, z1: 0.15 };

describe('walking around the house', () => {
  it('stops at a wall and slides along it', () => {
    const next = slide(0, 1, 0.2, -1, 0.4, [wall]);
    expect(next.z).toBeCloseTo(0.55);
    expect(next.x).toBeCloseTo(0.2);
  });

  it('stops from either side and on both axes', () => {
    expect(slide(0, -1, 0, 1, 0.4, [wall]).z).toBeCloseTo(-0.55);
    const post: Collider = { x0: 2, x1: 3, z0: -1, z1: 1 };
    expect(slide(1, 0, 1, 0, 0.4, [post]).x).toBeCloseTo(1.6);
    expect(slide(4, 0, -1, 0, 0.4, [post]).x).toBeCloseTo(3.4);
  });

  it('walks through an open door and not a closed one', () => {
    const door: Collider = { x0: -0.7, x1: 0.7, z0: -0.15, z1: 0.15 };
    expect(slide(0, 1, 0, -2, 0.4, [door]).z).toBeCloseTo(0.55);
    door.off = true;
    expect(slide(0, 1, 0, -2, 0.4, [door]).z).toBeCloseTo(-1);
    expect(touches(door, 0, 0, 0.4)).toBe(false);
  });

  it('moves freely when nothing is in the way', () => {
    const next = slide(10, 10, 0.5, -0.5, 0.4, [wall]);
    expect(next.x).toBeCloseTo(10.5);
    expect(next.z).toBeCloseTo(9.5);
  });

  it('finds the room a point is in, earlier rooms first', () => {
    const zones = [
      { id: 'studio', x0: -22, x1: -9, z0: -10, z1: 0 },
      { id: 'pool', x0: -15, x1: 15, z0: -30, z1: -6 },
    ];
    expect(zoneAt(zones, -12, -8)?.id).toBe('studio');
    expect(zoneAt(zones, 0, -20)?.id).toBe('pool');
    expect(zoneAt(zones, 40, 40)).toBeNull();
  });

  it('only bumps into things at its own height', () => {
    const upstairsWall: Collider = { x0: -5, x1: 5, z0: -0.15, z1: 0.15, y0: 4.7, y1: 8 };
    expect(slide(0, 1, 0, -2, 0.4, [upstairsWall], 0).z).toBeCloseTo(-1);
    expect(slide(0, 1, 0, -2, 0.4, [upstairsWall], 4.7).z).toBeCloseTo(0.55);
  });

  it('climbs stairs and stays on the floor it reached', () => {
    const ramps = [{ x0: -1, x1: 1, zLow: 10, zHigh: 3, yLow: 0, yHigh: 4.7 }];
    const levels = [-4.4, 0, 4.7];
    expect(heightAt(0, 10, 0, ramps, levels)).toBeCloseTo(0);
    expect(heightAt(0, 6.5, 2.2, ramps, levels)).toBeCloseTo(2.35);
    expect(heightAt(0, 3, 4.5, ramps, levels)).toBeCloseTo(4.7);
    // Under the stairs on the ground floor, or beside them, nothing lifts you.
    expect(heightAt(0, 4, 0, ramps, levels)).toBe(0);
    expect(heightAt(5, 6, 4.7, ramps, levels)).toBe(4.7);
    expect(heightAt(5, 6, -4.4, ramps, levels)).toBe(-4.4);
  });

  it('tells the floors apart when picking a room', () => {
    const zones = [
      { id: 'kitchen', x0: -22, x1: -9, z0: 0, z1: 10, floor: 0 },
      { id: 'office', x0: -22, x1: -9, z0: 0, z1: 10, floor: 4.7 },
    ];
    expect(zoneAt(zones, -15, 5, 0)?.id).toBe('kitchen');
    expect(zoneAt(zones, -15, 5, 4.7)?.id).toBe('office');
  });
});
