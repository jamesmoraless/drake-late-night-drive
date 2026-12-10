/**
 * The player's cars: original low-poly lookalikes with invented names and no
 * badges, plus their lights, exhaust effects and body language.
 */
import * as THREE from 'three';
import { carById, type HandlingFeel } from '../../shared/garage';
import { buildFigure } from './figure';
import { flat, fogFade } from './materials';
import { glowTexture, headlightTexture } from './textures';

export interface Car {
  id: string;
  group: THREE.Group;
  /** Width, height and length of the bodywork, without light effects. */
  size: THREE.Vector3;
  /** A visible rider, if the model has one. */
  rider?: THREE.Object3D;
  /** speed in world units/s; boost 0..1 for the rare-answer burst; stalled shows hazards and smoke. */
  update(time: number, dt: number, speed: number, boost: number, stalled: boolean): void;
}

/** A box whose top face is pinched in, for cabins and noses. */
function taperedBox(w: number, h: number, d: number, topScaleX: number, topScaleZ: number, shiftZ = 0): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * topScaleX);
      pos.setZ(i, pos.getZ(i) * topScaleZ + shiftZ);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}


/** A box whose top slopes down toward the nose (-Z): the wedge profile. */
function wedgeBox(w: number, h: number, d: number, noseHeight: number, topScaleX = 1): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * topScaleX);
      if (pos.getZ(i) < 0) pos.setY(i, -h / 2 + noseHeight);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** [x, z, radius, width] */
type WheelSpec = readonly [number, number, number, number];

interface Layout {
  wheels: WheelSpec[];
  hub: number;
  /** Tail lights: height, rear face z, overall width, and whether there is a full-width bar. */
  tail: { y: number; z: number; w: number; bar: boolean };
  /** Headlights, or null for a vehicle without any. */
  head: { x: number; y: number; z: number } | null;
  /** Exhaust flame origin (x is mirrored). */
  exhaust: { x: number; y: number; z: number };
  /** Where stall smoke rises from. */
  smoke: { y: number; z: number };
  /** Someone riding in the open: hidden while the ending plays him getting out. */
  rider?: THREE.Object3D;
  /** Extra per-frame movement for this model. `travel` is distance covered in world units. */
  animate?(time: number, speed: number, travel: number): void;
}

