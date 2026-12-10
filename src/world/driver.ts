/**
 * The tower finish: the driver hops out, does a little two-step, then leaps to
 * the top of the CN Tower and sits on the edge of the pod with his legs
 * dangling, a tiny figure against the sky. An original blocky figure in a red puffer jacket.
 */
import * as THREE from 'three';
import { TOWER_POSITION } from './world';

export type Ending = 'tower' | 'shame';

export interface Driver {
  group: THREE.Group;
  /** Where he sits on the pod roof, and the horizontal direction from the tower toward the car. */
  seat: THREE.Vector3;
  towardCar: THREE.Vector3;
  /**
   * t = seconds since the ending began (Infinity = already seated, null = hidden).
   * 'tower' is the leap to the top; 'shame' is the walk of shame after a day under 1 km.
   * Returns where the camera should look, or null when hidden.
   */
  update(time: number, t: number | null, carPosition: THREE.Vector3, ending?: Ending): THREE.Vector3 | null;
}

/** Timeline, in seconds. */
export const CEREMONY = { out: 0.8, dance: 3.0, crouch: 3.5, land: 6.1, total: 8.4 } as const;
/** The walk of shame: out, two kicks at the tyre, a hop on the sore foot, a trudge, a seat on the curb. */
export const SHAME = { out: 0.8, kick1: 1.7, kick2: 2.6, hop: 2.9, walk: 3.7, sit: 5.2, total: 7.6 } as const;
/** Slightly bigger than life once seated, so he still reads as a tiny figure on the pod. */
const SEATED_SCALE = 2.2;
const POD_ROOF_Y = 208;
const POD_EDGE = 18.5;

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

