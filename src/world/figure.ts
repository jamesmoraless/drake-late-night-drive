/** The driver: an original blocky figure in a red puffer jacket. Faces +Z, stands on y = 0. */
import * as THREE from 'three';

export interface Figure {
  body: THREE.Group;
  /** Hip, knee and shoulder pivots. Rotate about x to swing them. */
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
}

/** `fog: false` keeps him visible at a distance (on the tower); on the road he fogs like everything else. */
export function buildFigure(fog: boolean): Figure {
  const mat = (color: number, emissive = 0x000000) => new THREE.MeshLambertMaterial({ color, emissive, flatShading: true, fog });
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

  const body = new THREE.Group();
  const leg = (x: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.9, 0);
    part(hip, 0.24, 0.4, 0.26, trousers, 0, -0.2, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.4;
    part(knee, 0.24, 0.4, 0.26, trousers, 0, -0.2, 0);
    part(knee, 0.26, 0.12, 0.36, shoe, 0, -0.42, 0.05);
    hip.add(knee);
    body.add(hip);
    return { hip, knee };
  };
  const arm = (x: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 1.54, 0);
    part(shoulder, 0.2, 0.62, 0.22, jacket, 0, -0.31, 0);
    part(shoulder, 0.22, 0.12, 0.32, skin, 0, -0.64, 0.05);
    body.add(shoulder);
    return shoulder;
  };
  const left = leg(-0.17);
  const right = leg(0.17);
  part(body, 0.7, 0.72, 0.44, jacket, 0, 1.24, 0); // puffer jacket
  for (const y of [1.06, 1.26, 1.46]) part(body, 0.72, 0.03, 0.46, dark, 0, y, 0); // quilting
  const armL = arm(-0.46);
  const armR = arm(0.46);
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  part(head, 0.34, 0.36, 0.34, skin, 0, 0.2, 0);
  part(head, 0.36, 0.1, 0.36, dark, 0, 0.4, 0); // hair
  part(head, 0.36, 0.14, 0.2, dark, 0, 0.08, 0.1); // beard
  body.add(head);

  return { body, legL: left.hip, legR: right.hip, kneeL: left.knee, kneeR: right.knee, armL, armR, head };
}