interface Kit {
  body: THREE.Group;
  box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh;
  taper(
    w: number,
    h: number,
    d: number,
    topX: number,
    topZ: number,
    shiftZ: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh;
  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh;
}

const TRIM = 0x15161c;
const GLASS = { color: 0x0c1424, emissive: 0x060a14 };
const CHROME = 0xb4b9c4;

const sedanWheels = (track: number, front: number, rear: number, r: number, w = 0.3): WheelSpec[] => [
  [-track, front, r, w],
  [track, front, r, w],
  [-track, rear, r, w],
  [track, rear, r, w],
];

/** Every model points toward -Z and sits on y = 0. */
const MODELS: Record<string, (kit: Kit) => Layout> = {
  'bottom-sedan'({ box, taper }) {
    const paint = flat(0xe9e4d8, { emissive: 0x15120e });
    const trim = flat(TRIM);
    taper(1.94, 0.6, 4.6, 0.95, 0.98, 0, paint, 0, 0.62, 0);
    taper(1.82, 0.12, 1.5, 0.93, 0.92, -0.04, paint, 0, 0.98, -1.5);
    taper(1.74, 0.54, 2.5, 0.8, 0.7, 0.05, flat(GLASS.color, GLASS), 0, 1.19, 0.15);
    box(1.38, 0.07, 1.7, paint, 0, 1.49, 0.2);
    taper(1.84, 0.1, 1.0, 0.94, 0.9, 0.04, paint, 0, 0.97, 1.78);
    box(1.98, 0.2, 4.4, trim, 0, 0.3, 0);
    for (const x of [-0.98, 0.98]) box(0.03, 0.05, 2.6, flat(CHROME), x, 0.78, 0.1);
    return {
      wheels: sedanWheels(0.92, -1.45, 1.45, 0.37),
      hub: 0x9a9ea8,
      tail: { y: 0.86, z: 2.31, w: 1.7, bar: true },
      head: { x: 0.7, y: 0.8, z: -2.3 },
      exhaust: { x: 0.55, y: 0.38, z: 2.4 },
      smoke: { y: 1.0, z: -1.9 },
    };
  },

  'ice-runner'({ box, taper }) {
    const white = flat(0xeef2f6, { emissive: 0x14161a });
    const frost = flat(0x9fd2ee, { emissive: 0x10222c });
    const trim = flat(TRIM);
    box(2.0, 0.3, 6.2, trim, 0, 0.55, 0.2);
    // Cab.
    taper(1.96, 1.25, 1.5, 0.94, 0.8, 0.1, white, 0, 1.3, -2.15);
    box(1.7, 0.5, 0.06, flat(GLASS.color, GLASS), 0, 1.6, -2.83);
    box(1.9, 0.3, 0.1, trim, 0, 0.72, -2.92);
    // Cargo box, with frost climbing the sides and icicles under the edge.
    box(2.3, 2.3, 4.3, white, 0, 1.95, 0.85);
    for (const side of [-1, 1]) {
      const x = side * 1.16;
      const heights = [0.5, 0.85, 0.4, 1.05, 0.6, 0.9, 0.45];
      heights.forEach((h, i) => box(0.03, h, 0.62, frost, x, 0.8 + h / 2, -1.02 + i * 0.62));
      for (let i = 0; i < 6; i++) taper(0.06, 0.26, 0.1, 0.2, 0.2, 0, frost, x, 0.92, -0.9 + i * 0.7).rotateX(Math.PI);
    }
    // Roll-up rear door.
    box(1.9, 1.9, 0.04, flat(0xcfd6de), 0, 1.9, 3.01);
    for (let i = 0; i < 5; i++) box(1.9, 0.03, 0.05, trim, 0, 1.1 + i * 0.38, 3.02);
    return {
      wheels: [
        [-0.96, -2.1, 0.46, 0.34],
        [0.96, -2.1, 0.46, 0.34],
        [-0.96, 2.0, 0.46, 0.5],
        [0.96, 2.0, 0.46, 0.5],
      ],
      hub: 0xc4c8d0,
      tail: { y: 0.62, z: 3.3, w: 2.1, bar: false },
      head: { x: 0.72, y: 0.9, z: -2.96 },
      exhaust: { x: 0.8, y: 0.4, z: 3.3 },
      smoke: { y: 1.3, z: -2.6 },
    };
  },

  'motto-classic'({ box, taper }) {
    const paint = flat(0x1f8a94, { emissive: 0x04181a });
    const chrome = flat(CHROME, { emissive: 0x16171a });
    const seat = flat(0xf1ead9, { emissive: 0x1a1814 });
    taper(2.04, 0.5, 5.5, 0.97, 0.99, 0, paint, 0, 0.52, 0);
    box(2.0, 0.16, 5.3, flat(TRIM), 0, 0.24, 0);
    box(1.9, 0.06, 2.0, paint, 0, 0.8, -1.7); // long flat hood
    box(1.9, 0.06, 1.5, paint, 0, 0.8, 1.95); // boot lid
    box(1.6, 0.18, 1.9, flat(0x20222a), 0, 0.72, 0.25); // open cabin floor
    box(1.5, 0.3, 0.5, seat, 0, 0.88, 0.0);
    box(1.5, 0.42, 0.16, seat, 0, 1.0, 0.32);
    box(1.5, 0.3, 0.45, seat, 0, 0.88, 0.85);
    box(1.5, 0.4, 0.14, seat, 0, 0.98, 1.14);
    // Windscreen frame and glass.
    const screen = box(1.7, 0.46, 0.05, flat(GLASS.color, { ...GLASS, transparent: true, opacity: 0.55 }), 0, 1.05, -0.74);
    screen.rotation.x = -0.35;
    box(1.76, 0.04, 0.06, chrome, 0, 1.27, -0.66);
    // Chrome side strips, bumpers and small tail fins.
    for (const x of [-1.03, 1.03]) {
      box(0.03, 0.06, 4.8, chrome, x, 0.62, 0);
      taper(0.1, 0.24, 1.3, 0.5, 0.5, 0.3, paint, x * 0.93, 0.9, 2.05);
    }
    box(2.08, 0.14, 0.12, chrome, 0, 0.42, -2.78);
    box(2.08, 0.14, 0.12, chrome, 0, 0.42, 2.78);
    return {
      wheels: sedanWheels(0.94, -1.75, 1.75, 0.33, 0.26),
      hub: 0xf4f1e8,
      tail: { y: 0.7, z: 2.76, w: 1.8, bar: false },
      head: { x: 0.74, y: 0.62, z: -2.76 },
      exhaust: { x: 0.6, y: 0.26, z: 2.85 },
      smoke: { y: 0.85, z: -2.2 },
    };
  },

  'continental-drop'({ box, taper }) {
    const paint = flat(0xb9bec8, { emissive: 0x121318 });
    const leather = flat(0xb07a45, { emissive: 0x160e06 });
    taper(2.04, 0.66, 4.9, 0.94, 0.97, 0, paint, 0, 0.64, 0);
    box(2.06, 0.2, 4.7, flat(TRIM), 0, 0.3, 0);
    taper(1.9, 0.14, 2.0, 0.92, 0.94, -0.03, paint, 0, 1.03, -1.42); // long bonnet
    box(1.5, 0.34, 0.08, flat(0x2a2c33), 0, 0.72, -2.46); // wide upright grille
    box(1.56, 0.04, 0.1, flat(CHROME), 0, 0.9, -2.46);
    box(1.62, 0.2, 1.7, flat(0x24201c), 0, 0.92, 0.45); // cabin tub
    for (const x of [-0.42, 0.42]) {
      box(0.6, 0.26, 0.5, leather, x, 1.0, 0.2);
      box(0.6, 0.46, 0.14, leather, x, 1.16, 0.5);
    }
    box(1.4, 0.3, 0.4, leather, 0, 1.0, 1.0);
    const screen = box(1.7, 0.5, 0.05, flat(GLASS.color, { ...GLASS, transparent: true, opacity: 0.55 }), 0, 1.26, -0.5);
    screen.rotation.x = -0.5;
    taper(1.9, 0.2, 1.3, 0.9, 0.8, 0.08, paint, 0, 1.05, 1.82); // rounded rear deck
    return {
      wheels: sedanWheels(0.95, -1.55, 1.5, 0.4),
      hub: 0xd8dbe2,
      tail: { y: 0.84, z: 2.46, w: 1.76, bar: false },
      head: { x: 0.74, y: 0.82, z: -2.46 },
      exhaust: { x: 0.6, y: 0.36, z: 2.55 },
      smoke: { y: 1.1, z: -2.0 },
    };
  },

  'starlight-phantom'({ body, box, taper }) {
    const paint = flat(0xf3f1ea, { emissive: 0x17160f });
    const chrome = flat(CHROME, { emissive: 0x16171a });
    box(2.08, 0.82, 5.7, paint, 0, 0.78, 0);
    box(2.1, 0.2, 5.5, flat(TRIM), 0, 0.32, 0);
    box(1.96, 0.1, 2.1, paint, 0, 1.24, -1.72); // slab bonnet
    box(1.0, 0.72, 0.1, chrome, 0, 0.86, -2.88); // grille block
    for (let i = 0; i < 6; i++) box(0.03, 0.6, 0.12, flat(0x30333b), -0.4 + i * 0.16, 0.86, -2.89);
    taper(1.96, 0.62, 3.2, 0.88, 0.86, 0.05, flat(GLASS.color, GLASS), 0, 1.5, 0.75);
    for (const x of [-0.9, 0.9]) for (const z of [-0.55, 0.75, 2.05]) box(0.08, 0.6, 0.12, paint, x, 1.5, z);
    // The star roof: a dark glass panel with points of light in it.
    box(1.7, 0.06, 2.7, flat(0x070a16, { emissive: 0x03040a }), 0, 1.84, 0.8);
    const stars: number[] = [];
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 70; i++) stars.push((rand() - 0.5) * 1.56, 1.885, 0.8 + (rand() - 0.5) * 2.5);
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
    const starPoints = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xdfe9ff, size: 0.055 }));
    starPoints.userData.keep = true;
    body.add(starPoints);
    return {
      wheels: sedanWheels(0.97, -1.85, 1.8, 0.43),
      hub: 0xe6e8ee,
      tail: { y: 0.92, z: 2.86, w: 1.84, bar: false },
      head: { x: 0.8, y: 0.98, z: -2.87 },
      exhaust: { x: 0.62, y: 0.36, z: 2.95 },
      smoke: { y: 1.3, z: -2.4 },
    };
  },

  'six-vision'({ box, taper, mesh }) {
    const paint = flat(0x7a0f1c, { emissive: 0x16030a });
    taper(2.1, 0.56, 6.2, 0.9, 0.98, 0, paint, 0, 0.58, 0);
    box(2.06, 0.14, 6.0, flat(TRIM), 0, 0.26, 0);
    mesh(wedgeBox(1.86, 0.3, 3.3, 0.1, 0.9), paint, 0, 0.98, -1.4); // endless bonnet
    taper(1.66, 0.5, 2.0, 0.7, 0.55, 0.25, flat(GLASS.color, GLASS), 0, 1.1, 1.0); // cabin set far back
    taper(1.7, 0.3, 1.5, 0.45, 0.6, 0.35, paint, 0, 0.98, 2.3); // boat tail
    box(0.04, 0.04, 3.0, flat(CHROME), 0, 1.14, -1.4); // centre spine
    for (const x of [-1.0, 1.0]) for (const z of [-2.05, 2.0]) box(0.12, 0.5, 1.2, paint, x, 0.5, z); // covered wheels
    return {
      wheels: sedanWheels(0.95, -2.05, 2.0, 0.42),
      hub: 0x5a0a14,
      tail: { y: 0.8, z: 3.11, w: 1.9, bar: true },
      head: { x: 0.78, y: 0.66, z: -3.1 },
      exhaust: { x: 0.5, y: 0.3, z: 3.2 },
      smoke: { y: 1.0, z: -2.4 },
    };
  },

  'sticky-crawler'({ box, taper }) {
    const paint = flat(0xc8b48a, { emissive: 0x18140c });
    const black = flat(TRIM);
    taper(2.0, 0.66, 4.6, 0.95, 0.97, 0, paint, 0, 1.12, 0);
    box(1.9, 0.14, 4.3, black, 0, 0.74, 0);
    box(1.5, 0.08, 0.9, flat(0x8a8f99), 0, 0.66, -1.95).rotation.x = 0.3; // skid plate
    taper(1.86, 0.14, 1.5, 0.93, 0.9, -0.04, paint, 0, 1.52, -1.45);
    taper(1.76, 0.56, 2.4, 0.8, 0.62, 0.2, flat(GLASS.color, GLASS), 0, 1.72, 0.4);
    box(1.4, 0.07, 1.5, paint, 0, 2.03, 0.6);
    for (const x of [-1.04, 1.04]) for (const z of [-1.5, 1.5]) box(0.26, 0.3, 1.5, black, x, 0.98, z); // arch flares
    // Roof rack with a lamp bar.
    box(1.5, 0.05, 1.5, black, 0, 2.14, 0.65);
    for (const x of [-0.72, 0.72]) for (const z of [0.0, 1.3]) box(0.05, 0.12, 0.05, black, x, 2.09, z);
    for (let i = 0; i < 4; i++) box(0.26, 0.16, 0.1, new THREE.MeshBasicMaterial({ color: 0xfff2cf }), -0.51 + i * 0.34, 2.24, -0.1);
    box(0.7, 0.7, 0.2, black, 0, 1.25, 2.4); // spare wheel
    return {
      wheels: sedanWheels(1.0, -1.5, 1.5, 0.58, 0.42),
      hub: 0x2a2c33,
      tail: { y: 1.3, z: 2.31, w: 1.8, bar: false },
      head: { x: 0.72, y: 1.22, z: -2.3 },
      exhaust: { x: 0.6, y: 0.7, z: 2.4 },
      smoke: { y: 1.5, z: -1.9 },
    };
  },

  'wedge-40'({ box, mesh }) {
    const paint = flat(0xc0141a, { emissive: 0x1c0304 });
    const black = flat(TRIM);
    mesh(wedgeBox(2.06, 0.92, 4.5, 0.26, 0.9), paint, 0, 0.6, 0); // one line from nose to tail
    box(2.08, 0.16, 4.3, black, 0, 0.24, 0);
    const screen = box(1.5, 0.05, 1.5, flat(GLASS.color, GLASS), 0, 0.9, -0.35);
    screen.rotation.x = 0.15;
    box(1.6, 0.05, 1.3, black, 0, 1.075, 1.3); // flat engine cover
    for (let i = 0; i < 4; i++) box(1.5, 0.03, 0.08, paint, 0, 1.1, 0.85 + i * 0.28);
    for (const x of [-1.04, 1.04]) for (let i = 0; i < 4; i++) box(0.03, 0.05, 1.3, black, x, 0.5 + i * 0.1, 0.5); // side strakes
    for (const x of [-0.82, 0.82]) box(0.08, 0.5, 0.3, black, x, 1.3, 1.95);
    box(2.0, 0.07, 0.5, paint, 0, 1.56, 2.0); // tall rear wing
    return {
      wheels: [
        [-0.95, -1.5, 0.34, 0.3],
        [0.95, -1.5, 0.34, 0.3],
        [-0.93, 1.45, 0.4, 0.42],
        [0.93, 1.45, 0.4, 0.42],
      ],
      hub: 0xd9b04a,
      tail: { y: 0.82, z: 2.26, w: 1.8, bar: false },
      head: { x: 0.72, y: 0.42, z: -2.24 },
      exhaust: { x: 0.3, y: 0.34, z: 2.35 },
      smoke: { y: 1.1, z: 1.3 },
    };
  },

  'upset-hyper'({ box, taper, mesh }) {
    const paint = flat(0xf2c40c, { emissive: 0x231a00 });
    const carbon = flat(0x101116);
    mesh(wedgeBox(2.16, 0.6, 4.7, 0.16, 0.92), paint, 0, 0.48, 0);
    box(2.18, 0.12, 4.6, carbon, 0, 0.2, 0);
    box(2.2, 0.05, 0.5, carbon, 0, 0.2, -2.4); // splitter
    taper(1.5, 0.46, 2.3, 0.55, 0.5, -0.1, flat(GLASS.color, GLASS), 0, 0.95, 0.1); // teardrop canopy
    for (const x of [-1.0, 1.0]) {
      box(0.2, 0.3, 1.1, carbon, x, 0.5, 0.75); // side intakes
      taper(0.5, 0.2, 1.6, 0.6, 0.8, 0.1, paint, x * 0.78, 0.84, 1.5); // rear haunches
    }
    for (let i = 0; i < 5; i++) box(0.04, 0.2, 0.5, carbon, -0.6 + i * 0.3, 0.26, 2.3); // diffuser
    for (const x of [-0.7, 0.7]) box(0.07, 0.34, 0.26, carbon, x, 1.06, 2.05);
    box(2.2, 0.06, 0.46, carbon, 0, 1.25, 2.1); // full-width wing
    for (const x of [-1.09, 1.09]) box(0.03, 0.2, 0.5, paint, x, 1.2, 2.1);
    return {
      wheels: [
        [-0.99, -1.55, 0.36, 0.32],
        [0.99, -1.55, 0.36, 0.32],
        [-0.98, 1.5, 0.4, 0.44],
        [0.98, 1.5, 0.4, 0.44],
      ],
      hub: 0x16171c,
      tail: { y: 0.72, z: 2.36, w: 1.9, bar: true },
      head: { x: 0.8, y: 0.36, z: -2.33 },
      exhaust: { x: 0.14, y: 0.5, z: 2.45 },
      smoke: { y: 1.0, z: 1.2 },
    };
  },

  'degrassi-chair'({ body, box }) {
    const frame = flat(0x8d929c, { emissive: 0x101114 });
    const cloth = flat(0x2553a8, { emissive: 0x060c1c });
    box(0.86, 0.07, 0.8, cloth, 0, 0.95, 0); // seat
    // The driver, seated: thighs forward along the seat, shins down to the footplates.
    const rider = buildFigure(true);
    const riderMount = new THREE.Group();
    riderMount.rotation.y = Math.PI; // the figure faces +Z, the chair drives toward -Z
    riderMount.position.set(0, 0.09, 0.14);
    riderMount.add(rider.body);
    body.add(riderMount);
    rider.legL.rotation.x = rider.legR.rotation.x = -Math.PI / 2;
    rider.kneeL.rotation.x = rider.kneeR.rotation.x = Math.PI / 2;
    rider.armL.rotation.z = -0.3;
    rider.armR.rotation.z = 0.3;
    box(0.86, 0.72, 0.07, cloth, 0, 1.45, 0.42); // backrest
    for (const x of [-0.46, 0.46]) {
      box(0.05, 1.0, 0.05, frame, x, 1.35, 0.44); // back posts and push handles
      box(0.05, 0.05, 0.3, frame, x, 1.84, 0.56);
      box(0.05, 0.05, 0.9, frame, x, 1.2, 0.0); // armrests
      box(0.05, 0.3, 0.05, frame, x, 1.05, -0.4);
      box(0.05, 0.75, 0.05, frame, x, 0.55, -0.42); // front legs
      box(0.05, 0.05, 0.86, frame, x, 0.62, 0.02);
      box(0.24, 0.04, 0.3, flat(TRIM), x * 0.6, 0.2, -0.62); // footplates
    }
    return {
      wheels: [
        [-0.56, 0.2, 0.62, 0.07],
        [0.56, 0.2, 0.62, 0.07],
        [-0.42, -0.5, 0.16, 0.08],
        [0.42, -0.5, 0.16, 0.08],
      ],
      hub: 0xc9ced6,
      tail: { y: 0.8, z: 0.5, w: 0.5, bar: false },
      head: null,
      exhaust: { x: 0.3, y: 0.4, z: 0.6 },
      smoke: { y: 1.0, z: 0 },
      rider: rider.body,
      animate(time, speed, travel) {
        // Hands on the push rims: a stroke for every bit of ground covered, a fidget when parked.
        const stroke = speed > 0.5 ? Math.sin(travel * 1.6) : Math.sin(time * 1.4) * 0.15;
        rider.armL.rotation.x = 0.35 + stroke * 0.55;
        rider.armR.rotation.x = 0.35 + stroke * 0.55;
        rider.body.rotation.x = speed > 0.5 ? 0.1 + stroke * 0.06 : 0;
        rider.head.rotation.y = speed > 0.5 ? 0 : Math.sin(time * 0.6) * 0.4;
      },
    };
  },
};

