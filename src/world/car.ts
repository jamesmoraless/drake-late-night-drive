/** The player's car: an original boxy low-poly coupe, plus its lights and exhaust effects. */
import * as THREE from 'three';
import { flat, fogFade } from './materials';
import { glowTexture, headlightTexture } from './textures';

export interface Car {
  group: THREE.Group;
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

export function buildCar(): Car {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const sprite = glowTexture();

  const paint = flat(0xe9e4d8, { emissive: 0x15120e });
  const trim = flat(0x15161c);
  const glass = flat(0x0c1424, { emissive: 0x060a14 });

  // The car points toward -Z.
  const lower = new THREE.Mesh(taperedBox(1.96, 0.62, 4.5, 0.94, 0.97), paint);
  lower.position.y = 0.62;
  const hood = new THREE.Mesh(taperedBox(1.84, 0.16, 1.5, 0.92, 0.9, -0.04), paint);
  hood.position.set(0, 1.0, -1.42);
  const cabin = new THREE.Mesh(taperedBox(1.74, 0.56, 2.3, 0.78, 0.62, 0.12), glass);
  cabin.position.set(0, 1.2, 0.32);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.07, 1.42), paint);
  roof.position.set(0, 1.5, 0.44);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 4.3), trim);
  skirt.position.y = 0.3;
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.07, 0.36), paint);
  spoiler.position.set(0, 1.19, 2.08);
  body.add(lower, hood, cabin, roof, skirt, spoiler);
  for (const x of [-0.76, 0.76]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.2), trim);
    strut.position.set(x, 1.05, 2.06);
    body.add(strut);
  }

  const wheelGeometry = new THREE.CylinderGeometry(0.37, 0.37, 0.3, 8);
  wheelGeometry.rotateZ(Math.PI / 2);
  const wheelMaterial = flat(0x0c0c10);
  const hubMaterial = flat(0x9a9ea8);
  const wheels: THREE.Mesh[] = [];
  for (const [x, z] of [[-0.92, -1.42], [0.92, -1.42], [-0.92, 1.42], [0.92, 1.42]] as const) {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.position.set(x, 0.37, z);
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.3), hubMaterial);
    hub.position.x = Math.sign(x) * 0.15;
    wheel.add(hub);
    wheels.push(wheel);
    group.add(wheel);
  }

  // Taillights: a full-width light bar with brighter clusters at the corners.
  const tailMaterial = new THREE.MeshBasicMaterial({ color: 0xff1a12 });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.05), tailMaterial);
  tailBar.position.set(0, 0.86, 2.21);
  body.add(tailBar);
  for (const x of [-0.72, 0.72]) {
    const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.06), tailMaterial);
    cluster.position.set(x, 0.84, 2.21);
    body.add(cluster);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.03), new THREE.MeshBasicMaterial({ color: 0xbfc4d0 }));
  plate.position.set(0, 0.58, 2.24);
  body.add(plate);
  const headMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
  for (const x of [-0.7, 0.7]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.06), headMaterial);
    lamp.position.set(x, 0.8, -2.2);
    body.add(lamp);
  }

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
  body.add(points([-0.72, 0.86, 2.3, 0.72, 0.86, 2.3], tailGlowMaterial));
  const hazardMaterial = glowMaterial(0xffa51e, 2.4);
  hazardMaterial.opacity = 0;
  body.add(points([-0.95, 0.8, 2.25, 0.95, 0.8, 2.25, -0.95, 0.78, -2.2, 0.95, 0.78, -2.2], hazardMaterial));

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
  wash.position.set(0, 0.05, 3.6);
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
  beam.position.set(0, 0.06, -11.6);
  group.add(beam);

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
    const side = Math.random() < 0.5 ? -0.55 : 0.55;
    particlePositions.set(kind === 0 ? [side, 0.38, 2.35] : [(Math.random() - 0.5) * 1.2, 1.0, -1.9], i * 3);
    particleVelocity.set(
      kind === 0
        ? [(Math.random() - 0.5) * 0.8, Math.random() * 0.5, 7 + Math.random() * 5]
        : [(Math.random() - 0.5) * 0.9, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6],
      i * 3,
    );
  };

  let wheelSpin = 0;
  return {
    group,
    update(time, dt, speed, boost, stalled) {
      wheelSpin -= (speed * dt) / 0.37;
      for (const wheel of wheels) wheel.rotation.x = wheelSpin;

      // Body language: idle shake, squat under acceleration, a lurch when it stalls.
      const idle = speed < 0.5 ? Math.sin(time * 38) * 0.006 : 0;
      body.position.y = idle + Math.sin(time * 9) * 0.004 * Math.min(1, speed / 20);
      const targetPitch = stalled ? -0.03 : boost * 0.035;
      body.rotation.x += (targetPitch - body.rotation.x) * Math.min(1, dt * 6);
      body.rotation.z = Math.sin(time * 1.7) * 0.004 * Math.min(1, speed / 30);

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
