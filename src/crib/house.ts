/**
 * The house: a low-poly impression of a very large Toronto mansion, drawn from
 * what has been shown in public (magazine photos, videos). It is a parody set,
 * not a floor plan: the rooms are real, the layout is invented, and everything
 * sits on one floor so it can be walked.
 */
import * as THREE from 'three';
import { mulberry32 } from '../../shared/daily';
import { CARS, DEFAULT_CAR_ID } from '../../shared/garage';
import { buildCar } from '../world/car';
import { buildFigure } from '../world/figure';
import { flat } from '../world/materials';
import { FOG_COLOR, glowTexture, skyTexture } from '../world/textures';
import type { Collider, Ramp, Zone } from './collide';
import { touches } from './collide';
import type { Sfx } from './sfx';
import { checkerTexture, courtTexture, harlequinTexture, labelTexture, plankTexture, poolTexture, type LabelOptions } from './tex';

export interface Thing {
  id: string;
  x: number;
  y: number;
  z: number;
  reach: number;
  label: () => string;
  /** Does the thing, and returns a line to show. */
  use: () => string;
  /** Things sharing an egg name count as one find. */
  egg?: string;
}

export interface RoomZone extends Zone {
  floor: number;
  id: string;
  name: string;
  track: { id: string; title: string } | null;
  /** Colour and strength of the light in this room. */
  light: number;
  level: number;
}

export interface House {
  scene: THREE.Scene;
  colliders: Collider[];
  things: Thing[];
  zones: RoomZone[];
  ramps: Ramp[];
  /** Floor heights: basement, ground, upstairs. */
  levels: number[];
  eggs: string[];
  spawn: { x: number; z: number; yaw: number };
  onHat: (worn: boolean) => void;
  update(time: number, dt: number, x: number, z: number): void;
}

const T = 0.3;
const H = 4.4;
const TALL = 8;
/** Upstairs floor height: the top of the ground-floor ceiling slab. */
const UPPER = H + 0.3;
const UPPER_H = TALL - UPPER;
const BASEMENT = -4.4;
const BASEMENT_H = 3.9;

const TRACKS = {
  feelings: { id: '2G7V7zsVDxg1yRsu7Ew9RJ', title: 'In My Feelings' },
  bottom: { id: '3dgQqOiQ9fCKVhNOedd2lf', title: 'Started From the Bottom' },
  toosie: { id: '466cKvZn1j45IpxDdYZqdA', title: 'Toosie Slide' },
  dance: { id: '1zi7xx7UVEFkmKfv06H8x0', title: 'One Dance' },
  nice: { id: '3CA9pLiwRIGtUBiMjbZmRw', title: 'Nice For What' },
  headlines: { id: '6LxSe8YmdPxy095Ux6znaQ', title: 'Headlines' },
  jimmy: { id: '3F5CgOj3wFlRv51JsHbxhe', title: 'Jimmy Cooks' },
  plan: { id: '6DCZcSspjsKoFjzjrWoCdn', title: "God's Plan" },
  marvins: { id: '047fCsbO4NdmwCBn8pcUXl', title: 'Marvins Room' },
  bling: { id: '0wwPcA6wtMf6HUMpIRdeP7', title: 'Hotline Bling' },
  flex: { id: '1bDbXMyjaUIooNwFE9wn0N', title: 'Rich Flex' },
  passion: { id: '5mCPDVBb16L4XQwDdbRUpz', title: 'Passionfruit' },
  controlla: { id: '3O8NlPh2LByMU9lSRSHedm', title: 'Controlla' },
  hold: { id: '6jdOi5U5LBzQrc4c1VT983', title: "Hold On, We're Going Home" },
  grave: { id: '5ry2OE6R2zPQFDO85XkgRb', title: 'Money In The Grave' },
  energy: { id: '79XrkTOfV1AqySNjVlygpW', title: 'Energy' },
  care: { id: '4wTMBYRE6xVTIUQ6fEudsJ', title: 'Take Care' },
  nonstop: { id: '0TlLq3lA83rQOYtrqBqSct', title: 'Nonstop' },
  best: { id: '3QLjDkgLh9AOEHlhQtDuhs', title: 'Best I Ever Had' },
} as const;