/** How the body moves: idle and road bounce, sway, pitch under power, and a lowrider hop. */
const FEEL: Record<HandlingFeel, { bounce: number; sway: number; pitch: number; hop: number; roll: number }> = {
  steady: { bounce: 1, sway: 1, pitch: 1, hop: 0, roll: 0 },
  heavy: { bounce: 2.2, sway: 3, pitch: 0.4, hop: 0, roll: 0.012 },
  bouncy: { bounce: 1, sway: 1.5, pitch: 1.4, hop: 0.11, roll: 0.01 },
  smooth: { bounce: 0.4, sway: 0.5, pitch: 0.7, hop: 0, roll: 0 },
  floaty: { bounce: 0.6, sway: 4, pitch: 1.6, hop: 0, roll: 0.008 },
  planted: { bounce: 0.3, sway: 0.3, pitch: 0.5, hop: 0, roll: 0 },
  rugged: { bounce: 5, sway: 2.5, pitch: 1.2, hop: 0, roll: 0.014 },
  twitchy: { bounce: 1.4, sway: 5, pitch: 1.3, hop: 0, roll: 0 },
  razor: { bounce: 0.3, sway: 0.4, pitch: 1.8, hop: 0, roll: 0 },
  wobbly: { bounce: 3, sway: 8, pitch: 0.3, hop: 0, roll: 0.05 },
};

