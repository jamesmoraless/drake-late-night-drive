/** Light traffic: a recycled pool of boxy cars in both directions. */
import * as THREE from 'three';
import { mulberry32 } from '../../shared/daily';
import { LANES_EAST, LANES_WEST, fogCull, fogFade } from './materials';
import { glowTexture } from './textures';

interface Vehicle {
  x: number;
  z: number;
  /** World units/s. Negative = eastbound (same way as the player). */
  velocity: number;
  eastbound: boolean;
}

export interface Traffic {
  update(dt: number, playerZ: number): void;
}

const AHEAD = 570;
const BEHIND = 110;
const COLORS = [0x8c2f2a, 0x2b3f6b, 0x5c6168, 0x1d1e24, 0xa8a49a, 0x2f5a44, 0x6a4a2a, 0xb9bcc4];

export function buildTraffic(scene: THREE.Scene): Traffic {
  const rand = mulberry32(905);
  const vehicles: Vehicle[] = [];
  // The player owns the middle eastbound lane; traffic keeps to the other two.
  const eastLanes = [LANES_EAST[0], LANES_EAST[2]];
  for (let i = 0; i < 7; i++) {
    vehicles.push({
      x: eastLanes[i % 2]!,
      z: -AHEAD + rand() * (AHEAD + BEHIND),
      velocity: -(13 + rand() * 7),
      eastbound: true,
    });
  }
  for (let i = 0; i < 9; i++) {
    vehicles.push({
      x: LANES_WEST[i % 3]!,
      z: -AHEAD + rand() * (AHEAD + BEHIND),
      velocity: 15 + rand() * 8,
      eastbound: false,
    });
  }

  const bodyGeometry = new THREE.BoxGeometry(1.9, 0.75, 4.3);
  bodyGeometry.translate(0, 0.72, 0);
  const cabinGeometry = new THREE.BoxGeometry(1.56, 0.5, 2.0);
  cabinGeometry.translate(0, 1.36, 0.15);
  const bodies = new THREE.InstancedMesh(bodyGeometry, fogCull(new THREE.MeshLambertMaterial({ color: 0xffffff })), vehicles.length);
  const cabins = new THREE.InstancedMesh(cabinGeometry, fogCull(new THREE.MeshLambertMaterial({ color: 0x161c2a })), vehicles.length);
  const color = new THREE.Color();
  vehicles.forEach((_, i) => bodies.setColorAt(i, color.setHex(COLORS[Math.floor(rand() * COLORS.length)]!)));
  bodies.frustumCulled = false;
  cabins.frustumCulled = false;
  scene.add(bodies, cabins);

  // Two lights per vehicle: red tails for eastbound, white heads for oncoming.
  const lightPositions = new Float32Array(vehicles.length * 6);
  const lightColors = new Float32Array(vehicles.length * 6);
  vehicles.forEach((v, i) => {
    const c = v.eastbound ? [1, 0.06, 0.03] : [1, 0.95, 0.8];
    lightColors.set([...c, ...c], i * 6);
  });
  const lightGeometry = new THREE.BufferGeometry();
  lightGeometry.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
  lightGeometry.setAttribute('color', new THREE.BufferAttribute(lightColors, 3));
  const lights = new THREE.Points(
    lightGeometry,
    fogFade(
      new THREE.PointsMaterial({
        size: 2.5,
        map: glowTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  lights.frustumCulled = false;
  scene.add(lights);

  const matrix = new THREE.Matrix4();
  const flip = new THREE.Matrix4().makeRotationY(Math.PI);
  let offsetZ = 0; // vehicles live in player-relative space so the pool recycles around the car

  return {
    update(dt, playerZ) {
      const playerDelta = playerZ - offsetZ;
      offsetZ = playerZ;
      vehicles.forEach((v, i) => {
        v.z += v.velocity * dt - playerDelta;
        // Recycle: fall out one end, re-enter from the other, out of sight in the fog or behind the camera.
        if (v.z < -AHEAD) v.z = BEHIND - rand() * 30;
        else if (v.z > BEHIND) v.z = -AHEAD + rand() * 40;
        const z = playerZ + v.z;
        matrix.makeTranslation(v.x, 0, z);
        if (!v.eastbound) matrix.multiply(flip);
        bodies.setMatrixAt(i, matrix);
        cabins.setMatrixAt(i, matrix);
        const lz = z + 2.2;
        lightPositions.set([v.x - 0.7, 0.85, lz, v.x + 0.7, 0.85, lz], i * 6);
      });
      bodies.instanceMatrix.needsUpdate = true;
      cabins.instanceMatrix.needsUpdate = true;
      lightGeometry.getAttribute('position').needsUpdate = true;
    },
  };
}