export function buildHouse(sfx: Sfx, parkedCarId: string | null): House {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 30, 130);
  const colliders: Collider[] = [];
  const things: Thing[] = [];
  const zones: RoomZone[] = [];
  const tickers: ((time: number, dt: number) => void)[] = [];
  const player = { x: 0, z: 0 };
  const sprite = glowTexture();
  const house: House = {
    scene,
    colliders,
    things,
    zones,
    ramps: [],
    levels: [BASEMENT, 0, UPPER],
    eggs: [],
    spawn: { x: 0, z: 36.5, yaw: 0 },
    onHat: () => {},
    update(time, dt, x, z) {
      player.x = x;
      player.z = z;
      for (const tick of tickers) tick(time, dt);
    },
  };

  // --- Small builders --------------------------------------------------------
  const cache = new Map<string, THREE.MeshLambertMaterial>();
  const mat = (color: number, emissive = 0x000000): THREE.MeshLambertMaterial => {
    const key = `${color}:${emissive}`;
    let found = cache.get(key);
    if (!found) {
      found = flat(color, { emissive });
      cache.set(key, found);
    }
    return found;
  };
  const textured = (map: THREE.Texture, rx: number, rz: number, emissive = 0x000000) => {
    const copy = map.clone();
    copy.repeat.set(rx, rz);
    copy.needsUpdate = true;
    return flat(0xffffff, { map: copy, emissive });
  };
  type Parent = THREE.Object3D;
  // Where new pieces go: the scene, or a group lifted to another floor's height.
  let stage: Parent = scene;
  let baseY = 0;
  const onFloor = (y: number, build: () => void) => {
    const group = new THREE.Group();
    group.position.y = y;
    scene.add(group);
    stage = group;
    baseY = y;
    build();
    stage = scene;
    baseY = 0;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: Parent = stage) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const cyl = (rt: number, rb: number, h: number, seg: number, material: THREE.Material, x: number, y: number, z: number, parent: Parent = stage) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  /** y0 and y1 are measured from the current floor. */
  const solid = (x0: number, x1: number, z0: number, z1: number, y0 = -0.3, y1 = 3.6): Collider => {
    const c: Collider = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0: baseY + y0, y1: baseY + y1 };
    colliders.push(c);
    return c;
  };
  /** A box that also blocks the way. y is the centre, like `box`. */
  const block = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    return box(w, h, d, material, x, y, z);
  };
  const lamp = (x: number, y: number, z: number, color: number, size = 2.4, parent: Parent = stage) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.set(size, size, 1);
    s.position.set(x, y, z);
    parent.add(s);
    return s;
  };
  /** A flat sign. `face` is the direction it looks: 'n' is -z, 's' is +z, 'e' is +x, 'w' is -x, 'up' lies on the floor. */
  const sign = (lines: string[], w: number, h: number, x: number, y: number, z: number, face: 'n' | 's' | 'e' | 'w' | 'up', options: LabelOptions = {}, parent: Parent = stage) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: labelTexture(lines, options) }));
    mesh.position.set(x, y, z);
    if (face === 'n') mesh.rotation.y = Math.PI;
    if (face === 'e') mesh.rotation.y = Math.PI / 2;
    if (face === 'w') mesh.rotation.y = -Math.PI / 2;
    if (face === 'up') mesh.rotation.x = -Math.PI / 2;
    parent.add(mesh);
    return mesh;
  };
  const thing = (id: string, x: number, y: number, z: number, label: string | (() => string), use: () => string, egg?: string, reach = 2.6): Thing => {
    const item: Thing = { id, x, y: y + baseY, z, reach, label: typeof label === 'string' ? () => label : label, use, egg };
    things.push(item);
    if (egg && !house.eggs.includes(egg)) house.eggs.push(egg);
    return item;
  };
  const look = (id: string, x: number, y: number, z: number, label: string, line: string, reach = 2.6) =>
    thing(id, x, y, z, label, () => line, id, reach);

  // --- Walls, rooms and doors --------------------------------------------------
  const stone = mat(0xb9ae96, 0x1c1912);
  type Axis = 'x' | 'z';
  interface Gap {
    c: number;
    w: number;
    h?: number;
    /** Height of the sill, for an opening on the floor above. */
    base?: number;
  }
  /** A wall along the x axis at z = at (axis 'x'), or along z at x = at (axis 'z'), with door gaps. */
  const wall = (axis: Axis, at: number, from: number, to: number, height: number, gaps: Gap[] = [], material: THREE.Material = stone) => {
    const piece = (a: number, b: number, y0: number, y1: number, blocks: boolean) => {
      if (b - a < 0.02 || y1 - y0 < 0.02) return;
      const mid = (a + b) / 2;
      if (axis === 'x') {
        box(b - a, y1 - y0, T, material, mid, (y0 + y1) / 2, at);
        if (blocks) solid(a, b, at - T / 2, at + T / 2, y0, y1);
      } else {
        box(T, y1 - y0, b - a, material, at, (y0 + y1) / 2, mid);
        if (blocks) solid(at - T / 2, at + T / 2, a, b, y0, y1);
      }
    };
    let cursor = from;
    for (const gap of [...gaps].sort((p, q) => p.c - q.c)) {
      const sill = gap.base ?? 0;
      piece(cursor, gap.c - gap.w / 2, 0, height, true);
      piece(gap.c - gap.w / 2, gap.c + gap.w / 2, 0, sill, true);
      piece(gap.c - gap.w / 2, gap.c + gap.w / 2, sill + (gap.h ?? 2.5), height, true);
      cursor = gap.c + gap.w / 2;
    }
    piece(cursor, to, 0, height, true);
  };

  // --- Roofs and facade trim: a chateau outline of slate mansards and round dormers -----
  const slate = mat(0x3f4450, 0x0a0b0e);
  const paneGlow = mat(0xffc878, 0xc88a30);
  const mansard = (x0: number, x1: number, z0: number, z1: number, base: number, rise = 2.4) => {
    const w = x1 - x0 + 0.5;
    const d = z1 - z0 + 0.5;
    const inset = Math.min(1.3, w / 4, d / 4);
    const geometry = new THREE.BoxGeometry(w, rise, d);
    const at = geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) > 0) {
        at.setX(i, at.getX(i) - Math.sign(at.getX(i)) * inset);
        at.setZ(i, at.getZ(i) - Math.sign(at.getZ(i)) * inset);
      }
    }
    geometry.computeVertexNormals();
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const roof = new THREE.Mesh(geometry, slate);
    roof.position.set(cx, base + 0.3 + rise / 2, cz);
    stage.add(roof);
    box(w + 0.3, 0.25, d + 0.3, stone, cx, base + 0.3, cz);
    // Dormers with round windows on the faces seen from the forecourt and the pool.
    const count = Math.max(1, Math.floor((w - 2) / 4));
    for (const side of [1, -1] as const) {
      for (let i = 0; i < count; i++) {
        const x = cx + (i - (count - 1) / 2) * 4;
        const z = cz + side * (d / 2 - inset * 0.55);
        box(1, 1.1, 0.9, stone, x, base + 0.3 + rise * 0.5, z);
        const pane = cyl(0.3, 0.3, 0.1, 10, paneGlow, x, base + 0.3 + rise * 0.55, z + side * 0.46);
        pane.rotation.x = Math.PI / 2;
      }
    }
  };
  /** A framed window on a wall that faces +z (south) or -z (north). */
  const facadeWindow = (x: number, y: number, z: number, w: number, h: number, side: 1 | -1 = 1) => {
    box(w + 0.3, h + 0.3, 0.12, stone, x, y, z + side * 0.04);
    box(w, h, 0.12, paneGlow, x, y, z + side * 0.08);
    box(0.06, h, 0.14, mat(0x2a2622), x, y, z + side * 0.1);
    box(w, 0.06, 0.14, mat(0x2a2622), x, y, z + side * 0.1);
  };

  /** The rectangles left when a hole is cut out of a larger rectangle. */
  const around = (x0: number, x1: number, z0: number, z1: number, hole?: Zone): [number, number, number, number][] => {
    if (!hole) return [[x0, x1, z0, z1]];
    const parts: [number, number, number, number][] = [
      [x0, x1, z0, hole.z0],
      [x0, x1, hole.z1, z1],
      [x0, hole.x0, hole.z0, hole.z1],
      [hole.x1, x1, hole.z0, hole.z1],
    ];
    return parts.filter(([a, b, c, d]) => b - a > 0.01 && d - c > 0.01);
  };
  const STAIRWELL: Zone = { x0: 3.25, x1: 4.85, z0: 11.6, z1: 18.6 };

  let floorLift = 0.02;
  const floor = (x0: number, x1: number, z0: number, z1: number, material: THREE.Material, y = (floorLift += 0.002)) => {
    const geometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    stage.add(mesh);
    return mesh;
  };
  const zone = (id: string, name: string, x0: number, x1: number, z0: number, z1: number, track: RoomZone['track'], light: number, level: number) => {
    zones.push({ id, name, x0, x1, z0, z1, track, light, level, floor: baseY });
  };
  /** An indoor room: zone, floor and a ceiling slab that doubles as the roof. */
  const room = (
    id: string,
    name: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    height: number,
    floorMaterial: THREE.Material,
    track: RoomZone['track'],
    light: number,
    level: number,
    extra: { ceiling?: number; roof?: boolean; floorHole?: Zone; ceilingHole?: Zone } = {},
  ) => {
    const { ceiling = 0x2a2622, roof = true } = extra;
    zone(id, name, x0, x1, z0, z1, track, light, level);
    for (const [a, b, c, d] of around(x0, x1, z0, z1, extra.floorHole)) floor(a, b, c, d, floorMaterial);
    // Edges stop inside the walls, so a low ceiling never pokes into a taller room next door.
    for (const [a, b, c, d] of around(x0 - 0.05, x1 + 0.05, z0 - 0.05, z1 + 0.05, extra.ceilingHole))
      box(b - a, 0.3, d - c, mat(ceiling, 0x0a0908), (a + b) / 2, height + 0.15, (c + d) / 2);
    if (roof) mansard(x0, x1, z0, z1, height);
  };

  interface DoorOptions {
    h?: number;
    kind?: 'swing' | 'double' | 'roller' | 'slide';
    color?: number;
    glass?: boolean;
    /** Sideways offset of a sliding panel from the wall line. */
    offset?: number;
    depth?: number;
    dress?: (panel: THREE.Group, w: number, h: number) => void;
    egg?: string;
    line?: string;
  }
  const door = (id: string, name: string, axis: Axis, at: number, c: number, w: number, options: DoorOptions = {}) => {
    const { h = 2.5, kind = 'swing', color = 0x2a1c14, glass = false, offset = 0, depth = 0.1 } = options;
    const root = new THREE.Group();
    if (axis === 'x') root.position.set(c, 0, at);
    else {
      root.position.set(at, 0, c);
      root.rotation.y = -Math.PI / 2;
    }
    stage.add(root);
    const material = glass
      ? new THREE.MeshLambertMaterial({ color: 0x9fc4d8, emissive: 0x10202a, transparent: true, opacity: 0.35, flatShading: true })
      : mat(color, 0x0a0705);
    const leaves: THREE.Group[] = [];
    const leaf = (hinge: number, width: number, dir: 1 | -1) => {
      const pivot = new THREE.Group();
      pivot.position.set(hinge, 0, offset);
      const panel = new THREE.Group();
      panel.position.set((dir * width) / 2, h / 2, 0);
      box(width - 0.04, h - 0.04, depth, material, 0, 0, 0, panel);
      if (!options.dress && kind !== 'roller') box(0.06, 0.18, depth + 0.1, mat(0xc9a348, 0x3a2c08), dir * (width / 2 - 0.16), -0.15, 0, panel);
      options.dress?.(panel, width, h);
      pivot.add(panel);
      root.add(pivot);
      leaves.push(pivot);
      return panel;
    };
    const panels: THREE.Group[] = [];
    if (kind === 'double') {
      panels.push(leaf(-w / 2, w / 2, 1), leaf(w / 2, w / 2, -1));
    } else {
      panels.push(leaf(-w / 2, w, 1));
    }
    const collider = axis === 'x' ? solid(c - w / 2, c + w / 2, at - T / 2, at + T / 2) : solid(at - T / 2, at + T / 2, c - w / 2, c + w / 2);
    collider.door = true;
    let open = false;
    let p = 0;
    tickers.push((_time, dt) => {
      const target = open ? 1 : 0;
      if (Math.abs(target - p) < 0.0005) return;
      p += (target - p) * Math.min(1, dt * 5);
      if (kind === 'swing') leaves[0]!.rotation.y = p * 1.75;
      else if (kind === 'double') {
        leaves[0]!.rotation.y = p * 1.6;
        leaves[1]!.rotation.y = -p * 1.6;
      } else if (kind === 'roller') {
        const s = 1 - p * 0.93;
        panels[0]!.scale.y = s;
        panels[0]!.position.y = h - (h * s) / 2;
      } else leaves[0]!.position.x = -w / 2 + p * (w + 0.1);
    });
    const tx = axis === 'x' ? c : at;
    const tz = axis === 'x' ? at : c;
    thing(
      id,
      tx,
      1.3,
      tz,
      () => (kind === 'slide' ? (open ? 'Slide the bookshelf back' : name) : `${open ? 'Close' : 'Open'} ${name}`),
      () => {
        if (open && touches({ ...collider, off: false }, player.x, player.z, 0.45)) return 'You are standing in the doorway.';
        open = !open;
        collider.off = open;
        if (kind === 'roller') sfx.drawer();
        else sfx.door();
        return open ? (options.line ?? '') : '';
      },
      options.egg,
      Math.max(2.4, w * 0.6),
    );
  };

  // --- Sky and ground -------------------------------------------------------------
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(400, 16, 12),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -10;
  scene.add(dome);
  const starPositions: number[] = [];
  const rand = mulberry32(66);
  for (let i = 0; i < 260; i++) {
    const theta = rand() * Math.PI * 2;
    const up = 0.12 + rand() * 0.85;
    const r = 380 * Math.sqrt(1 - up * up);
    starPositions.push(Math.cos(theta) * r, 380 * up, Math.sin(theta) * r);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xcfd6ff, size: 1.6, sizeAttenuation: false, fog: false })));
  for (const [a, b, c, d] of around(-150, 150, -150, 150, STAIRWELL)) floor(a, b, c, d, mat(0x0e1712), -0.03);

  // --- Structure --------------------------------------------------------------------
  const marble = checkerTexture('#15141a', '#2a2830');
  const wood = plankTexture('#3a2a1e', '#22170f');
  const carpet = plankTexture('#2b2733', '#262230');
  const paving = checkerTexture('#35353f', '#3d3d48');

  // Front.
  wall('x', 22, -5, 5, TALL, [{ c: 0, w: 2.4, h: 3 }]);
  wall('x', 26, 5, 31, H, [{ c: 18, w: 12, h: 3.2 }]);
  wall('z', 5, 22, 26, H);
  wall('z', -5, 10, 22, TALL, [{ c: 20.3, w: 1.4 }, { c: 11.3, w: 1.4, base: UPPER, h: 2.4 }]);
  // West pavilion, matching the garage wing across the court.
  wall('x', 26, -22, -5, H);
  wall('z', -22, 10, 26, H);
  wall('z', -5, 22, 26, H);
  wall('z', 5, 10, 22, TALL, [{ c: 20.3, w: 1.4 }]);
  // Great room.
  wall('x', 10, -9, 9, TALL, [{ c: 0, w: 10, h: 7 }]);
  wall('z', -9, -6, 10, TALL, [{ c: 5, w: 1.4 }, { c: -3, w: 1.4 }, { c: -5, w: 1.2, base: UPPER, h: 2.4 }]);
  wall('z', -9, -10, -6, H);
  wall('z', 9, -6, 10, TALL, [{ c: 6, w: 1.4 }, { c: -2, w: 1.4 }, { c: -5, w: 1.2, base: UPPER, h: 2.4 }]);
  wall('z', 9, -10, -6, H);
  wall('x', -6, -9, 9, TALL, [{ c: 0, w: 3, h: 2.8 }]);
  // West wing: kitchen, studio, vault, court.
  wall('x', 10, -22, -9, H);
  wall('x', 0, -22, -9, H);
  wall('z', -22, -10, 10, TALL, [{ c: 5, w: 1.6 }]);
  wall('x', -10, -22, -9, H, [{ c: -18.5, w: 1.6, h: 2.6 }], mat(0x2a2430, 0x0c0a10));
  wall('z', -22, -15, -10, 3.2);
  wall('z', -15, -15, -10, 3.2);
  wall('x', -15, -22, -15, 3.2);
  wall('x', 9, -52, -22, TALL);
  wall('x', -9, -52, -22, TALL);
  wall('z', -52, -9, 9, TALL);
  // East wing: awards, bedroom, closet, garage.
  wall('x', 10, 9, 31, H);
  wall('x', 2, 9, 24, H);
  wall('z', 20, 2, 10, H);
  wall('x', -10, 9, 24, H);
  wall('x', -10, 24, 32, 6.5);
  wall('z', 24, -10, 2, 6.5, [{ c: -4, w: 1.4 }]);
  wall('z', 32, -10, 2, 6.5);
  wall('x', 2, 24, 32, 6.5);
  wall('z', 31, 10, 26, H);

  room('foyer', 'Front Hall', -5, 5, 10, 22, TALL, textured(marble, 5, 6, 0x08080a), TRACKS.bottom, 0xffd9a0, 1, { floorHole: STAIRWELL });
  room('great', 'Great Room', -9, 9, -6, 10, TALL, textured(wood, 9, 8, 0x0a0705), TRACKS.toosie, 0xffcf90, 1.05);
  room('kitchen', 'Kitchen', -22, -9, 0, 10, H, textured(marble, 6.5, 5, 0x08080a), TRACKS.dance, 0xfff0d8, 1.1, { roof: false });
  room('studio', 'Studio', -22, -9, -10, 0, H, textured(carpet, 6, 5, 0x07060a), TRACKS.headlines, 0xb48cff, 0.85, { ceiling: 0x18141f, roof: false });
  room('vault', 'The Vault', -22, -15, -15, -10, 3.2, mat(0x1c1e24, 0x060708), TRACKS.jimmy, 0x7dffb0, 0.8, { ceiling: 0x14161a });
  zone('court', 'The Court', -52, -22, -9, 9, TRACKS.nice, 0xfff6e6, 1.35);
  box(30.1, 0.3, 18.1, mat(0x23252c, 0x08090b), -37, TALL + 0.15, 0);
  mansard(-52, -22, -9, 9, TALL);
  room('awards', 'Awards Room', 9, 20, 2, 10, H, textured(marble, 5.5, 4, 0x08080a), TRACKS.plan, 0xffe2a0, 1.1, { roof: false });
  room('bedroom', 'Bedroom', 9, 24, -10, 2, H, textured(carpet, 7, 6, 0x08070a), TRACKS.marvins, 0xffb48a, 0.85, { roof: false });
  room('closet', 'The Closet', 24, 32, -10, 2, 6.5, textured(wood, 4, 6, 0x0a0705), TRACKS.bling, 0xffe6c4, 1.15);
  room('cinema', 'Screening Room', -22, -5, 10, 26, H, textured(carpet, 8, 8, 0x08070a), TRACKS.controlla, 0xc8a0ff, 0.8, { ceiling: 0x18141f, roof: false });
  room('garage', 'Garage', 5, 31, 10, 26, H, textured(checkerTexture('#2b2d33', '#33353c'), 13, 8, 0x08080a), TRACKS.flex, 0xdfe8ff, 1.15, { ceiling: 0x1c1d22 });
  zone('pool', 'The Pool', -15, 15, -30, -6, TRACKS.passion, 0x7fd8ff, 0.9);
  zone('forecourt', 'Forecourt', -22, 31, 10, 41, TRACKS.feelings, 0xffb070, 0.8);

  door('front', 'the front door', 'x', 22, 0, 2.4, { h: 3, kind: 'double', color: 0x1b1512 });
  door('garage-door', 'the garage door', 'x', 26, 18, 12, { h: 3.2, kind: 'roller', color: 0x3b3d45 });
  door('garage-side', 'the garage', 'z', 5, 20.3, 1.4);
  door('cinema-door', 'the screening room', 'z', -5, 20.3, 1.4, { color: 0x1d1826 });
  door('kitchen-door', 'the kitchen', 'z', -9, 5, 1.4);
  door('studio-door', 'the studio', 'z', -9, -3, 1.4, { color: 0x1d1826 });
  door('awards-door', 'the awards room', 'z', 9, 6, 1.4);
  door('bedroom-door', 'the bedroom', 'z', 9, -2, 1.4);
  door('pool-door', 'the pool doors', 'x', -6, 0, 3, { h: 2.8, kind: 'double', glass: true });
  door('court-door', 'the court', 'z', -22, 5, 1.6);
  door('closet-door', 'the closet', 'z', 24, -4, 1.4, { color: 0x3a2a1e });
  const bookColors = [0x7a2f2a, 0x2f4a7a, 0x3d6b45, 0xb08a3a, 0x5a3a6b, 0x8a5a2a];
  const shelfOfBooks = (panel: THREE.Group, w: number, h: number, odd: boolean) => {
    box(w, h, 0.4, mat(0x241a14, 0x080504), 0, 0, 0, panel);
    for (let row = 0; row < 4; row++) {
      const y = -h / 2 + 0.35 + row * 0.6;
      box(w - 0.1, 0.05, 0.42, mat(0x3a2a1e), 0, y - 0.22, 0.02, panel);
      for (let i = 0; i < 7; i++) {
        const isOdd = odd && row === 2 && i === 3;
        box(0.14, 0.4, 0.3, mat(isOdd ? 0xf0a13a : bookColors[(i + row * 2) % bookColors.length]!, isOdd ? 0x6a3c06 : 0), -w / 2 + 0.2 + i * 0.2, y, 0.08, panel);
      }
    }
  };
  door('bookshelf', 'Pull the odd book out', 'x', -10, -18.5, 1.6, {
    h: 2.6,
    kind: 'slide',
    offset: 0.32,
    dress: (panel, w, h) => shelfOfBooks(panel, w, h, true),
    egg: 'vault',
    line: 'The bookshelf slides away. Of course there is a vault.',
  });
  for (const x of [-20.6, -16.4]) {
    const fixed = new THREE.Group();
    fixed.position.set(x, 1.3, -9.68);
    shelfOfBooks(fixed, 1.6, 2.6, false);
    scene.add(fixed);
  }

  // Facade: tall windows, a columned porch with a pediment, and round steps.
  for (const x of [-3.6, 3.6]) facadeWindow(x, 3.2, 22.15, 1.1, 3.6);
  for (const x of [-3.6, 0, 3.6]) facadeWindow(x, 6.6, 22.15, 1.1, 1.5);
  for (const x of [-19, -15.5, -12, -8.5]) facadeWindow(x, 2.1, 26.15, 1.5, 2.4);
  for (const x of [7.4, 9.9, 26.1, 28.6]) facadeWindow(x, 2.1, 26.15, 1.3, 2.4);
  for (const x of [-9, 9]) facadeWindow(x * 0.78, 6, -6.15, 1.6, 2.2, -1);
  for (const x of [-2.2, 2.2]) {
    block(0.5, 0.3, 0.5, stone, x, 0.15, 23.3);
    cyl(0.2, 0.24, 4.3, 8, stone, x, 2.45, 23.3);
    box(0.5, 0.2, 0.5, stone, x, 4.7, 23.3);
  }
  box(5.6, 0.5, 1.5, stone, 0, 5.05, 22.85);
  const gable = new THREE.Shape();
  gable.moveTo(-3, 0);
  gable.lineTo(3, 0);
  gable.lineTo(0, 1.5);
  gable.closePath();
  const pediment = new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: 1.5, bevelEnabled: false }), stone);
  pediment.position.set(0, 5.3, 22.1);
  scene.add(pediment);
  for (const [r, h] of [
    [2.5, 0.06],
    [1.95, 0.12],
  ] as const) {
    const stepGeometry = new THREE.CylinderGeometry(r, r, h, 14, 1, false, -Math.PI / 2, Math.PI);
    const step = new THREE.Mesh(stepGeometry, mat(0xc9bea6, 0x1c1912));
    step.position.set(0, h / 2, 22.15);
    scene.add(step);
  }
  for (const x of [-18, 18]) lamp(x === 18 ? 18 : -13.5, 3.9, 26.5, 0xffa040, 3);
  // Clipped hedges and white flowers along the pavilion fronts.
  const border = (x0: number, x1: number, z: number) => {
    block(x1 - x0, 0.7, 0.7, mat(0x14301c, 0x040a06), (x0 + x1) / 2, 0.35, z);
    for (let x = x0 + 0.4; x < x1; x += 0.9) box(0.22, 0.14, 0.22, mat(0xf2efe6, 0x4a4840), x, 0.74, z + 0.2);
  };
  border(-21.6, -5.6, 26.8);
  border(5.6, 11.6, 26.8);
  border(24.4, 30.6, 26.8);

  // --- Forecourt ----------------------------------------------------------------------
  floor(-22, 31, 22, 40, textured(paving, 26, 9, 0x070709), 0.008);
  floor(-9, 9, 27.6, 38.6, textured(harlequinTexture(), 9, 5.5, 0x100e0a), 0.014);
  const hedge = (x0: number, x1: number, z0: number, z1: number) => block(x1 - x0, 1.9, z1 - z0, mat(0x14301c, 0x040a06), (x0 + x1) / 2, 0.95, (z0 + z1) / 2);
  hedge(-22.6, -22, 26, 40.6);
  hedge(31, 31.6, 26, 40.6);
  hedge(-22, -3.4, 40, 40.6);
  hedge(3.4, 31, 40, 40.6);
  for (const x of [-3, 3]) {
    block(0.8, 3, 0.8, stone, x, 1.5, 40.3);
    box(1, 0.2, 1, stone, x, 3.1, 40.3);
    box(0.36, 0.5, 0.36, mat(0xffe2a8, 0xffb050), x, 3.45, 40.3);
    cyl(0, 0.3, 0.3, 4, slate, x, 3.85, 40.3);
    lamp(x, 3.45, 40.3, 0xffa040, 3.4);
  }
  // Topiary: clipped balls along the drive, cones in planters by the door.
  const green = mat(0x1b4a28, 0x05120a);
  for (const x of [-10.5, 10.5]) {
    for (const z of [29, 32, 35, 38]) {
      solid(x - 0.5, x + 0.5, z - 0.5, z + 0.5);
      cyl(0.08, 0.1, 0.7, 6, mat(0x3a2a1e), x, 0.35, z);
      const ballShrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), green);
      ballShrub.position.set(x, 1.3, z);
      scene.add(ballShrub);
    }
  }
  for (const x of [-4, 4]) {
    block(0.9, 0.7, 0.9, stone, x, 0.35, 24.9);
    cyl(0, 0.55, 1.9, 8, green, x, 1.65, 24.9);
  }
  solid(-2.6, 2.6, 40.1, 40.5);
  for (let i = 0; i < 12; i++) box(0.08, 2.4, 0.08, mat(0x101014, 0x040405), -2.4 + i * 0.44, 1.2, 40.3);
  box(5.2, 0.1, 0.1, mat(0x101014), 0, 2.3, 40.3);
  look('gate', 0, 1.4, 40.3, 'Check the gate', 'Locked. Security says you are on the list. Nobody knows how.');
  // Fountain.
  solid(-2.1, 2.1, 28.9, 33.1);
  cyl(2.2, 2.3, 0.5, 12, stone, 0, 0.25, 31);
  const fountainWater = cyl(1.95, 1.95, 0.06, 12, mat(0x2a7fa8, 0x0c3a52), 0, 0.5, 31);
  cyl(0.25, 0.35, 1.6, 8, stone, 0, 1.2, 31);
  cyl(0.8, 0.3, 0.2, 8, stone, 0, 2, 31);
  lamp(0, 2.3, 31, 0x7fd8ff, 3);
  tickers.push((time) => (fountainWater.position.y = 0.5 + Math.sin(time * 2) * 0.015));
  look('fountain', 0, 1, 31, 'Look at the fountain', 'A fountain. You throw in a coin. It does not need the money.', 3.4);
  // The car you drove here in.
  const parked = buildCar(parkedCarId ?? DEFAULT_CAR_ID, { showroom: true });
  parked.group.position.set(-9, 0, 31);
  parked.group.rotation.y = -0.5;
  scene.add(parked.group);
  const reachOfCar = Math.max(parked.size.x, parked.size.z) / 2;
  solid(-9 - reachOfCar * 0.8, -9 + reachOfCar * 0.8, 31 - reachOfCar * 0.8, 31 + reachOfCar * 0.8);
  look('ride', -9, 1, 31, 'Look at your car', 'Your ride from the Gardiner. It looks a little nervous parked here.', reachOfCar + 2);
  sign(["IF YOU'RE READING THIS", 'WIPE YOUR FEET'], 2.2, 0.9, 0, 0.135, 23.5, 'up', { bg: '#3a2c1c', fg: '#f2e9d0', size: 20 });
  look('mat', 0, 0.2, 23.6, 'Read the doormat', "\"If you're reading this, wipe your feet.\"", 2.2);

  // --- Front hall -------------------------------------------------------------------------
  const chandelier = (x: number, y: number, z: number, radius: number, rings: number) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    for (let ring = 0; ring < rings; ring++) {
      const r = radius * (1 - ring * 0.28);
      const count = Math.max(6, Math.round(r * 9));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        box(0.1, 0.32, 0.1, mat(0xfff0c8, 0xffd890), Math.cos(a) * r, -ring * 0.5, Math.sin(a) * r, group);
      }
    }
    cyl(0.03, 0.03, 3, 4, mat(0x8a7a50), 0, 1.6, 0, group);
    lamp(0, -0.3, 0, 0xffc870, radius * 3.2, group);
    scene.add(group);
    tickers.push((time) => (group.rotation.y = time * 0.12));
  };
  chandelier(0, 6.2, 16, 1, 2);
  block(1.4, 0.9, 0.6, mat(0x1b1512, 0x070504), 2.6, 0.45, 21.4);
  box(0.55, 0.06, 0.4, mat(0xf2e9d0, 0x3a3830), 2.6, 0.94, 21.4);
  look('guestbook', 2.6, 1, 21.2, 'Read the guest book', 'Guest book. Latest entry: "New neighbour here. Back tomorrow for the pool."');
  block(0.7, 0.7, 0.7, mat(0x2a2622), -2.6, 0.35, 21.3);
  cyl(0.05, 0.6, 1.5, 6, mat(0x1e4a2a, 0x06120a), -2.6, 1.45, 21.3);
  box(3, 0.02, 5, mat(0x5a1e1e, 0x140606), 0, 0.045, 16);

  // --- Great room ---------------------------------------------------------------------------
  chandelier(0, 6.4, 2, 1.9, 3);
  const greatLight = new THREE.PointLight(0xffc880, 60, 26, 1.6);
  greatLight.position.set(0, 5.4, 2);
  scene.add(greatLight);
  // Grand piano.
  const black = mat(0x0c0c10, 0x040406);
  block(1.6, 0.35, 2.3, black, -5.4, 0.95, 1);
  for (const [dx, dz] of [
    [-0.6, -0.9],
    [0.6, -0.9],
    [0, 0.9],
  ] as const)
    box(0.12, 0.78, 0.12, black, -5.4 + dx, 0.39, 1 + dz);
  box(1.5, 0.05, 0.28, mat(0xf2efe6, 0x4a4840), -5.4, 1.0, -0.28);
  const lid = box(1.6, 0.05, 2.1, black, -5.4, 1.75, 1.2);
  lid.rotation.z = 0.5;
  block(1.1, 0.5, 0.4, mat(0x241a14), -5.4, 0.25, -1);
  thing(
    'piano',
    -5.4,
    1,
    -0.3,
    'Play the piano',
    () => {
      sfx.piano();
      return 'You play six notes. It already sounds like a text you should not send.';
    },
    'piano',
  );
  // Fireplace on the east wall.
  block(0.7, 3.4, 3.4, mat(0x2a2830, 0x08080a), 8.5, 1.7, 2);
  const fire = box(0.2, 0.9, 1.8, mat(0xff8a2a, 0xff6a10), 8.12, 0.7, 2);
  const fireGlow = lamp(7.9, 0.9, 2, 0xff7a20, 4);
  tickers.push((time) => {
    const flicker = 0.85 + Math.sin(time * 11) * 0.08 + Math.sin(time * 23) * 0.07;
    fire.scale.y = flicker;
    fireGlow.scale.setScalar(4 * flicker);
  });
  block(1.1, 0.8, 3.4, mat(0x6a2a2a, 0x180808), 3.2, 0.4, 2);
  box(0.3, 0.7, 3.4, mat(0x5a2222, 0x140606), 2.8, 1, 2);
  block(1, 0.4, 1.6, mat(0x1b1512, 0x070504), 5.4, 0.2, 2);
  box(5.5, 0.02, 5, mat(0x3a3550, 0x0a0912), 4.6, 0.05, 2);
  // Scale model of the tower from the main game.
  block(0.8, 1, 0.8, mat(0x1b1b20, 0x060608), -5.6, 0.5, -4.6);
  cyl(0.03, 0.07, 1.5, 6, mat(0xbfc4cc, 0x30333a), -5.6, 1.75, -4.6);
  cyl(0.16, 0.12, 0.12, 8, mat(0xdfe3ea, 0x40444c), -5.6, 2.05, -4.6);
  cyl(0.01, 0.02, 0.5, 4, mat(0xbfc4cc, 0x30333a), -5.6, 2.75, -4.6);
  lamp(-5.6, 2.1, -4.6, 0xff4030, 0.7);
  look('tower', -5.6, 1.6, -4.6, 'Look at the model', 'A scale model of the CN Tower. Tiny man sitting on the edge not included.');

  // --- Kitchen -----------------------------------------------------------------------------
  const counter = mat(0xe8e2d4, 0x2a2822);
  block(9, 0.95, 0.8, mat(0x1e1e24, 0x060608), -16.5, 0.475, 9.4);
  box(9.1, 0.06, 0.9, counter, -16.5, 0.98, 9.4);
  box(0.9, 0.04, 0.6, mat(0x101014), -17.5, 1.02, 9.4);
  block(4.2, 0.95, 1.3, mat(0x1e1e24, 0x060608), -15.5, 0.475, 2.4);
  box(4.4, 0.06, 1.5, counter, -15.5, 0.98, 2.4);
  for (const x of [-17, -15.5, -14]) {
    cyl(0.2, 0.2, 0.06, 8, mat(0x8a6a3a), x, 0.7, 3.6);
    cyl(0.03, 0.03, 0.7, 4, mat(0x9a9a9a), x, 0.35, 3.6);
    box(0.5, 0.3, 0.5, mat(0xffe2a8, 0xffc060), x, 3.4, 2.4);
    lamp(x, 3.2, 2.4, 0xffc870, 1.6);
  }
  // Fridge with a door that opens.
  block(1.2, 2.2, 0.9, mat(0xb8bcc4, 0x25262a), -10.4, 1.1, 9.4);
  box(1.0, 1.9, 0.05, mat(0xf4fbff, 0xcfe8ff), -10.4, 1.15, 8.97);
  for (let shelf = 0; shelf < 3; shelf++) {
    for (let i = 0; i < 4; i++) {
      cyl(0.05, 0.07, 0.34, 6, mat(0x1e5a34, 0x082010), -10.75 + i * 0.23, 0.55 + shelf * 0.62, 8.9);
      cyl(0.03, 0.03, 0.1, 6, mat(0xd9b24a, 0x5a4410), -10.75 + i * 0.23, 0.77 + shelf * 0.62, 8.9);
    }
  }
  const fridgeDoor = new THREE.Group();
  fridgeDoor.position.set(-11, 0, 8.92);
  box(1.2, 2.2, 0.08, mat(0xc4c8d0, 0x28292d), 0.6, 1.1, -0.04, fridgeDoor);
  box(0.05, 0.8, 0.06, mat(0x6a6c72), 1.05, 1.2, -0.12, fridgeDoor);
  scene.add(fridgeDoor);
  let fridgeOpen = false;
  tickers.push((_time, dt) => (fridgeDoor.rotation.y += ((fridgeOpen ? 1.9 : 0) - fridgeDoor.rotation.y) * Math.min(1, dt * 6)));
  thing(
    'fridge',
    -10.4,
    1.2,
    8.8,
    () => (fridgeOpen ? 'Close the fridge' : 'Open the fridge'),
    () => {
      fridgeOpen = !fridgeOpen;
      sfx.door();
      return fridgeOpen ? 'Champagne. Twelve bottles of champagne and nothing else, Papi.' : '';
    },
    'fridge',
  );

  // --- The court ------------------------------------------------------------------------------
  floor(-52, -22, -9, 9, flat(0xffffff, { map: courtTexture(), emissive: 0x1c140a }));
  for (const x of [-44, -30]) {
    const courtLight = new THREE.PointLight(0xfff2dc, 70, 30, 1.5);
    courtLight.position.set(x, 7, 0);
    scene.add(courtLight);
    box(2.4, 0.15, 1, mat(0xfffbe8, 0xfff0c0), x, 7.8, 0);
  }
  const hoop = (x: number, dir: 1 | -1) => {
    box(0.1, 1.1, 1.8, mat(0xf4f4f4, 0x505050), x, 3.5, 0);
    box(0.5, 0.08, 0.08, mat(0x30323a), x - dir * 0.25, 3.2, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.025, 4, 10), mat(0xff6a1e, 0x5a2006));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x + dir * 0.4, 3.05, 0);
    scene.add(rim);
    cyl(0.23, 0.14, 0.4, 8, new THREE.MeshLambertMaterial({ color: 0xffffff, wireframe: true }), x + dir * 0.4, 2.84, 0);
  };
  hoop(-51.6, 1);
  hoop(-22.4, -1);
  sign(['HOME 6', 'GUESTS 0'], 4, 1.6, -37, 5.6, -8.8, 's', { bg: '#0a0a0c', fg: '#ff5a3a', size: 34, border: '#30323a' });
  look('scoreboard', -37, 3, -8.6, 'Read the scoreboard', 'Home 6, Guests 0. The home team owns the scoreboard.', 5);
  sign(['2019', 'HE GOT A RING TOO'], 3, 2.2, -45, 5.4, 8.8, 'n', { bg: '#6a1420', fg: '#f2e9d0', size: 30, border: '#d9a441' });
  for (let i = 0; i < 6; i++) {
    block(0.6, 0.45, 0.6, mat(0x1c1c22, 0x060608), -40 + i * 0.8, 0.225, 8.2);
    box(0.6, 0.6, 0.1, mat(0x1c1c22, 0x060608), -40 + i * 0.8, 0.75, 8.45);
  }
  const roller = cyl(0.06, 0.06, 0.2, 8, mat(0xf6f6f6, 0x5a5a5a), -38.4, 0.56, 8.15);
  roller.rotation.z = Math.PI / 2;
  box(0.03, 0.03, 0.2, mat(0x2a2a30), -38.4, 0.56, 8.02);
  look('lint', -38.4, 0.7, 8, 'Look at the courtside seat', 'A lint roller on the courtside seat. Essential equipment since the 2014 playoffs.');
  // The ball, and a shot that mostly misses.
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), mat(0xd9681e, 0x4a1e06));
  const ballHome = new THREE.Vector3(-45.5, 0.24, 0.6);
  ball.position.copy(ballHome);
  scene.add(ball);
  let shot: { t: number; from: THREE.Vector3; to: THREE.Vector3; made: boolean } | null = null;
  let shots = 0;
  let misses = 0;
  tickers.push((_time, dt) => {
    if (!shot) return;
    shot.t += dt / 1.1;
    const t = Math.min(1, shot.t);
    ball.position.lerpVectors(shot.from, shot.to, t);
    ball.position.y += Math.sin(t * Math.PI) * 2.6;
    ball.rotation.x -= dt * 9;
    if (shot.t >= 1) {
      if (shot.made) sfx.swish();
      else sfx.bounce();
      shot = null;
      ball.position.copy(ballHome);
    }
  });
  thing(
    'ball',
    ballHome.x,
    0.8,
    ballHome.z,
    'Shoot the ball',
    () => {
      if (shot) return '';
      shots++;
      const made = shots % 4 === 0;
      misses = made ? 0 : misses + 1;
      const to = made ? new THREE.Vector3(-51.2, 3, 0) : new THREE.Vector3(-51.4, 1.6 + (shots % 3) * 0.5, shots % 2 ? 2.4 : -2.6);
      shot = { t: 0, from: new THREE.Vector3(player.x, 1.6, player.z), to, made };
      if (made) return 'Swish. Nobody saw it, so it did not happen.';
      return misses === 1 ? 'Airball. Just like the warm-up in Kentucky.' : `Airball. That is ${misses} in a row.`;
    },
    'ball',
    3,
  );

  // --- Studio ------------------------------------------------------------------------------------
  block(1.2, 0.9, 4.2, mat(0x16141c, 0x060509), -21, 0.45, -5);
  const deck = box(1.1, 0.08, 4, mat(0x24212e, 0x0a0812), -21, 0.96, -5);
  deck.rotation.z = -0.12;
  for (let i = 0; i < 14; i++) box(0.05, 0.04, 0.05, mat(i % 3 ? 0x5fe08a : 0xff3d7f, i % 3 ? 0x2a7a44 : 0x8a1840), -21.2 + (i % 2) * 0.4, 1.03, -6.8 + i * 0.27);
  for (const z of [-6.2, -3.8]) {
    box(0.08, 0.8, 1.3, mat(0x0a0a0e), -21.7, 1.75, z);
    box(0.02, 0.7, 1.2, mat(0x8a5cff, 0x6a3cff), -21.65, 1.75, z);
  }
  lamp(-21.2, 1.8, -5, 0x8a5cff, 3.2);
  block(0.7, 0.5, 0.7, mat(0x0c0c10), -19.6, 0.25, -5);
  box(0.3, 0.02, 0.4, mat(0xf6f1c8, 0x55533a), -20.9, 1.02, -3.4);
  look('notes', -20.9, 1.1, -3.6, 'Read the notepad', 'Album title ideas. Every single one is about somebody not texting back.');
  // Couch and the aux rules.
  block(4, 0.5, 1, mat(0x2a2338, 0x0a0812), -15.5, 0.25, -0.75);
  box(4, 0.7, 0.25, mat(0x2a2338, 0x0a0812), -15.5, 0.8, -0.32);
  sign(['AUX RULES', '1. NO K. DOT', '2. SEE RULE 1'], 2, 1.1, -15.5, 2.5, -0.17, 'n', { bg: '#101014', fg: '#f0a13a', size: 24, border: '#f0a13a' });
  look('aux', -15.5, 1.6, -0.6, 'Read the aux rules', 'Aux rules. Rule 1: no K. Dot. Rule 2: see rule 1.', 3);
  // The man himself, recording.
  box(0.04, 1.5, 0.04, mat(0x9a9a9a), -12.4, 0.75, -7.5);
  box(0.1, 0.22, 0.1, mat(0x14141a, 0x050508), -12.4, 1.55, -7.5);
  const drake = buildFigure(true);
  drake.body.position.set(-12.4, 0, -8.1);
  scene.add(drake.body);
  solid(-12.8, -12, -8.4, -7.4);
  drake.armR.rotation.x = -1.2;
  tickers.push((time) => {
    drake.head.rotation.x = Math.max(0, Math.sin(time * 4.4)) * 0.22;
    drake.body.rotation.y = Math.sin(time * 0.9) * 0.12;
    drake.armL.rotation.x = Math.sin(time * 2.2) * 0.25;
  });
  look('drake', -12.4, 1.5, -7.9, 'Say hi', 'He nods and keeps recording. Yes, he wears the puffer indoors.', 3);
  // Vault.
  for (let row = 0; row < 3; row++) {
    box(5.6, 0.06, 0.6, mat(0x2a2c34), -18.5, 0.7 + row * 0.7, -14.5);
    for (let i = 0; i < 13; i++) {
      box(0.3, 0.42, 0.4, mat(0x16181c, 0x040506), -21 + i * 0.42, 0.95 + row * 0.7, -14.5);
      box(0.04, 0.04, 0.02, mat(0x5fe08a, 0x3fc06a), -21.08 + i * 0.42, 1.08 + row * 0.7, -14.28);
    }
  }
  solid(-21.4, -15.6, -14.9, -14.1);
  block(1.1, 1.3, 1, mat(0x3a3d46, 0x0c0d10), -21.1, 0.65, -11.3);
  cyl(0.18, 0.18, 0.08, 8, mat(0xc9a348, 0x4a3a10), -20.5, 0.75, -11.3).rotation.z = Math.PI / 2;
  lamp(-18.5, 2.6, -12.5, 0x5fe08a, 3);
  look('drives', -18.5, 1.3, -14.2, 'Read the hard drives', 'Hard drives labelled "unreleased", "more unreleased" and "do not leak (again)".', 3);

  // --- Awards room ------------------------------------------------------------------------------------
  const gold = mat(0xd9b24a, 0x4a3608);
  block(0.7, 1.1, 6.4, mat(0x16161a, 0x050506), 19.3, 0.55, 6);
  for (let i = 0; i < 5; i++) {
    const z = 3.6 + i * 1.2;
    box(0.26, 0.12, 0.26, mat(0x101014), 19.3, 1.16, z);
    box(0.2, 0.14, 0.2, gold, 19.3, 1.29, z);
    const horn = cyl(0.16, 0.03, 0.3, 8, gold, 19.22, 1.5, z);
    horn.rotation.z = -0.9;
  }
  lamp(18.6, 3.2, 6, 0xffd070, 3);
  look('grammys', 19, 1.4, 6, 'Count the Grammys', 'Five gramophones. He says the count does not matter. He counted.', 3.4);
  for (let i = 0; i < 4; i++) {
    const x = 11.2 + i * 2.2;
    box(1.5, 1.9, 0.08, mat(0x101014, 0x040405), x, 2.2, 2.22);
    box(0.9, 1.1, 0.06, mat([0x8a1420, 0x1e3a8a, 0xf2efe6, 0x14141a][i]!, 0x100808), x, 2.2, 2.28);
    box(1.4, 0.34, 0.06, mat([0x8a1420, 0x1e3a8a, 0xf2efe6, 0x14141a][i]!, 0x100808), x, 2.58, 2.28);
    sign(['6'], 0.5, 0.5, x, 2.2, 2.32, 's', { width: 64, height: 64, bg: 'rgba(0,0,0,0)', fg: i === 2 ? '#8a1420' : '#f2e9d0', size: 46 }).material.transparent = true;
  }
  look('jerseys', 14.5, 2, 2.6, 'Look at the jerseys', 'A hall of framed jerseys. Different teams, every one of them number 6.', 4);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9; i++) box(0.7, 0.5, 0.05, (i + row) % 3 ? gold : mat(0xc8ccd4, 0x40434a), 10.4 + i * 1, 1.4 + row * 0.75, 9.8);
  }
  look('plaques', 14.5, 2, 9.4, 'Look at the plaques', 'Plaques, floor to ceiling. The wall ran out before the plaques did.', 4);
  // The chair from the main game, behind a rope.
  cyl(1.5, 1.6, 0.25, 14, mat(0x2a1c30, 0x0a060c), 14.5, 0.125, 6);
  const chair = buildCar('degrassi-chair', { showroom: true });
  if (chair.rider) chair.rider.visible = false;
  chair.group.position.set(14.5, 0.25, 6);
  chair.group.rotation.y = 2.4;
  scene.add(chair.group);
  solid(13.2, 15.8, 4.7, 7.3);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    cyl(0.04, 0.06, 0.9, 6, gold, 14.5 + Math.cos(a) * 1.75, 0.45, 6 + Math.sin(a) * 1.75);
  }
  lamp(14.5, 2.6, 6, 0xffe2a0, 3.4);
  look('chair', 14.5, 1, 6, 'Read the plaque', 'Museum piece, on loan from season four. Please do not sit in it.', 3.4);

  // --- Bedroom ---------------------------------------------------------------------------------------------
  block(4.4, 0.5, 4.6, mat(0x101014, 0x040405), 16.5, 0.25, -7.5);
  box(4.2, 0.4, 4.3, mat(0xece6d6, 0x34322c), 16.5, 0.7, -7.45);
  box(4.2, 0.12, 2.6, mat(0x5a1e24, 0x160608), 16.5, 0.94, -6.5);
  for (const x of [15.4, 17.6]) box(1.4, 0.25, 0.7, mat(0xf6f2e6, 0x403e36), x, 1.02, -9.2);
  box(4.8, 2.6, 0.3, mat(0x2a1c30, 0x0a060c), 16.5, 1.3, -9.75);
  look('bed', 16.5, 1, -5.6, 'Look at the bed', 'The mattress weighs about a ton and costs more than a house. Do not jump on it.', 3);
  for (const x of [13.5, 19.5]) {
    block(0.8, 0.7, 0.8, mat(0x1b1512, 0x070504), x, 0.35, -9.3);
    box(0.2, 0.4, 0.2, mat(0xffe2a8, 0xffb050), x + 0.2, 0.9, -9.5);
    lamp(x + 0.2, 1, -9.5, 0xffa850, 1.8);
  }
  // The hat.
  const hat = new THREE.Group();
  hat.position.set(13.35, 0.7, -9.15);
  cyl(0.13, 0.15, 0.13, 8, mat(0x1e3a8a, 0x08102a), 0, 0.065, 0, hat);
  box(0.26, 0.02, 0.18, mat(0x1e3a8a, 0x08102a), 0, 0.02, 0.2, hat);
  sign(['ANITA', 'MAX WYNN'], 0.2, 0.1, 0, 0.07, 0.151, 's', { width: 128, height: 64, bg: '#1e3a8a', fg: '#ffffff', size: 24 }, hat);
  hat.rotation.y = 0.5;
  scene.add(hat);
  let wearing = false;
  thing(
    'hat',
    13.35,
    0.85,
    -9.15,
    () => (wearing ? 'Put the hat back' : 'Try on the hat'),
    () => {
      wearing = !wearing;
      hat.visible = !wearing;
      house.onHat(wearing);
      sfx.blip();
      return wearing ? 'The Anita Max Wynn hat. Say the name out loud, slowly.' : 'You put the hat back exactly where it was. He will know anyway.';
    },
    'hat',
  );
  // Dresser with the watch drawer.
  block(2.6, 1, 0.7, mat(0x1b1512, 0x070504), 15, 0.5, 1.45);
  const drawer = new THREE.Group();
  drawer.position.set(15, 0.78, 1.42);
  box(2.3, 0.22, 0.66, mat(0x241a14, 0x080504), 0, 0, 0, drawer);
  box(2.2, 0.03, 0.6, mat(0x3a1420, 0x0e0508), 0, 0.12, 0, drawer);
  for (let i = 0; i < 12; i++) {
    const x = -0.95 + (i % 6) * 0.38;
    const z = i < 6 ? -0.14 : 0.14;
    const strap = [gold, mat(0xc8ccd4, 0x40434a), mat(0x14141a, 0x050508)][i % 3]!;
    box(0.1, 0.03, 0.24, strap, x, 0.15, z, drawer);
    cyl(0.07, 0.07, 0.04, 8, i % 2 ? gold : mat(0xc8ccd4, 0x50545c), x, 0.17, z, drawer);
    cyl(0.05, 0.05, 0.045, 8, mat(i % 4 ? 0x0c0c10 : 0x1e3a8a, 0x04040a), x, 0.172, z, drawer);
  }
  box(0.3, 0.04, 0.04, gold, 0, 0, -0.36, drawer);
  scene.add(drawer);
  let drawerOpen = false;
  tickers.push((_time, dt) => (drawer.position.z += ((drawerOpen ? 0.85 : 1.42) - drawer.position.z) * Math.min(1, dt * 6)));
  thing(
    'watches',
    15,
    0.9,
    1,
    () => (drawerOpen ? 'Close the watch drawer' : 'Open the watch drawer'),
    () => {
      drawerOpen = !drawerOpen;
      sfx.drawer();
      return drawerOpen ? 'Twelve watches. Every one of them is set to 6 o’clock.' : '';
    },
    'watches',
  );
  // The tub.
  block(2.6, 0.8, 1.4, mat(0x0c0c10, 0x040406), 21.6, 0.4, 0.9);
  box(2.3, 0.04, 1.1, mat(0x2a7fa8, 0x0c3a52), 21.6, 0.74, 0.9);
  const duck = new THREE.Group();
  box(0.16, 0.1, 0.2, mat(0xffd21e, 0x6a5206), 0, 0, 0, duck);
  box(0.1, 0.1, 0.1, mat(0xffd21e, 0x6a5206), 0, 0.09, 0.07, duck);
  box(0.05, 0.03, 0.06, mat(0xff7a1e, 0x5a2606), 0, 0.08, 0.14, duck);
  duck.position.set(21.6, 0.8, 0.9);
  scene.add(duck);
  tickers.push((time) => {
    duck.position.x = 21.6 + Math.sin(time * 0.5) * 0.7;
    duck.rotation.y = time * 0.4;
  });
  look('tub', 21.6, 0.9, 0.5, 'Look at the tub', 'Carved from one block of black marble. Two tons. The rubber duck was extra.', 3);
  box(5, 0.02, 3, mat(0x3a3550, 0x0a0912), 16.5, 0.05, -3.4);

  // --- Closet --------------------------------------------------------------------------------------------------
  for (const y of [2, 4.6]) {
    box(6.4, 0.05, 0.05, mat(0x9a9a9a, 0x2a2a2a), 28, y, -9.4);
    for (let i = 0; i < 12; i++) {
      box(0.42, 0.75, 0.3, mat(0xc7281e, 0x3a0906), 25.2 + i * 0.5, y - 0.45, -9.4);
      for (const dy of [-0.3, -0.5]) box(0.44, 0.02, 0.32, mat(0x14110f), 25.2 + i * 0.5, y + dy, -9.4);
    }
  }
  box(7.4, 0.12, 1.3, mat(0x3a2a1e, 0x0a0705), 28, 3.1, -9.3);
  solid(24.6, 31.4, -9.8, -9.1);
  look('puffers', 28, 1.6, -9, 'Look at the jackets', 'Twenty-four identical red puffer jackets, on two floors. One for every mood.', 3);
  for (let row = 0; row < 8; row++) {
    box(6.6, 0.04, 0.5, mat(0x3a2a1e, 0x0a0705), 28, 0.5 + row * 0.7, 1.6);
    for (let i = 0; i < 10; i++) {
      const c = [0xf2efe6, 0xc7281e, 0x1e3a8a, 0x14141a, 0x5fe08a, 0xf0a13a, 0xb98cff][(i * 3 + row * 5) % 7]!;
      box(0.34, 0.16, 0.36, mat(c, 0x0a0a0a), 25 + i * 0.66, 0.62 + row * 0.7, 1.6);
      box(0.34, 0.05, 0.4, mat(0xf2efe6, 0x30302c), 25 + i * 0.66, 0.545 + row * 0.7, 1.58);
    }
  }
  solid(24.6, 31.4, 1.3, 1.9);
  look('sneakers', 28, 1.6, 1.1, 'Look at the sneakers', 'Eighty pairs, floor to ceiling. Most have never met a floor.', 3);
  // The turtleneck.
  cyl(0.6, 0.7, 0.3, 10, mat(0x16161a, 0x050506), 30.6, 0.15, -4);
  solid(30, 31.2, -4.6, -3.4);
  const mannequin = new THREE.Group();
  mannequin.position.set(30.6, 0.3, -4);
  const knit = mat(0x9a9aa2, 0x24242a);
  box(0.7, 0.8, 0.4, knit, 0, 1.1, 0, mannequin);
  box(0.26, 0.2, 0.26, knit, 0, 1.6, 0, mannequin);
  for (const x of [-0.46, 0.46]) box(0.2, 0.75, 0.24, knit, x, 1.08, 0, mannequin);
  for (const y of [0.85, 1.05, 1.25]) box(0.72, 0.02, 0.42, mat(0x7a7a82), 0, y, 0, mannequin);
  cyl(0.04, 0.04, 0.7, 6, mat(0x9a9a9a), 0, 0.35, 0, mannequin);
  scene.add(mannequin);
  lamp(30.6, 3, -4, 0xfff0d0, 3.2);
  tickers.push((time) => (mannequin.rotation.y = time * 0.5));
  look('turtleneck', 30.6, 1.5, -4, 'Look at the turtleneck', 'The grey turtleneck, on a turntable, under its own spotlight. It still does the dance at night.', 3);
  block(1.8, 1, 0.9, mat(0x241a14, 0x080504), 27.2, 0.5, -4);
  box(1.7, 0.04, 0.8, mat(0x9fc4d8, 0x10202a), 27.2, 1.02, -4);
  for (let i = 0; i < 5; i++) box(0.22, 0.05, 0.1, mat(0x0c0c10, 0x040406), 26.6 + i * 0.3, 1.06, -4);
  const closetLight = new THREE.PointLight(0xffe6c4, 30, 18, 1.6);
  closetLight.position.set(28, 5.6, -4);
  scene.add(closetLight);

  // --- Screening room (west pavilion) ---------------------------------------------------------------
  const screen = sign(['NOW SHOWING', 'HIS OWN TOUR FILM', '(4th time this week)'], 9, 3.4, -21.72, 2.3, 18, 'e', { width: 512, height: 192, bg: '#1a1030', fg: '#f2e9d0', size: 40 });
  box(0.1, 3.7, 9.4, mat(0x0a0a0e), -21.84, 2.3, 18);
  const screenGlow = lamp(-20.8, 2.3, 18, 0x9a7cff, 7);
  tickers.push((time) => {
    const flicker = 0.8 + Math.sin(time * 7) * 0.08 + Math.sin(time * 17) * 0.06;
    (screen.material as THREE.MeshBasicMaterial).color.setScalar(flicker);
    screenGlow.scale.setScalar(7 * flicker);
  });
  look('screen', -20.6, 2, 18, 'Watch the screen', 'Now showing: his own tour film, for the fourth time this week. He mouths every word.', 6);
  for (const x of [-16, -12.8, -9.6]) {
    for (let i = 0; i < 4; i++) {
      const z = 13.5 + i * 2.6;
      if (x === -9.6 && i === 3) continue;
      block(1.1, 0.5, 1.5, mat(0x4a1420, 0x120508), x, 0.25, z);
      box(0.3, 0.9, 1.5, mat(0x4a1420, 0x120508), x + 0.5, 0.75, z);
    }
  }
  block(0.9, 1.5, 0.9, mat(0xb01e28, 0x300608), -6, 0.75, 24.8);
  box(0.8, 0.6, 0.8, mat(0xffe9a0, 0xb08a20), -6, 1.75, 24.8);
  box(1, 0.12, 1, mat(0xb01e28, 0x300608), -6, 2.1, 24.8);
  lamp(-6, 1.8, 24.8, 0xffd070, 1.6);
  look('popcorn', -6, 1.4, 24.6, 'Check the popcorn machine', 'Popcorn machine. One flavour: truffle butter.');

  // --- Garage -----------------------------------------------------------------------------------------------------
  CARS.forEach((record, i) => {
    const car = buildCar(record.id, { showroom: true });
    // Two rows of five, noses toward the garage door.
    const x = (i < 5 ? 8.4 : 9.6) + (i % 5) * 4.6;
    const z = i < 5 ? 13.2 : 22.4;
    car.group.position.set(x, 0, z);
    car.group.rotation.y = Math.PI;
    scene.add(car.group);
    solid(x - car.size.x / 2, x + car.size.x / 2, z - car.size.z / 2, z + car.size.z / 2);
    thing(`car-${record.id}`, x, 1, z, `Look at the ${record.name}`, () => `${record.name}. Unlocked in the game by: ${record.unlock_rule.label.toLowerCase()}.`, 'garage', Math.max(car.size.x, car.size.z) / 2 + 1.6);
  });
  for (const x of [11, 18, 25]) {
    box(3, 0.1, 0.5, mat(0xf4f8ff, 0xdfe8ff), x, 4.2, 17.7);
    lamp(x, 4, 17.7, 0xcfe0ff, 2.6);
  }
  block(1.6, 1.1, 0.7, mat(0x8a1420, 0x200608), 30, 0.55, 17.7);
  for (let i = 0; i < 3; i++) cyl(0.45, 0.45, 0.3, 10, mat(0x0c0c10, 0x030304), 6.4, 0.15 + i * 0.3, 11.2);
  solid(5.9, 6.9, 10.7, 11.7);

  // --- Pool ---------------------------------------------------------------------------------------------------------------
  floor(-15, 15, -30, -6, textured(paving, 15, 12, 0x070709));
  hedge(-15.6, -15, -30.6, -10);
  hedge(15, 15.6, -30.6, -10);
  hedge(-15, 15, -30.6, -30);
  const water = poolTexture();
  water.repeat.set(4, 4);
  const pool = floor(-6, 6, -25, -13, new THREE.MeshLambertMaterial({ map: water, emissive: 0x2a8fc0, emissiveMap: water, color: 0xffffff }), 0.06);
  solid(-6, 6, -25, -13);
  for (const [x, z, w, d] of [
    [0, -12.8, 12.8, 0.4],
    [0, -25.2, 12.8, 0.4],
    [-6.2, -19, 0.4, 12],
    [6.2, -19, 0.4, 12],
  ] as const)
    box(w, 0.16, d, stone, x, 0.08, z);
  const poolLight = new THREE.PointLight(0x58c8ff, 40, 24, 1.5);
  poolLight.position.set(0, 1.2, -19);
  scene.add(poolLight);
  tickers.push((time) => {
    water.offset.set(time * 0.02, time * 0.013);
    pool.position.y = 0.06;
  });
  for (let i = 0; i < 4; i++) {
    const z = -23.5 + i * 3;
    block(0.8, 0.3, 2, mat(0xf2efe6, 0x34322c), 9.5, 0.25, z);
    const back = box(0.8, 0.08, 0.8, mat(0xf2efe6, 0x34322c), 9.5, 0.62, z - 0.9);
    back.rotation.x = 0.9;
  }
  cyl(1.5, 1.5, 0.7, 12, stone, -10.5, 0.35, -25);
  cyl(1.25, 1.25, 0.04, 12, mat(0x3aa0c8, 0x1a5a78), -10.5, 0.68, -25);
  solid(-12, -9, -26.5, -23.5);
  lamp(-10.5, 0.9, -25, 0x7fd8ff, 2.6);
  look('hottub', -10.5, 0.9, -25, 'Look at the hot tub', 'The hot tub is set to exactly body temperature. Nobody knows whose.', 3.4);
  for (const [x, z] of [
    [-13.5, -11.5],
    [13.5, -11.5],
    [-13.5, -28.5],
    [13.5, -28.5],
  ] as const) {
    block(0.9, 0.8, 0.9, mat(0x2a2622), x, 0.4, z);
    cyl(0.1, 0.14, 2.6, 6, mat(0x4a3a24), x, 2.1, z);
    for (let k = 0; k < 5; k++) {
      const frond = box(0.25, 0.05, 1.5, mat(0x1e5a34, 0x06140a), x, 3.4, z);
      frond.rotation.y = (k / 5) * Math.PI * 2;
      frond.rotation.x = 0.5;
      frond.translateZ(0.7);
    }
  }
  // Pool house at the far end.
  block(9, 3.2, 2.4, stone, 0, 1.6, -28.6);
  mansard(-4.5, 4.5, -29.8, -27.4, 3.05, 1.6);
  box(1.3, 2.3, 0.1, mat(0x1b1512, 0x070504), 0, 1.15, -27.36);
  for (const x of [-2.8, 2.8]) facadeWindow(x, 1.7, -27.42, 1.3, 1.6);
  look('poolhouse', 0, 1.4, -27.4, 'Try the pool house', 'Locked. A sign says "towels inside". The towels have a rider.', 2.6);
  // The neighbour on the airplane float.
  const float = new THREE.Group();
  const white = mat(0xf6f6f6, 0x4a4a4a);
  box(0.9, 0.3, 3, white, 0, 0, 0, float);
  box(3.4, 0.16, 0.8, white, 0, 0, -0.2, float);
  box(1.4, 0.14, 0.5, white, 0, 0, 1.3, float);
  box(0.12, 0.6, 0.5, mat(0xff3d7f, 0x6a1030), 0, 0.3, 1.3, float);
  box(0.6, 0.24, 0.5, mat(0xff3d7f, 0x6a1030), 0, 0.05, -1.5, float);
  const guest = new THREE.Group();
  const skin = mat(0xd9a57e, 0x3a2414);
  const bikini = mat(0xffd21e, 0x6a5206);
  // Shoulders, a narrower waist and hips, so she reads as a woman at this size.
  box(0.4, 0.2, 0.28, skin, 0, 0.26, 0.27, guest);
  box(0.3, 0.18, 0.22, skin, 0, 0.25, 0.03, guest);
  box(0.42, 0.22, 0.16, bikini, 0, 0.26, 0.25, guest);
  box(0.34, 0.07, 0.14, bikini, 0, 0.385, 0.25, guest);
  box(0.44, 0.22, 0.24, bikini, 0, 0.26, -0.2, guest);
  for (const x of [-0.12, 0.12]) box(0.17, 0.16, 1, skin, x, 0.24, -0.8, guest);
  box(0.4, 0.08, 0.5, mat(0x2a1a12, 0x0a0604), 0, 0.2, 0.86, guest);
  for (const x of [-0.3, 0.3]) box(0.13, 0.13, 0.55, skin, x, 0.24, 0.15, guest);
  box(0.26, 0.26, 0.26, skin, 0, 0.3, 0.56, guest);
  box(0.3, 0.22, 0.34, mat(0x2a1a12, 0x0a0604), 0, 0.3, 0.66, guest);
  box(0.28, 0.06, 0.06, mat(0x0c0c10), 0, 0.42, 0.5, guest);
  box(0.06, 0.2, 0.06, mat(0xf2efe6, 0x4a4a4a), 0.42, 0.3, 0.1, guest);
  box(0.02, 0.12, 0.02, mat(0xff3d7f, 0x6a1030), 0.42, 0.44, 0.1, guest);
  float.add(guest);
  scene.add(float);
  const guestThing = thing(
    'neighbour',
    0,
    0.6,
    -19,
    'Wave at the float',
    () => {
      sfx.splash();
      return 'Lena the Plug, the new neighbour, on the airplane float. She let herself in. She waves back.';
    },
    'neighbour',
    7,
  );
  tickers.push((time) => {
    const a = time * 0.12;
    float.position.set(Math.cos(a) * 2.6, 0.2 + Math.sin(time * 1.4) * 0.04, -19 + Math.sin(a) * 3.2);
    float.rotation.y = -a + Math.sin(time * 0.5) * 0.2;
    float.rotation.z = Math.sin(time * 1.1) * 0.03;
    guestThing.x = float.position.x;
    guestThing.z = float.position.z;
  });

  // --- Stairs ----------------------------------------------------------------------------------------------------------
  const stairs = (x0: number, x1: number, zLow: number, zHigh: number, yLow: number, yHigh: number) => {
    house.ramps.push({ x0, x1, zLow, zHigh, yLow, yHigh });
    const steps = 14;
    const run = Math.abs(zHigh - zLow) / steps;
    for (let i = 0; i < steps; i++) {
      const top = yLow + ((yHigh - yLow) * (i + 1)) / steps;
      const z = zLow + ((zHigh - zLow) * (i + 0.5)) / steps;
      box(x1 - x0, top - yLow, run, mat(i % 2 ? 0x2a2830 : 0x34323a, 0x08080a), (x0 + x1) / 2, (top + yLow) / 2, z);
    }
  };
  const rail = mat(0xc9a348, 0x3a2c08);
  // Up from the front hall to a landing, and through to the upstairs lounge.
  stairs(-4.85, -3.25, 19.4, 12.4, 0, UPPER);
  solid(-3.3, -3.2, 10.15, 19.4, -1, 6.5);
  solid(-4.85, -3.25, 12.4, 17.4, -1, 1);
  for (let i = 0; i < 14; i++) box(0.08, 1.1, 0.08, rail, -3.25, (UPPER * (i + 1)) / 14 + 0.55, 19.4 - (i + 0.5) * 0.5);
  box(1.6, 0.3, 2.25, stone, -4.05, UPPER - 0.15, 11.275);
  box(0.08, 1.1, 2.25, rail, -3.25, UPPER + 0.55, 11.275);
  box(1.6, 1.1, 0.08, rail, -4.05, UPPER + 0.55, 10.2);
  solid(-4.85, -3.25, 10.12, 10.22, UPPER - 0.2, UPPER + 1.6);
  sign(['UPSTAIRS'], 1.2, 0.4, -3.18, 1.6, 19.9, 'e', { width: 192, height: 64, bg: '#14110f', fg: '#f0a13a', size: 30 });
  // Down from the front hall to the basement.
  stairs(STAIRWELL.x0, STAIRWELL.x1, STAIRWELL.z0, STAIRWELL.z1, BASEMENT, 0);
  solid(3.2, 3.3, STAIRWELL.z0, STAIRWELL.z1, BASEMENT, 1.2);
  solid(3.25, 4.85, 11.55, 11.65, -0.2, 1.2);
  solid(3.25, 4.85, 18.55, 18.65, BASEMENT, -0.5);
  box(0.08, 1, 7, rail, 3.25, 0.5, 15.1);
  box(1.6, 1, 0.08, rail, 4.05, 0.5, 11.6);
  sign(['THE BOTTOM', '↓'], 1.3, 0.7, 3.18, 1.5, 19.2, 'w', { width: 192, height: 96, bg: '#14110f', fg: '#f0a13a', size: 30 });

  // --- Upstairs -----------------------------------------------------------------------------------------------------------
  onFloor(UPPER, () => {
    const UH = UPPER_H;
    wall('x', 26, -22, -5, UH);
    wall('z', -22, 10, 26, UH);
    wall('z', -5, 22, 26, UH);
    wall('x', -10, -22, -9, UH);
    wall('z', -9, -10, -6, UH);
    wall('x', 10, -22, -9, UH, [{ c: -11, w: 1.4 }]);
    wall('x', 0, -22, -9, UH, [{ c: -15, w: 1.4 }]);
    wall('z', 9, -10, -6, UH);
    wall('x', -10, 9, 24, UH);
    wall('x', 2, 9, 24, UH, [{ c: 14, w: 1.4 }]);
    wall('z', 20, 2, 10, UH);
    wall('x', 10, 9, 20, UH);
    box(T, UH - 1.8, 12, stone, 24, 1.8 + (UH - 1.8) / 2, -4);

    room('lounge', 'Upstairs Lounge', -22, -5, 10, 26, UH, textured(wood, 8, 8, 0x0a0705), TRACKS.hold, 0xffc890, 0.95);
    room('office', 'The Parlay Office', -22, -9, 0, 10, UH, textured(carpet, 6, 5, 0x08070a), TRACKS.grave, 0x9affc0, 0.85, { ceiling: 0x14161a });
    room('lightbox', 'The Light Box', -22, -9, -10, 0, UH, mat(0x2a2a30), TRACKS.bling, 0xff9ad0, 1.1);
    room('gym', 'The Gym', 9, 24, -10, 2, UH, mat(0x24262c, 0x070809), TRACKS.energy, 0xe8f0ff, 1.15, { ceiling: 0x1c1d22 });
    room('guest', 'Guest Suite', 9, 20, 2, 10, UH, textured(carpet, 5.5, 4, 0x08070a), TRACKS.care, 0xffc8a0, 0.9);
    door('office-door', 'the office', 'x', 10, -11, 1.4);
    door('lightbox-door', 'the light box', 'x', 0, -15, 1.4, { color: 0xf2efe6 });
    door('guest-door', 'the guest suite', 'x', 2, 14, 1.4);

    // Gallery across the great room, joining the two wings.
    zone('gallery', 'The Gallery', -9, 9, -6, -3.6, TRACKS.toosie, 0xffcf90, 1.05);
    box(18 - T, 0.3, 2.4 - T / 2, stone, 0, -0.15, -4.72);
    floor(-8.85, 8.85, -5.85, -3.6, textured(wood, 9, 1.2, 0x0a0705));
    box(17.7, 1.05, 0.08, rail, 0, 0.55, -3.6);
    solid(-9, 9, -3.65, -3.55, -0.2, 1.6);
    look('railing', 0, 1, -3.8, 'Look over the railing', 'A long way down to the piano. Somebody has definitely thrown a party favour from here.', 2.4);

    // Lounge: pool table, bar, sofa.
    block(2.8, 0.85, 1.5, mat(0x241a14, 0x080504), -13, 0.425, 18);
    box(2.6, 0.06, 1.3, mat(0x1e6a3a, 0x082010), -13, 0.87, 18);
    for (let i = 0; i < 7; i++) {
      const ballMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), mat([0xf2efe6, 0xc7281e, 0xffd21e, 0x1e3a8a, 0x5fe08a, 0xf0a13a, 0xb98cff][i]!, 0x101010));
      ballMesh.position.set(-13.8 + i * 0.27, 0.95, 18 + ((i * 7) % 5) * 0.18 - 0.35);
      stage.add(ballMesh);
    }
    box(2.6, 0.1, 1.3, mat(0xffe2a8, 0xffc060), -13, 3, 18);
    lamp(-13, 2.8, 18, 0xffc870, 3);
    look('pooltable', -13, 1, 18, 'Look at the pool table', 'The 8 ball is missing. So is whoever beat him last.', 3);
    block(7, 1.05, 0.7, mat(0x1b1512, 0x070504), -17.5, 0.525, 11.4);
    box(7.2, 0.06, 0.9, mat(0xe8e2d4, 0x2a2822), -17.5, 1.08, 11.4);
    for (let i = 0; i < 16; i++) cyl(0.05, 0.07, 0.36, 6, mat([0x1e5a34, 0x8a5a2a, 0xc8ccd4, 0x5a1e24][i % 4]!, 0x0a0a0a), -20.7 + i * 0.42, 1.9, 10.4);
    box(7, 0.05, 0.3, mat(0x3a2a1e), -17.5, 1.7, 10.4);
    look('bar', -17.5, 1.3, 11.6, 'Look at the bar', 'A bar stocked for forty people. He has one glass of rosé and goes to bed.', 3);
    block(1.1, 0.5, 4, mat(0x2a2338, 0x0a0812), -6.2, 0.25, 22.5);
    box(0.3, 0.8, 4, mat(0x2a2338, 0x0a0812), -5.6, 0.75, 22.5);
    for (const x of [-19, -15.5, -12, -8.5]) box(1.5, 2, 0.1, paneGlow, x, 1.7, 25.8);

    // Parlay office: a wall of losing tickets.
    block(2.6, 0.8, 1.2, mat(0x1b1512, 0x070504), -15.5, 0.4, 5);
    box(0.5, 0.35, 0.05, mat(0x0a0a0e, 0x1a2a3a), -15.5, 1, 5);
    block(0.7, 0.5, 0.7, mat(0x0c0c10), -13.6, 0.25, 5);
    const tickets = ['RAPTORS IN 4', 'UFC MAIN EVENT', 'WORLD CUP FINAL', 'SUPER BOWL', 'GAME 7', 'HIS OWN FIGHTER'];
    tickets.forEach((name, i) => {
      const z = 1.6 + (i % 3) * 3.4;
      const y = i < 3 ? 2.4 : 1.2;
      sign([name, i === 5 ? 'PENDING' : 'LOST'], 2.8, 0.95, -21.8, y, z, 'e', { width: 256, height: 96, bg: '#0a0a0e', fg: i === 5 ? '#f0a13a' : '#ff5a3a', size: 26, border: '#30323a' });
    });
    lamp(-20.5, 1.8, 5, 0x5fe08a, 4);
    look('parlay', -20.4, 1.6, 5, 'Read the betting slips', 'Every slip on the wall lost. The curse is undefeated. One is still pending. It will also lose.', 4.5);

    // The light box: an empty room that slowly changes colour.
    const glowPanel = new THREE.MeshBasicMaterial({ color: 0xff9ad0 });
    const panel = (w: number, h: number, d: number, x: number, y: number, z: number) => box(w, h, d, glowPanel, x, y, z);
    panel(0.05, UH, 9.6, -21.8, UH / 2, -5);
    panel(12.6, UH, 0.05, -15.5, UH / 2, -9.8);
    panel(6, UH, 0.05, -18.8, UH / 2, -0.2);
    panel(5, UH, 0.05, -11.7, UH / 2, -0.2);
    panel(0.05, UH, 4, -9.2, UH / 2, -7.8);
    panel(0.05, UH, 4, -9.2, UH / 2, -2.2);
    panel(12.6, 0.05, 9.6, -15.5, UH - 0.03, -5);
    panel(12.6, 0.02, 9.6, -15.5, 0.03, -5);
    tickers.push((time) => glowPanel.color.setHSL((time * 0.03) % 1, 0.55, 0.72));
    thing(
      'dance',
      -15.5,
      1,
      -5,
      'Do the dance',
      () => {
        sfx.blip();
        return 'You do the dance. Elbows out, tiny steps. Nobody is filming, which is a shame.';
      },
      'dance',
      4,
    );

    // Gym.
    block(5, 0.4, 5, mat(0x1e3a8a, 0x08102a), 19.5, 0.2, -5);
    box(4.8, 0.04, 4.8, mat(0xe8e2d4, 0x2a2822), 19.5, 0.42, -5);
    for (const [dx, dz] of [
      [-2.4, -2.4],
      [2.4, -2.4],
      [-2.4, 2.4],
      [2.4, 2.4],
    ] as const)
      box(0.16, 1.5, 0.16, mat(0xc7281e, 0x3a0906), 19.5 + dx, 1.15, -5 + dz);
    for (const y of [0.9, 1.3, 1.7]) {
      for (const dz of [-2.4, 2.4]) box(4.8, 0.04, 0.04, mat(0xf2efe6, 0x4a4840), 19.5, y, -5 + dz);
      for (const dx of [-2.4, 2.4]) box(0.04, 0.04, 4.8, mat(0xf2efe6, 0x4a4840), 19.5 + dx, y, -5);
    }
    look('ring', 19.5, 1.2, -5, 'Look at the boxing ring', 'A full boxing ring. Every beef that was going to be settled here got settled on Instagram instead.', 4.2);
    cyl(0.28, 0.28, 1.2, 8, mat(0x14141a, 0x050508), 11, 1.6, -8.4);
    cyl(0.02, 0.02, 1.1, 4, mat(0x9a9a9a), 11, 2.75, -8.4);
    solid(10.6, 11.4, -8.8, -8);
    block(3, 0.9, 0.5, mat(0x2a2c34, 0x08090b), 12, 0.45, 1.5);
    for (let i = 0; i < 6; i++) {
      const bar = cyl(0.04, 0.04, 0.36, 6, mat(0x9a9a9a, 0x2a2a2a), 10.9 + i * 0.45, 1, 1.5);
      bar.rotation.x = Math.PI / 2;
      for (const dz of [-0.16, 0.16]) cyl(0.11, 0.11, 0.08, 8, mat(0x0c0c10, 0x030304), 10.9 + i * 0.45, 1, 1.5 + dz).rotation.x = Math.PI / 2;
    }
    look('weights', 12, 1.1, 1.3, 'Look at the weights', 'Dumbbells from 6 to 66. Only the sixes show any wear.', 2.6);
    box(3, 0.1, 0.5, mat(0xf4f8ff, 0xdfe8ff), 16, UH - 0.08, -5);

    // Guest suite.
    block(2.4, 0.5, 3, mat(0x101014, 0x040405), 17.5, 0.25, 8.3);
    box(2.2, 0.3, 2.8, mat(0xece6d6, 0x34322c), 17.5, 0.62, 8.3);
    box(0.9, 0.16, 0.5, mat(0xf6f2e6, 0x403e36), 17.5, 0.82, 9.3);
    box(0.12, 0.05, 0.12, mat(0x3a2a1e, 0x1a0e06), 17.5, 0.93, 9.3);
    block(0.6, 0.6, 0.6, mat(0x1b1512, 0x070504), 15.6, 0.3, 9.4);
    lamp(15.6, 0.9, 9.4, 0xffa850, 1.8);
    look('guest', 17.5, 1, 7.6, 'Look at the guest bed', 'The pillow chocolate is monogrammed. Check-out is whenever he remembers you are here.', 3);
  });

  // --- Basement ------------------------------------------------------------------------------------------------------------
  onFloor(BASEMENT, () => {
    const BH = BASEMENT_H;
    const concrete = mat(0x6a6660, 0x121110);
    wall('x', 22, -5, 5, BH, [], concrete);
    wall('z', 5, 10, 22, BH, [], concrete);
    wall('z', -5, 10, 22, BH, [{ c: 17, w: 1.4 }], concrete);
    wall('x', 10, -9, 9, BH, [{ c: -0.5, w: 3 }], concrete);
    wall('z', -9, -6, 10, BH, [], concrete);
    wall('z', 9, -6, 10, BH, [], concrete);
    wall('x', -6, -9, 9, BH, [], concrete);
    wall('x', 12, -13, -5, BH, [], concrete);
    wall('x', 22, -13, -5, BH, [], concrete);
    wall('z', -13, 12, 22, BH, [], concrete);

    room('basement', 'Basement', -5, 5, 10, 22, BH, textured(checkerTexture('#2b2d33', '#33353c'), 5, 6, 0x08080a), TRACKS.bottom, 0xffd9a0, 0.85, {
      roof: false,
      ceilingHole: STAIRWELL,
    });
    room('club', 'The Club', -9, 9, -6, 10, BH, mat(0x101014, 0x040405), TRACKS.nonstop, 0xff5ac8, 0.75, { roof: false, ceiling: 0x0c0c10 });
    room('cellar', 'Champagne Cellar', -13, -5, 12, 22, BH, textured(plankTexture('#3a342c', '#2a251f'), 4, 5, 0x080706), TRACKS.best, 0xffd070, 0.85, { roof: false });
    door('cellar-door', 'the cellar', 'z', -5, 17, 1.4, { color: 0x3a2a1e });

    sign(['THE BOTTOM', '(started here)'], 2.6, 1, -4.82, 2, 13, 'e', { bg: '#14110f', fg: '#f0a13a', size: 30, border: '#f0a13a' });
    look('bottom', -4.6, 1.6, 13, 'Read the plaque', 'A brass plaque: "The Bottom. Started here." The basement has heated floors.', 3);

    // The club: a lit dance floor, a DJ booth and a mirror ball.
    const tiles: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        const tile = new THREE.MeshBasicMaterial({ color: 0xffffff });
        tiles.push(tile);
        box(1.45, 0.06, 1.45, tile, -3.75 + i * 1.5, 0.04, -2.75 + j * 1.5);
      }
    }
    const palette = [0xff3d7f, 0x5fe08a, 0x3aa0ff, 0xf0a13a, 0xb98cff];
    tickers.push((time) => {
      const beat = Math.floor(time * 2);
      tiles.forEach((tile, i) => tile.color.setHex(palette[(i * 7 + beat * (1 + (i % 3))) % palette.length]!).multiplyScalar(0.55));
    });
    const mirrorBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), mat(0xdfe3ea, 0x50545c));
    mirrorBall.position.set(0, BH - 0.8, 1);
    stage.add(mirrorBall);
    lamp(0, BH - 0.8, 1, 0xffffff, 2.4);
    tickers.push((time) => (mirrorBall.rotation.y = time * 0.8));
    const clubLight = new THREE.PointLight(0xff5ac8, 30, 20, 1.5);
    clubLight.position.set(0, 3, 1);
    stage.add(clubLight);
    tickers.push((time) => clubLight.color.setHSL((time * 0.1) % 1, 0.8, 0.6));
    block(4, 1.1, 1, mat(0x16141c, 0x060509), 0, 0.55, -5);
    for (const x of [-1, 1]) cyl(0.4, 0.4, 0.05, 12, mat(0x0c0c10, 0x030304), x, 1.13, -5);
    box(0.6, 0.08, 0.5, mat(0x24212e, 0x0a0812), 0, 1.14, -5);
    for (const x of [-3.2, 3.2]) {
      block(1, 2.2, 0.9, mat(0x0c0c10, 0x030304), x, 1.1, -5.2);
      cyl(0.3, 0.3, 0.06, 10, mat(0x2a2a30, 0x0a0a0c), x, 1.5, -4.72).rotation.x = Math.PI / 2;
    }
    thing(
      'decks',
      0,
      1.2,
      -4.6,
      'Scratch the record',
      () => {
        sfx.drawer();
        return 'You scratch the record. The empty club goes quiet. Somewhere upstairs, he flinches.';
      },
      'decks',
      2.6,
    );
    for (const z of [0, 5]) {
      block(1, 0.5, 3.4, mat(0x4a1420, 0x120508), 8.2, 0.25, z);
      box(0.3, 0.8, 3.4, mat(0x4a1420, 0x120508), 8.6, 0.75, z);
      block(1, 0.5, 3.4, mat(0x4a1420, 0x120508), -8.2, 0.25, z);
      box(0.3, 0.8, 3.4, mat(0x4a1420, 0x120508), -8.6, 0.75, z);
    }
    for (const x of [3.2, 5.2]) cyl(0.05, 0.07, 1, 6, rail, x, 0.5, 8.6);
    box(2, 0.06, 0.06, mat(0x8a1420, 0x200608), 4.2, 0.9, 8.6);
    solid(3.1, 5.3, 8.5, 8.7);
    look('rope', 4.2, 1, 8.6, 'Check the velvet rope', 'A velvet rope, in his own basement. There is a guest list. He is on it twice.', 2.4);

    // Champagne cellar.
    for (const z of [12.5, 21.5]) {
      block(7, 3, 0.5, mat(0x241a14, 0x080504), -9, 1.5, z);
      for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 12; i++) {
          const bottle = cyl(0.07, 0.07, 0.1, 6, mat(i % 5 ? 0x1e5a34 : 0xd9b24a, 0x082010), -12.1 + i * 0.56, 0.5 + row * 0.55, z + (z < 17 ? 0.27 : -0.27));
          bottle.rotation.x = Math.PI / 2;
        }
      }
    }
    block(1.4, 0.9, 0.8, mat(0x3a2a1e, 0x0a0705), -12, 0.45, 17);
    cyl(0.06, 0.08, 0.34, 6, mat(0xc8d8e8, 0x40505a), -12, 1.07, 17);
    lamp(-9, 3.2, 17, 0xffd070, 3);
    look('cellar', -12, 1.1, 17, 'Look at the odd bottle', 'Four hundred bottles of champagne and one Ontario ice wine, for patriotism.', 2.8);
  });

  return house;
}
