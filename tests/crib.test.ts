import { describe, expect, it } from 'vitest';
import { slide, touches, zoneAt, type Collider } from '../src/crib/collide';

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
});