export function buildDriver(): Driver {
  const root = new THREE.Group();
  const group = new THREE.Group();
  group.visible = false;
  root.add(group);
  // Never fogged, like the tower, so he reads from the road.
  const mat = (color: number, emissive = 0x000000) =>
    new THREE.MeshLambertMaterial({ color, emissive, flatShading: true, fog: false });
  const jacket = mat(0xc7281e, 0x3a0906);
  const trousers = mat(0x1c1e26, 0x08090c);
  const skin = mat(0x8a5a3c, 0x24160c);
  const dark = mat(0x14110f, 0x050404);
  const shoe = mat(0xf2efe6, 0x2a2926);

  const part = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  /** A limb that swings from its top end. */
  const limb = (x: number, y: number, w: number, length: number, material: THREE.Material, tip: THREE.Material) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    part(pivot, w, length, w + 0.02, material, 0, -length / 2, 0);
    part(pivot, w + 0.02, 0.12, w + 0.12, tip, 0, -length - 0.02, 0.05);
    body.add(pivot);
    return pivot;
  };

  // The figure faces +Z and stands on y = 0.
  const body = new THREE.Group();
  group.add(body);
  const legL = limb(-0.17, 0.9, 0.24, 0.8, trousers, shoe);
  const legR = limb(0.17, 0.9, 0.24, 0.8, trousers, shoe);
  part(body, 0.7, 0.72, 0.44, jacket, 0, 1.24, 0); // puffer jacket
  for (const y of [1.06, 1.26, 1.46]) part(body, 0.72, 0.03, 0.46, dark, 0, y, 0); // quilting
  const armL = limb(-0.46, 1.54, 0.2, 0.62, jacket, skin);
  const armR = limb(0.46, 1.54, 0.2, 0.62, jacket, skin);
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  part(head, 0.34, 0.36, 0.34, skin, 0, 0.2, 0);
  part(head, 0.36, 0.1, 0.36, dark, 0, 0.4, 0); // hair
  part(head, 0.36, 0.14, 0.2, dark, 0, 0.08, 0.1); // beard
  body.add(head);

  // Somewhere to sit and think about it.
  const curb = part(root, 2.6, 0.3, 0.6, mat(0x6d7078, 0x101114), 0, 0.15, 0);
  curb.visible = false;
  const kickSpot = new THREE.Vector3();
  const curbSpot = new THREE.Vector3();
  const bump = (dt: number) => Math.exp(-((dt / 0.13) ** 2));

  const seat = new THREE.Vector3();
  const start = new THREE.Vector3();
  const look = new THREE.Vector3();
  const towardCar = new THREE.Vector3();

  const pose = (legA: number, legB: number, armA: number, armB: number, armSpread: number) => {
    legL.rotation.x = legA;
    legR.rotation.x = legB;
    armL.rotation.x = armA;
    armR.rotation.x = armB;
    armL.rotation.z = -armSpread;
    armR.rotation.z = armSpread;
  };

  return {
    group: root,
    seat,
    towardCar,
    update(time, t, car, ending = 'tower') {
      curb.visible = t !== null && ending === 'shame';
      if (t === null) {
        group.visible = false;
        return null;
      }
      group.visible = true;
      if (ending === 'shame') {
        body.rotation.set(0, 0, 0);
        body.position.set(0, 0, 0);
        head.rotation.set(0, 0, 0);
        group.scale.setScalar(1);
        start.set(car.x - 2.3, car.y, car.z + 0.4);
        kickSpot.set(car.x - 1.75, car.y, car.z + 1.45); // beside the rear wheel
        curbSpot.set(car.x - 3.9, car.y, car.z + 3.0);
        curb.position.set(curbSpot.x, car.y + 0.15, curbSpot.z - 0.05);
        if (t < SHAME.out) {
          const k = smooth(t / SHAME.out);
          group.position.set(car.x - 0.9 - 1.4 * k, car.y + Math.sin(k * Math.PI) * 0.4, car.z + 0.4);
          group.scale.setScalar(0.3 + 0.7 * k);
          group.rotation.set(0, 0, 0);
          pose(-0.4 * (1 - k), 0.3 * (1 - k), 0, 0, 0.25);
        } else if (t < SHAME.hop) {
          // Square up to the rear tyre and give it two kicks.
          const k = smooth((t - SHAME.out) / 0.5);
          const kick = Math.max(bump(t - SHAME.kick1), bump(t - SHAME.kick2));
          group.position.lerpVectors(start, kickSpot, k);
          group.rotation.set(0, (Math.PI / 2) * k, 0);
          body.rotation.x = -0.18 * kick;
          pose(0.15 * kick, -1.25 * kick, 0.5 * kick, -0.7 * kick, 0.3 + 0.5 * kick);
        } else if (t < SHAME.walk) {
          // That hurt: hop on the good foot, holding the other one.
          const beat = (t - SHAME.hop) * 11;
          group.position.copy(kickSpot);
          group.position.y += Math.abs(Math.sin(beat)) * 0.22;
          group.rotation.set(0, Math.PI / 2 + Math.sin(beat * 0.5) * 0.5, 0);
          pose(0, -1.5, -0.9, -1.2, 0.15);
          head.rotation.x = -0.4;
        } else if (t < SHAME.sit) {
          // The trudge to the curb, head down.
          const k = smooth((t - SHAME.walk) / (SHAME.sit - SHAME.walk));
          const step = Math.sin((t - SHAME.walk) * 7);
          group.position.lerpVectors(kickSpot, curbSpot, k);
          group.position.y += Math.abs(step) * 0.03;
          group.rotation.set(0, Math.PI / 2 + (-Math.PI * 0.75 - Math.PI / 2) * Math.min(1, k * 3) + Math.PI * 0.75 * smooth((k - 0.7) / 0.3), 0);
          pose(step * 0.4, -step * 0.4, -step * 0.15, step * 0.15, 0.08);
          head.rotation.x = 0.55;
        } else {
          // On the curb, head in his hands. Every so often, a sigh.
          const settle = Number.isFinite(t) ? smooth((t - SHAME.sit) / 0.5) : 1;
          const sigh = Math.max(0, Math.sin(time * 0.9)) ** 6;
          group.position.copy(curbSpot);
          group.position.y += -0.56 * settle + sigh * 0.03;
          group.rotation.set(0.22 * settle, 0, 0);
          pose(-1.22 * settle, -1.22 * settle, -2.05 * settle, -2.05 * settle, -0.28 * settle);
          head.rotation.x = 0.62 * settle;
          head.rotation.y = Math.sin(time * 1.3) * 0.12 * settle; // slow shake of the head
        }
        look.copy(group.position);
        look.y += 1.1;
        return look;
      }
      // He sits on the edge of the pod roof that faces the car.
      towardCar.set(car.x - TOWER_POSITION.x, 0, car.z - TOWER_POSITION.z).normalize();
      seat.copy(TOWER_POSITION).addScaledVector(towardCar, POD_EDGE);
      seat.y = TOWER_POSITION.y + POD_ROOF_Y;
      start.set(car.x - 2.3, car.y, car.z + 0.4);
      body.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);
      head.rotation.set(0, 0, 0);

      if (t < CEREMONY.out) {
        // Out of the driver's door with a hop.
        const k = smooth(t / CEREMONY.out);
        group.position.set(car.x - 0.9 - 1.4 * k, car.y + Math.sin(k * Math.PI) * 0.7, car.z + 0.4);
        group.scale.setScalar(0.3 + 0.7 * k);
        group.rotation.set(0, 0, 0);
        pose(-0.5 * (1 - k), 0.3 * (1 - k), -1.2 * (1 - k), -1.2 * (1 - k), 0.3);
      } else if (t < CEREMONY.dance) {
        // The two-step: side to side, shoulders loose, one hand up at a time.
        const beat = (t - CEREMONY.out) * 5.2;
        const sway = Math.sin(beat);
        group.position.copy(start);
        group.position.x += sway * 0.32;
        group.position.y += Math.abs(Math.sin(beat)) * 0.08;
        group.scale.setScalar(1);
        group.rotation.set(0, sway * 0.35, 0);
        body.rotation.z = sway * 0.12;
        head.rotation.y = -sway * 0.4;
        pose(sway * 0.25, -sway * 0.25, -1.5 - sway * 0.5, -1.5 + sway * 0.5, 0.35 + Math.abs(sway) * 0.3);
      } else if (t < CEREMONY.crouch) {
        // Wind up.
        const k = smooth((t - CEREMONY.dance) / (CEREMONY.crouch - CEREMONY.dance));
        group.position.copy(start);
        group.scale.set(1 + 0.15 * k, 1 - 0.35 * k, 1 + 0.15 * k);
        group.rotation.set(0, 0, 0);
        pose(0, 0, 0.9 * k, 0.9 * k, 0.2);
      } else if (t < CEREMONY.land) {
        // The leap: a high arc with a couple of flips, growing as he goes.
        const k = (t - CEREMONY.crouch) / (CEREMONY.land - CEREMONY.crouch);
        const e = smooth(k);
        const scale = 1 + (SEATED_SCALE - 1) * e * e;
        group.position.lerpVectors(start, seat, e);
        group.position.y += Math.sin(e * Math.PI) * 70 - 0.9 * scale * e;
        group.scale.setScalar(scale);
        group.rotation.set(0, Math.atan2(towardCar.x, towardCar.z) * e, 0);
        body.position.y = 0.9;
        body.rotation.x = -e * Math.PI * 4;
        body.position.y = 0;
        pose(-1.3, -1.3, -2.6, -2.6, 0.5); // arms up, knees tucked
      } else {
        // Seated on the edge, legs swinging, taking in the view.
        const settle = Number.isFinite(t) ? smooth((t - CEREMONY.land) / 0.5) : 1;
        group.scale.setScalar(SEATED_SCALE);
        group.position.copy(seat);
        group.position.y -= 0.9 * SEATED_SCALE - (1 - settle) * 3;
        group.rotation.set(0, Math.atan2(towardCar.x, towardCar.z), 0);
        const swing = Math.sin(time * 2.2) * 0.22;
        pose(-1.25 + swing, -1.25 - swing, -0.25, -0.25, 0.12);
        head.rotation.y = Math.sin(time * 0.5) * 0.5;
        head.rotation.x = Math.sin(time * 0.33) * 0.1;
      }
      look.copy(group.position);
      look.y += 1.2 * group.scale.y;
      return look;
    },
  };
}
