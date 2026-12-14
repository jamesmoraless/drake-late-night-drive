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
}

/** True when a circle of radius r at (x, z) touches the box. Corners are treated as square. */
export function touches(c: Collider, x: number, z: number, r: number): boolean {
  return !c.off && x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r;
}

/**
 * Moves a circle by (dx, dz), sliding along anything it hits. Each axis is
 * resolved on its own, so walking into a wall at an angle carries you along it.
 */
export function slide(x: number, z: number, dx: number, dz: number, r: number, colliders: readonly Collider[]): { x: number; z: number } {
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
        if (touches(c, nx, pz, r)) nx = sx > 0 ? Math.min(nx, c.x0 - r) : Math.max(nx, c.x1 + r);
      }
    }
    let nz = pz + sz;
    if (sz !== 0) {
      for (const c of colliders) {
        if (touches(c, nx, nz, r)) nz = sz > 0 ? Math.min(nz, c.z0 - r) : Math.max(nz, c.z1 + r);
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
}

/** The first zone containing the point, or null. */
export function zoneAt<T extends Zone>(zones: readonly T[], x: number, z: number): T | null {
  for (const zone of zones) {
    if (x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1) return zone;
  }
  return null;
}
