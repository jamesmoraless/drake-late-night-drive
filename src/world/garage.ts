/** The garage: a rotating turntable under a single sodium light. */
import * as THREE from 'three';
import { buildCar, type Car } from './car';
import { flat } from './materials';
import { glowTexture } from './textures';

export interface Garage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Puts a car on the turntable. Locked cars are shown as silhouettes. */
  show(carId: string, locked: boolean): void;
  update(time: number, dt: number): void;
  resize(width: number, height: number, portrait: boolean): void;
}

export function buildGarage(): Garage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060b);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 200);

  scene.add(new THREE.AmbientLight(0x8890b8, 1.5));
  scene.add(new THREE.HemisphereLight(0x2a3566, 0x3a2410, 0.8));
  const sodium = new THREE.SpotLight(0xffb060, 380, 40, 0.62, 0.55, 1.6);
  sodium.position.set(0, 11, 1.5);
  sodium.target.position.set(0, 0, 0);
  scene.add(sodium, sodium.target);
  const rim = new THREE.DirectionalLight(0x6f86d8, 0.7);
  rim.position.set(-6, 4, -8);
  scene.add(rim);

  const floorGeometry = new THREE.PlaneGeometry(90, 90);
  floorGeometry.rotateX(-Math.PI / 2);
  scene.add(new THREE.Mesh(floorGeometry, flat(0x1a1c26)));

  // Turntable: a dark disc with a lighter rim and painted wedges so the spin reads.
  const table = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.8, 0.3, 20), flat(0x2b2e3a));
  disc.position.y = 0.15;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.82, 4.9, 0.16, 20), flat(0x8a8f9c));
  ring.position.y = 0.08;
  table.add(disc, ring);
  for (let i = 0; i < 10; i++) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.9), flat(0xf0a13a, { emissive: 0x3a2206 }));
    const a = (i / 10) * Math.PI * 2;
    mark.position.set(Math.sin(a) * 4.05, 0.31, Math.cos(a) * 4.05);
    mark.rotation.y = a;
    table.add(mark);
  }
  scene.add(table);

  // The lamp itself, and a warm haze behind the car so a silhouette still reads.
  const sprite = glowTexture();
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 0.7, 8), flat(0x16171d));
  shade.position.set(0, 9.2, 1.5);
  const bulb = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color: 0xffa238, blending: THREE.AdditiveBlending, depthWrite: false }));
  bulb.scale.set(5, 5, 1);
  bulb.position.set(0, 8.8, 1.5);
  const haze = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: sprite, color: 0xff8a2a, opacity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  haze.scale.set(26, 13, 1);
  haze.position.set(0, 2.2, -9);
  scene.add(shade, bulb, haze);
  for (const x of [-9, -4.5, 0, 4.5, 9]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 12, 0.7), flat(0x111219));
    pillar.position.set(x * 1.6, 6, -14);
    scene.add(pillar);
  }

  const mount = new THREE.Group();
  mount.position.y = 0.3;
  table.add(mount);
  const built = new Map<string, Car>();
  let current: Car | null = null;

  return {
    scene,
    camera,
    show(carId, locked) {
      const key = `${carId}:${locked ? 'locked' : 'open'}`;
      let car = built.get(key);
      if (!car) {
        car = buildCar(carId, { showroom: true, silhouette: locked });
        // Scale long or tall vehicles down so everything fits the turntable.
        car.group.scale.setScalar(Math.min(1, 6 / car.size.z, 2.0 / car.size.y));
        built.set(key, car);
      }
      if (current) mount.remove(current.group);
      current = car;
      mount.add(car.group);
    },
    update(time, dt) {
      table.rotation.y = time * 0.45;
      current?.update(time, dt, 0, 0, false);
    },
    resize(width, height, portrait) {
      camera.aspect = width / height;
      camera.fov = portrait ? 58 : 38;
      // Shift the turntable up, clear of the info panel at the bottom.
      const stretch = portrait ? 1.5 : 1.42;
      camera.setViewOffset(width, height * stretch, 0, height * (stretch - 1), width, height);
      camera.position.set(0, portrait ? 4.4 : 3.6, portrait ? 15 : 14);
      camera.lookAt(0, 1.3, 0);
      camera.updateProjectionMatrix();
    },
  };
}