export interface CarOptions {
  /** Garage display: no road light pools. */
  showroom?: boolean;
  /** Locked car: a dark shape with no lights. */
  silhouette?: boolean;
}

export function buildCar(carId: string, options: CarOptions = {}): Car {
  const record = carById(carId);
  const feel = FEEL[record.handling_feel];
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const sprite = glowTexture();

  const mesh: Kit['mesh'] = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  const kit: Kit = {
    body,
    mesh,
    box: (w, h, d, material, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z),
    taper: (w, h, d, topX, topZ, shiftZ, material, x, y, z) => mesh(taperedBox(w, h, d, topX, topZ, shiftZ), material, x, y, z),
  };
  const layout = MODELS[record.id]!(kit);

  const wheelMaterial = flat(0x0c0c10);
  const hubMaterial = flat(layout.hub);
  const wheels: { mesh: THREE.Mesh; radius: number }[] = [];
  for (const [x, z, radius, width] of layout.wheels) {
    const wheelGeometry = new THREE.CylinderGeometry(radius, radius, width, 8);
    wheelGeometry.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.position.set(x, radius, z);
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.04, radius * 0.8, radius * 0.8), hubMaterial);
    hub.position.x = Math.sign(x) * width * 0.5;
    wheel.add(hub);
    wheels.push({ mesh: wheel, radius });
    group.add(wheel);
  }

  // Taillights, number plate and headlights.
  const { tail, head } = layout;
  const tailMaterial = new THREE.MeshBasicMaterial({ color: 0xff1a12 });
  if (tail.bar) kit.box(tail.w, 0.09, 0.05, tailMaterial, 0, tail.y, tail.z);
  const clusterW = Math.min(0.4, tail.w * 0.3);
  const clusterX = tail.w / 2 - clusterW / 2;
  for (const x of [-clusterX, clusterX]) kit.box(clusterW, 0.2, 0.06, tailMaterial, x, tail.y - 0.02, tail.z);
  if (head) {
    kit.box(0.52, 0.16, 0.03, new THREE.MeshBasicMaterial({ color: 0xbfc4d0 }), 0, Math.max(0.4, tail.y - 0.28), tail.z + 0.03);
    const headMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
    for (const x of [-head.x, head.x]) kit.box(0.4, 0.14, 0.06, headMaterial, x, head.y, head.z);
  }
  const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  const hazardX = tail.w / 2 + 0.1;
  const noseZ = head ? head.z : -tail.z;
  const noseY = head ? head.y : tail.y;

  const glowMaterial = (color: number, size: number) =>
    new THREE.PointsMaterial({
      color,
      size,
      map: sprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const points = (positions: number[], material: THREE.PointsMaterial) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const p = new THREE.Points(geometry, material);
    p.frustumCulled = false;
    return p;
  };
  const tailGlowMaterial = glowMaterial(0xff2014, 2.6);
  const tailGlow = points([-clusterX, tail.y, tail.z + 0.09, clusterX, tail.y, tail.z + 0.09], tailGlowMaterial);
  body.add(tailGlow);
  const hazardMaterial = glowMaterial(0xffa51e, 2.4);
  hazardMaterial.opacity = 0;
  const hazards = points(
    [-hazardX, tail.y, tail.z + 0.04, hazardX, tail.y, tail.z + 0.04, -hazardX, noseY, noseZ, hazardX, noseY, noseZ],
    hazardMaterial,
  );
  body.add(hazards);

  // Red wash on the road behind the car, and the headlight pool in front.
  const washGeometry = new THREE.PlaneGeometry(5, 5);
  washGeometry.rotateX(-Math.PI / 2);
  const washMaterial = new THREE.MeshBasicMaterial({
    map: sprite,
    color: 0xff1a10,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wash = new THREE.Mesh(washGeometry, washMaterial);
  wash.position.set(0, 0.05, tail.z + 1.4);
  group.add(wash);
  const beamGeometry = new THREE.PlaneGeometry(7, 20);
  beamGeometry.rotateX(-Math.PI / 2);
  const beam = new THREE.Mesh(
    beamGeometry,
    new THREE.MeshBasicMaterial({
      map: headlightTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  beam.position.set(0, 0.06, noseZ - 9.4);
  group.add(beam);
  beam.visible = Boolean(head) && !options.showroom;
  wash.visible = !options.showroom;

  // Exhaust: flame on a burst, smoke on a stall. A small recycled particle pool.
  const PARTICLES = 36;
  const particlePositions = new Float32Array(PARTICLES * 3);
  const particleColors = new Float32Array(PARTICLES * 3);
  const particleLife = new Float32Array(PARTICLES);
  const particleVelocity = new Float32Array(PARTICLES * 3);
  const particleKind = new Uint8Array(PARTICLES);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
  const particles = new THREE.Points(
    particleGeometry,
    fogFade(
      new THREE.PointsMaterial({
        size: 1.5,
        map: sprite,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  particles.frustumCulled = false;
  group.add(particles);
  let nextParticle = 0;
  let spawnClock = 0;
  const spawn = (kind: 0 | 1) => {
    const i = nextParticle;
    nextParticle = (nextParticle + 1) % PARTICLES;
    particleKind[i] = kind;
    particleLife[i] = 1;
    const side = Math.random() < 0.5 ? -layout.exhaust.x : layout.exhaust.x;
    particlePositions.set(
      kind === 0 ? [side, layout.exhaust.y, layout.exhaust.z] : [(Math.random() - 0.5) * 1.2, layout.smoke.y, layout.smoke.z],
      i * 3,
    );
    particleVelocity.set(
      kind === 0
        ? [(Math.random() - 0.5) * 0.8, Math.random() * 0.5, 7 + Math.random() * 5]
        : [(Math.random() - 0.5) * 0.9, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6],
      i * 3,
    );
  };

  if (options.silhouette) {
    const shade = new THREE.MeshLambertMaterial({ color: 0x07080c, emissive: 0x020203 });
    group.traverse((object) => {
      if (object instanceof THREE.Points) object.visible = false;
      else if (object instanceof THREE.Mesh) object.material = shade;
    });
    wash.visible = false;
    beam.visible = false;
  }

  let travel = 0;
  return {
    id: record.id,
    group,
    size,
    rider: layout.rider,
    update(time, dt, speed, boost, stalled) {
      travel += speed * dt;
      for (const wheel of wheels) wheel.mesh.rotation.x = -travel / wheel.radius;
      layout.animate?.(time, speed, travel);

      // Body language: idle shake, squat under acceleration, a lurch when it stalls.
      const moving = Math.min(1, speed / 20);
      const idle = speed < 0.5 ? Math.sin(time * 38) * 0.006 : 0;
      const hop = feel.hop * Math.abs(Math.sin(time * 4.2)) * (0.35 + 0.65 * moving);
      body.position.y = idle + Math.sin(time * 9) * 0.004 * feel.bounce * moving + hop;
      const targetPitch = (stalled ? -0.03 : boost * 0.035 * feel.pitch) + (feel.hop ? Math.sin(time * 4.2) * 0.03 : 0);
      body.rotation.x += (targetPitch - body.rotation.x) * Math.min(1, dt * 6);
      body.rotation.z =
        Math.sin(time * 1.7) * 0.004 * feel.sway * Math.min(1, speed / 30) + Math.sin(time * 2.6) * feel.roll * moving;

      // Brake lights glow hardest when stopped.
      const braking = speed < 1 ? 1 : 0.55;
      tailGlowMaterial.size = 2.2 + braking * 1.4;
      washMaterial.opacity = 0.2 + braking * 0.28;
      hazardMaterial.opacity = stalled && Math.sin(time * 9) > 0 ? 1 : 0;

      spawnClock += dt;
      if (spawnClock > 0.03) {
        spawnClock = 0;
        if (boost > 0.25) spawn(0);
        else if (stalled && Math.random() < 0.5) spawn(1);
      }
      for (let i = 0; i < PARTICLES; i++) {
        if (particleLife[i]! <= 0) {
          particleColors.set([0, 0, 0], i * 3);
          continue;
        }
        const flame = particleKind[i] === 0;
        particleLife[i]! -= dt * (flame ? 3.2 : 0.7);
        const life = Math.max(0, particleLife[i]!);
        for (let k = 0; k < 3; k++) particlePositions[i * 3 + k]! += particleVelocity[i * 3 + k]! * dt;
        if (flame) particleColors.set([life, life * life * 0.55, life * life * life * 0.2], i * 3);
        else particleColors.set([life * 0.22, life * 0.22, life * 0.25], i * 3);
      }
      particleGeometry.getAttribute('position').needsUpdate = true;
      particleGeometry.getAttribute('color').needsUpdate = true;
    },
  };
}
