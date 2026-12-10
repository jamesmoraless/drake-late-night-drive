/**
 * The tower finish: the driver hops out, does a little two-step, then leaps to
 * the top of the CN Tower and sits on the edge with his legs dangling, far too
 * big for the building. An original blocky figure in a red puffer jacket.
 */
import * as THREE from 'three';
import { TOWER_POSITION } from './world';

export interface Driver {
  group: THREE.Group;
  /**
   * t = seconds since the ceremony began (Infinity = already seated, null = hidden).
   * Returns where the camera should look, or null when hidden.
   */
  update(time: number, t: number | null, carPosition: THREE.Vector3): THREE.Vector3 | null;
}

/** Timeline, in seconds. */
export const CEREMONY = { out: 0.8, dance: 3.0, crouch: 3.5, land: 6.1, total: 8.4 } as const;
/** How much bigger than life he is once seated. */
const SEATED_SCALE = 19;
const POD_ROOF_Y = 208;
const POD_EDGE = 18.5;

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

export function buildDriver(): Driver {
  const group = new THREE.Group();
  group.visible = false;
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
    group,
    update(time, t, car) {
      if (t === null) {
        group.visible = false;
        return null;
      }
      group.visible = true;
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
