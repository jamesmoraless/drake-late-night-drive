/** Flat, axis-aligned collision for the walkaround. No three.js here, so it can be unit-tested. */

export interface Collider {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** An open door: still in the list, but walked through. */
  off?: boolean;
  /** Marks a door, which can be opened. */
  door?: boolean;
  /** Bottom and top of the obstacle. Left out, it blocks at every height. */
  y0?: number;
  y1?: number;
}

/** True when a circle of radius r at (x, z) touches the box. Corners are treated as square. */
export function touches(c: Collider, x: number, z: number, r: number, feet = 0): boolean {
  if (c.off || (c.y0 ?? -Infinity) >= feet + 1.2 || (c.y1 ?? Infinity) <= feet + 0.3) return false;
  return x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r;
}

/**
 * Moves a circle by (dx, dz), sliding along anything it hits. Each axis is
 * resolved on its own, so walking into a wall at an angle carries you along it.
 */
export function slide(x: number, z: number, dx: number, dz: number, r: number, colliders: readonly Collider[], feet = 0): { x: number; z: number } {
  // Long moves are taken in short steps so a thin wall cannot be jumped in one frame.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (r * 0.5)));
  let px = x;
  let pz = z;
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps;
    const sz = dz / steps;
    let nx = px + sx;
    if (sx !== 0) {
      for (const c of colliders) {
        if (touches(c, nx, pz, r, feet)) nx = sx > 0 ? Math.min(nx, c.x0 - r) : Math.max(nx, c.x1 + r);
      }
    }
    let nz = pz + sz;
    if (sz !== 0) {
      for (const c of colliders) {
        if (touches(c, nx, nz, r, feet)) nz = sz > 0 ? Math.min(nz, c.z0 - r) : Math.max(nz, c.z1 + r);
      }
    }
    px = nx;
    pz = nz;
  }
  return { x: px, z: pz };
}

export interface Zone {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  floor?: number;
}

/** A staircase: inside the rectangle, height runs from yLow at zLow to yHigh at zHigh. */
export interface Ramp {
  x0: number;
  x1: number;
  zLow: number;
  zHigh: number;
  yLow: number;
  yHigh: number;
}

/** The height of the floor under a walker who is currently at height y. */
export function heightAt(x: number, z: number, y: number, ramps: readonly Ramp[], levels: readonly number[]): number {
  for (const ramp of ramps) {
    const t = (z - ramp.zLow) / (ramp.zHigh - ramp.zLow);
    if (x < ramp.x0 || x > ramp.x1 || t < 0 || t > 1) continue;
    const onRamp = ramp.yLow + (ramp.yHigh - ramp.yLow) * t;
    if (Math.abs(onRamp - y) < 1.4) return onRamp;
  }
  let best = levels[0] ?? 0;
  for (const level of levels) if (Math.abs(level - y) < Math.abs(best - y)) best = level;
  return best;
}

/** The first zone containing the point, or null. Zones with a `floor` only match near that height. */
export function zoneAt<T extends Zone>(zones: readonly T[], x: number, z: number, y = 0): T | null {
  for (const zone of zones) {
    if (zone.floor !== undefined && Math.abs(zone.floor - y) > 2.3) continue;
    if (x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1) return zone;
  }
  return null;
}
