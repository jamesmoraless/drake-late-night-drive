/**
 * The static world: the elevated Gardiner, the lake, and the skyline from
 * Humber Bay to the CN Tower. Everything is low-poly, flat-shaded and built
 * from code. Depictions of real landmarks are original geometry.
 */
import * as THREE from 'three';
import { mulberry32 } from '../../shared/daily';
import { ROUTE_KM, SIGNS } from '../../shared/route';
import {
  GROUND_Y,
  LAMP_SPACING,
  UNITS_PER_KM,
  WATER_Y,
  flat,
  fogCull,
  fogFade,
  glow,
  zOfKm,
} from './materials';
import {
  FOG_COLOR,
  concreteTexture,
  facadeTextures,
  glowTexture,
  grassTexture,
  roadTexture,
  signTexture,
  skyTexture,
  waterTexture,
  type FacadeKind,
} from './textures';

const ROAD_START_Z = 260;
const ROAD_END_Z = zOfKm(ROUTE_KM) - 700;
const ROAD_LENGTH = ROAD_START_Z - ROAD_END_Z;
const ROAD_MID_Z = (ROAD_START_Z + ROAD_END_Z) / 2;

/** Where the tower stands: just past the end of the route, north of the highway. */
export const TOWER_POSITION = new THREE.Vector3(-58, GROUND_Y, zOfKm(ROUTE_KM) - 78);
export const TOWER_HEIGHT = 330;

export interface World {
  update(time: number, dt: number, carZ: number, camera: THREE.Camera): void;
}

/** Accumulates textured boxes into one draw call. */
class BoxBatch {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  private quad(p: number[][], n: [number, number, number], uv: number[][], c: THREE.Color) {
    const base = this.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      this.positions.push(p[i]![0]!, p[i]![1]!, p[i]![2]!);
      this.normals.push(n[0], n[1], n[2]);
      this.uvs.push(uv[i]![0]!, uv[i]![1]!);
      this.colors.push(c.r, c.g, c.b);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Four walls of a box. Window cells are 4 units wide and 3.5 tall (8 cells per texture tile). */
  walls(cx: number, y0: number, cz: number, w: number, h: number, d: number, tint: THREE.Color, rand: () => number) {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const y1 = y0 + h;
    const uo = Math.floor(rand() * 8) / 8;
    const vo = Math.floor(rand() * 8) / 8;
    const cells = (len: number) => Math.max(1, Math.round(len / 4)) / 8;
    const floors = Math.max(1, Math.round(h / 3.5)) / 8;
    const uv = (len: number) => [
      [uo, vo],
      [uo + cells(len), vo],
      [uo + cells(len), vo + floors],
      [uo, vo + floors],
    ];
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], uv(d), tint);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], uv(d), tint);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], uv(w), tint);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], uv(w), tint);
  }

  roof(cx: number, y: number, cz: number, w: number, d: number, tint: THREE.Color) {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], uv, tint);
  }

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  }
}

/** Soft additive dots: lamp glows, window sparkle, beacons. */
function pointCloud(
  positions: number[],
  color: number | number[],
  size: number,
  sprite: THREE.Texture,
  fog = true,
): THREE.Points {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    size,
    map: sprite,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog,
  });
  if (Array.isArray(color)) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    material.vertexColors = true;
  } else {
    material.color.set(color);
  }
  if (fog) fogFade(material);
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

export function buildWorld(scene: THREE.Scene): World {
  const rand = mulberry32(416);
  const sprite = glowTexture();
  const range = (a: number, b: number) => a + rand() * (b - a);

  scene.fog = new THREE.Fog(FOG_COLOR, 50, 560);
  scene.background = new THREE.Color(FOG_COLOR);

  // --- Sky -----------------------------------------------------------------
  const sky = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4200, 16, 12),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -10;
  sky.add(dome);
  const stars: number[] = [];
  for (let i = 0; i < 420; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(range(0.12, 1));
    stars.push(3900 * Math.sin(phi) * Math.cos(theta), 3900 * Math.cos(phi), 3900 * Math.sin(phi) * Math.sin(theta));
  }
  const starPoints = pointCloud(stars, 0xcfd8ff, 26, sprite, false);
  starPoints.renderOrder = -9;
  sky.add(starPoints);
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(95, 12),
    new THREE.MeshBasicMaterial({ color: 0xe8e2c8, fog: false, depthWrite: false }),
  );
  moon.position.set(1250, 1050, -3600);
  moon.lookAt(0, 0, 0);
  moon.renderOrder = -8;
  sky.add(moon);
  scene.add(sky);

  // --- Lights --------------------------------------------------------------
  scene.add(new THREE.AmbientLight(0x4a5690, 1.5));
  scene.add(new THREE.HemisphereLight(0x33448a, 0x5a3418, 1.3));
  const moonLight = new THREE.DirectionalLight(0x8ea4e6, 1.1);
  moonLight.position.set(0.6, 1, 0.5);
  scene.add(moonLight);
  // Two sodium lights hop between the nearest lamp posts as the car moves.
  const lampLights = [0, 1].map(() => {
    const light = new THREE.PointLight(0xff9a3c, 130, 70, 1.6);
    scene.add(light);
    return light;
  });

  // --- Highway deck --------------------------------------------------------
  const roadMap = roadTexture();
  roadMap.repeat.set(1, ROAD_LENGTH / 12);
  const deck = box(26, 1.4, ROAD_LENGTH, flat(0xffffff, { map: roadMap }), 0, -0.7, ROAD_MID_Z);
  scene.add(deck);

  const concrete = concreteTexture();
  concrete.repeat.set(ROAD_LENGTH / 6, 1);
  const barrierMaterial = flat(0xb0aca4, { map: concrete });
  for (const [x, w] of [[-12.9, 0.7], [0, 0.9], [12.9, 0.7]] as const) {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(ROAD_LENGTH, 1.1, w), barrierMaterial);
    barrier.rotation.y = Math.PI / 2;
    barrier.position.set(x, 0.55, ROAD_MID_Z);
    scene.add(barrier);
  }
  // Guardrails on top of the outer barriers.
  const railMaterial = flat(0x7c8088);
  for (const x of [-12.9, 12.9]) {
    scene.add(box(0.12, 0.14, ROAD_LENGTH, railMaterial, x, 1.75, ROAD_MID_Z));
    scene.add(box(0.12, 0.14, ROAD_LENGTH, railMaterial, x, 1.42, ROAD_MID_Z));
  }
  const railPostCount = Math.floor(ROAD_LENGTH / 8);
  const railPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.75, 0.14), railMaterial, railPostCount * 2);
  const pillarCount = Math.floor(ROAD_LENGTH / 44);
  const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 9.4, 3.2), flat(0x77736c), pillarCount * 2);
  const m = new THREE.Matrix4();
  for (let i = 0; i < railPostCount; i++) {
    m.setPosition(-12.9, 1.45, ROAD_START_Z - i * 8);
    railPosts.setMatrixAt(i * 2, m);
    m.setPosition(12.9, 1.45, ROAD_START_Z - i * 8);
    railPosts.setMatrixAt(i * 2 + 1, m);
  }
  for (let i = 0; i < pillarCount; i++) {
    m.setPosition(-7, GROUND_Y + 4.3, ROAD_START_Z - i * 44);
    pillars.setMatrixAt(i * 2, m);
    m.setPosition(7, GROUND_Y + 4.3, ROAD_START_Z - i * 44);
    pillars.setMatrixAt(i * 2 + 1, m);
  }
  railPosts.frustumCulled = false;
  pillars.frustumCulled = false;
  scene.add(railPosts, pillars);

  // --- Streetlights --------------------------------------------------------
  const lampCount = Math.floor(ROAD_LENGTH / LAMP_SPACING);
  const poleMaterial = flat(0x4a4d55);
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 11, 0.32), poleMaterial, lampCount);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(9.4, 0.2, 0.24), poleMaterial, lampCount);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 0.22, 0.6), glow(0xffb057), lampCount * 2);
  const poolGeometry = new THREE.PlaneGeometry(15, 20);
  poolGeometry.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(
    poolGeometry,
    fogFade(
      new THREE.MeshBasicMaterial({
        map: sprite,
        color: 0xff8a2a,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
    lampCount * 2,
  );
  const lampGlow: number[] = [];
  for (let i = 0; i < lampCount; i++) {
    const z = ROAD_START_Z - 10 - i * LAMP_SPACING;
    m.setPosition(0, 6.5, z);
    poles.setMatrixAt(i, m);
    m.setPosition(0, 11.9, z);
    arms.setMatrixAt(i, m);
    for (const [j, x] of [-4.3, 4.3].entries()) {
      m.setPosition(x, 11.72, z);
      heads.setMatrixAt(i * 2 + j, m);
      m.setPosition(x * 1.5, 0.04, z);
      pools.setMatrixAt(i * 2 + j, m);
      lampGlow.push(x, 11.5, z);
    }
  }
  for (const mesh of [poles, arms, heads, pools]) mesh.frustumCulled = false;
  scene.add(poles, arms, heads, pools, pointCloud(lampGlow, 0xffa24a, 6.5, sprite));

  // --- Ground, shoreline, lake --------------------------------------------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, ROAD_LENGTH + 600), flat(0x0b0e19));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-686, GROUND_Y, ROAD_MID_Z);
  scene.add(ground);

  const water = waterTexture();
  water.repeat.set(60, 140);
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, ROAD_LENGTH + 600),
    fogCull(new THREE.MeshLambertMaterial({ map: water, color: 0xaab4ff, emissive: 0x141c3c, emissiveMap: water })),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(814, WATER_Y, ROAD_MID_Z);
  scene.add(lake);

  const grass = grassTexture();
  grass.repeat.set(2, ROAD_LENGTH / 8);
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(14, ROAD_LENGTH + 600), flat(0xffffff, { map: grass }));
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(21, GROUND_Y, ROAD_MID_Z);
  scene.add(shore);
  // Wider land where the condos stand south of the highway.
  const landMaterial = flat(0x0d101b);
  const HUMBER_END = zOfKm(1.15);
  const QUAY_START = zOfKm(5.3);
  const landA = new THREE.Mesh(new THREE.PlaneGeometry(110, ROAD_START_Z + 300 - HUMBER_END), landMaterial);
  landA.rotation.x = -Math.PI / 2;
  landA.position.set(69, GROUND_Y + 0.05, (ROAD_START_Z + 300 + HUMBER_END) / 2);
  const landB = new THREE.Mesh(new THREE.PlaneGeometry(96, QUAY_START - ROAD_END_Z + 300), landMaterial);
  landB.rotation.x = -Math.PI / 2;
  landB.position.set(62, GROUND_Y + 0.05, (QUAY_START + ROAD_END_Z - 300) / 2);
  scene.add(landA, landB);

  // --- Buildings -----------------------------------------------------------
  const kinds: FacadeKind[] = ['condo', 'office', 'lowrise'];
  const batches = new Map<FacadeKind, BoxBatch>(kinds.map((k) => [k, new BoxBatch()]));
  const roofs = new BoxBatch();
  const beacons: number[] = [];
  const cityLights: number[] = [];
  const cityLightColors: number[] = [];
  const tint = new THREE.Color();

  const addBuilding = (kind: FacadeKind, cx: number, cz: number, w: number, h: number, d: number) => {
    const shade = range(0.75, 1.15);
    tint.setRGB(shade, shade, shade * range(0.95, 1.1));
    batches.get(kind)!.walls(cx, GROUND_Y, cz, w, h, d, tint, rand);
    roofs.roof(cx, GROUND_Y + h, cz, w, d, tint);
    if (h > 55 && rand() < 0.5) {
      // Stepped crown.
      const cw = w * range(0.45, 0.7);
      const cd = d * range(0.45, 0.7);
      const ch = range(5, 14);
      batches.get(kind)!.walls(cx, GROUND_Y + h, cz, cw, ch, cd, tint, rand);
      roofs.roof(cx, GROUND_Y + h + ch, cz, cw, cd, tint);
      if (h > 85) beacons.push(cx, GROUND_Y + h + ch + 1.5, cz);
    } else if (h > 85) {
      beacons.push(cx, GROUND_Y + h + 1.5, cz);
    }
  };

  /** Building style for a stretch of the route. Heights are in world units above the ground plane. */
  const zone = (km: number) => {
    if (km < 1.15) return { kind: 'condo' as FacadeKind, h: [55, 125], gap: [6, 20], rightLand: true, rightH: [45, 100] };
    if (km < 2.6) return { kind: 'lowrise' as FacadeKind, h: [15, 34], gap: [8, 26], rightLand: false, rightH: [0, 0] };
    if (km < 3.8) return { kind: 'lowrise' as FacadeKind, h: [16, 40], gap: [8, 24], rightLand: false, rightH: [0, 0] };
    if (km < 5.0) return { kind: 'office' as FacadeKind, h: [18, 46], gap: [10, 26], rightLand: false, rightH: [0, 0] };
    if (km < 6.4) return { kind: 'condo' as FacadeKind, h: [60, 140], gap: [5, 16], rightLand: km > 5.3, rightH: [40, 95] };
    return { kind: 'office' as FacadeKind, h: [90, 210], gap: [4, 12], rightLand: true, rightH: [50, 120] };
  };

  /** Keep-out areas for landmarks, as [kmFrom, kmTo, minX] on the north side. */
  const reserved: [number, number, number][] = [
    [3.8, 5.0, -150], // Exhibition grounds
    [5.05, 5.6, -120], // Fort York
    [7.15, 8.6, -150], // Rogers Centre + CN Tower
  ];
  const blocked = (km: number, x: number) => reserved.some(([a, b, minX]) => km >= a && km <= b && x > minX);

  for (let row = 0; row < 4; row++) {
    let z = ROAD_START_Z + 120;
    while (z > ROAD_END_Z) {
      const km = -z / UNITS_PER_KM;
      const style = zone(Math.max(0, Math.min(ROUTE_KM + 1.5, km)));
      const w = range(16, 34);
      const d = range(16, 36);
      const depthFactor = row === 0 ? 0.8 : 1 + row * 0.12;
      const h = range(style.h[0]!, style.h[1]!) * depthFactor;
      const x = -(24 + row * 44 + range(0, 16)) - w / 2;
      const mixed: FacadeKind = rand() < 0.22 ? kinds[Math.floor(rand() * 3)]! : style.kind;
      if (!blocked(km, x + w / 2)) addBuilding(h < 22 ? 'lowrise' : mixed, x, z - d / 2, w, h, d);
      z -= d + range(style.gap[0]!, style.gap[1]!);
    }
  }
  for (let row = 0; row < 2; row++) {
    let z = ROAD_START_Z + 120;
    while (z > ROAD_END_Z) {
      const km = -z / UNITS_PER_KM;
      const style = zone(Math.max(0, Math.min(ROUTE_KM + 1.5, km)));
      const w = range(16, 30);
      const d = range(16, 32);
      if (style.rightLand) {
        const h = range(style.rightH[0]!, style.rightH[1]!) * (row === 0 ? 0.85 : 1.1);
        addBuilding(rand() < 0.75 ? 'condo' : 'office', 32 + row * 40 + range(0, 10) + w / 2, z - d / 2, w, h, d);
      }
      z -= d + range(style.gap[0]!, style.gap[1]! + 8);
    }
  }

  kinds.forEach((kind, i) => {
    const { map, emissive } = facadeTextures(kind, 100 + i);
    const material = fogCull(
      new THREE.MeshLambertMaterial({
        map,
        emissiveMap: emissive,
        emissive: 0xffffff,
        emissiveIntensity: 1.25,
        vertexColors: true,
      }),
    );
    scene.add(batches.get(kind)!.build(material));
  });
  scene.add(roofs.build(fogCull(new THREE.MeshLambertMaterial({ color: 0x141824, vertexColors: true }))));

  // Street-level sparkle below the deck.
  for (let i = 0; i < 1500; i++) {
    const z = range(ROAD_END_Z, ROAD_START_Z + 200);
    const km = -z / UNITS_PER_KM;
    const right = rand() < 0.2 && zone(Math.max(0, km)).rightLand;
    cityLights.push(right ? range(24, 100) : -range(16, 520), GROUND_Y + range(0.6, 5), z);
    const warm = rand() < 0.75;
    cityLightColors.push(1, warm ? 0.62 : 0.95, warm ? 0.25 : 0.9);
  }
  scene.add(pointCloud(cityLights, cityLightColors, 4.2, sprite));

  // --- Trees along the lakeshore ------------------------------------------
  const treeSpots: [number, number, number][] = [];
  for (let z = zOfKm(1.15); z > QUAY_START; z -= range(7, 22)) treeSpots.push([range(16, 27), z, range(0.8, 1.5)]);
  for (let i = 0; i < 46; i++) treeSpots.push([-range(26, 140), zOfKm(range(3.85, 5.55)), range(0.9, 1.6)]);
  const canopy = new THREE.InstancedMesh(new THREE.ConeGeometry(3.4, 8, 5), flat(0x1a3a26), treeSpots.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.5, 3, 4), flat(0x2b2018), treeSpots.length);
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  treeSpots.forEach(([x, z, s], i) => {
    scale.set(s, s, s);
    canopy.setMatrixAt(i, m.compose(position.set(x, GROUND_Y + 6.5 * s, z), quaternion, scale));
    trunks.setMatrixAt(i, m.compose(position.set(x, GROUND_Y + 1.5 * s, z), quaternion, scale));
  });
  canopy.frustumCulled = false;
  trunks.frustumCulled = false;
  scene.add(canopy, trunks);

  // --- Ontario Place: a geodesic dome and pods on stilts over the lake ------
  const ontarioPlace = new THREE.Group();
  const geodesic = new THREE.Mesh(new THREE.IcosahedronGeometry(21, 1), flat(0xdfe6f2, { emissive: 0x27304a }));
  geodesic.position.set(0, 17, 0);
  ontarioPlace.add(geodesic);
  const podFacade = facadeTextures('office', 77);
  const podMaterial = fogCull(
    new THREE.MeshLambertMaterial({ map: podFacade.map, emissiveMap: podFacade.emissive, emissive: 0xffffff, color: 0xdddddd }),
  );
  const stilt = flat(0x8c9098);
  for (const [px, pz] of [[-52, -70], [-20, -110], [20, -150]] as const) {
    ontarioPlace.add(box(30, 9, 30, podMaterial, px, 15, pz));
    for (const [sx, sz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]] as const) {
      ontarioPlace.add(box(1.4, 11, 1.4, stilt, px + sx, 5, pz + sz));
    }
  }
  ontarioPlace.add(box(3, 1.2, 150, stilt, -34, 9, -70));
  ontarioPlace.position.set(92, WATER_Y, zOfKm(2.95));
  scene.add(ontarioPlace);

  // --- Exhibition grounds --------------------------------------------------
  const sandstone = flat(0xcdbb96, { emissive: 0x3a2c14 });
  const gate = new THREE.Group();
  gate.add(box(6, 20, 6, sandstone, -9, 10, 0), box(6, 20, 6, sandstone, 9, 10, 0), box(26, 5, 7, sandstone, 0, 22.5, 0));
  for (let i = 0; i < 7; i++) {
    for (const side of [-1, 1]) gate.add(box(1.4, 12, 1.4, sandstone, side * (17 + i * 5), 6, 0));
  }
  for (const side of [-1, 1]) gate.add(box(34, 2, 3, sandstone, side * 32, 13, 0));
  const finial = new THREE.Mesh(new THREE.ConeGeometry(2.2, 7, 4), sandstone);
  finial.position.set(0, 28.5, 0);
  gate.add(finial);
  gate.position.set(-50, GROUND_Y, zOfKm(4.85));
  gate.rotation.y = Math.PI / 2;
  scene.add(gate);

  const wheel = new THREE.Group();
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(22, 0.5, 4, 20), flat(0x9aa0b4, { emissive: 0x20243a }));
  wheel.add(wheelRim);
  const wheelLights: number[] = [];
  const wheelColors: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const spoke = box(0.3, 22, 0.3, flat(0x7d8296), Math.sin(a) * 11, Math.cos(a) * 11, 0);
    spoke.rotation.z = -a;
    wheel.add(spoke);
    wheel.add(box(2.4, 2.2, 2.4, flat([0xd9483b, 0xe8b23a, 0x3f8fd6][i % 3]!), Math.sin(a) * 22, Math.cos(a) * 22, 0));
    for (let k = 0; k < 2; k++) {
      const b = a + (k * Math.PI) / 10;
      wheelLights.push(Math.sin(b) * 22, Math.cos(b) * 22, 0);
      const c = new THREE.Color([0xff4fa0, 0xffd24a, 0x52c8ff][(i + k) % 3]!);
      wheelColors.push(c.r, c.g, c.b);
    }
  }
  wheel.add(pointCloud(wheelLights, wheelColors, 7, sprite));
  wheel.position.set(-88, GROUND_Y + 27, zOfKm(4.2));
  wheel.rotation.y = Math.PI / 2 - 0.5;
  const wheelLegs = flat(0x6c7186);
  for (const side of [-1, 1]) {
    const leg = box(0.8, 30, 0.8, wheelLegs, -88, GROUND_Y + 13.5, zOfKm(4.2) + side * 7);
    leg.rotation.x = side * 0.26;
    scene.add(leg);
  }
  scene.add(wheel);

  const turbine = new THREE.Group();
  const turbineMast = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.8, 62, 6), flat(0xd4d8e0, { emissive: 0x1a1e2c }));
  turbineMast.position.y = 31;
  turbine.add(turbineMast, box(3, 2.6, 5, flat(0xd4d8e0), 0, 63, 0));
  const blades = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.add(box(1.5, 26, 0.4, flat(0xe4e8f0, { emissive: 0x20243a }), 0, 13, 0));
    arm.rotation.z = (i / 3) * Math.PI * 2;
    blades.add(arm);
  }
  blades.position.set(0, 63, 3);
  turbine.add(blades);
  turbine.position.set(-128, GROUND_Y, zOfKm(3.95));
  scene.add(turbine);
  beacons.push(-128, GROUND_Y + 66, zOfKm(3.95));

  const beaconPoints = pointCloud(beacons, 0xff2a1e, 9, sprite);
  scene.add(beaconPoints);

  const hallFacade = facadeTextures('lowrise', 55);
  const hallMaterial = fogCull(
    new THREE.MeshLambertMaterial({ map: hallFacade.map, emissiveMap: hallFacade.emissive, emissive: 0xffffff }),
  );
  scene.add(box(70, 15, 56, hallMaterial, -100, GROUND_Y + 7.5, zOfKm(4.52)));
  const floodlights: number[] = [];
  for (const [fx, fz] of [[-62, -34], [-62, 34], [-138, -34], [-138, 34]] as const) {
    scene.add(box(0.7, 30, 0.7, flat(0x60646e), fx, GROUND_Y + 15, zOfKm(4.52) + fz));
    scene.add(box(5, 2.4, 0.8, glow(0xf4f8ff), fx, GROUND_Y + 30.5, zOfKm(4.52) + fz));
    floodlights.push(fx, GROUND_Y + 30.5, zOfKm(4.52) + fz);
  }
  scene.add(pointCloud(floodlights, 0xdfeaff, 34, sprite));

  // --- Fort York: low earthworks, blockhouses and a flag -------------------
  const fort = new THREE.Group();
  const earth = flat(0x4d5a44, { emissive: 0x141a10 });
  const stone = flat(0xa39a88, { emissive: 0x33291a });
  fort.add(box(84, 4, 4, earth, 0, 2, -40), box(84, 4, 4, earth, 0, 2, 40), box(4, 4, 84, earth, -42, 2, 0), box(4, 4, 84, earth, 42, 2, 0));
  const fortLights: number[] = [];
  for (const [bx, bz] of [[-20, -16], [14, 10], [-10, 24], [24, -22]] as const) {
    fort.add(box(13, 7, 9, stone, bx, 3.5, bz));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9, 5, 4), flat(0x5a3b2e));
    roof.position.set(bx, 9.5, bz);
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.72;
    fort.add(roof);
    fortLights.push(bx + 8, 3, bz + 6);
  }
  fort.add(box(0.4, 26, 0.4, flat(0xd8d8d8), 30, 13, 20));
  fort.add(box(0.2, 4, 7, glow(0xc8342b), 30, 23.5, 16.3));
  fortLights.push(30, 22, 18);
  fort.add(pointCloud(fortLights, 0xffb866, 22, sprite));
  fort.position.set(-74, GROUND_Y, zOfKm(5.32));
  scene.add(fort);

  // --- Rogers Centre: a white low-poly dome -------------------------------
  const stadium = new THREE.Group();
  const stadiumBase = new THREE.Mesh(
    new THREE.CylinderGeometry(46, 48, 18, 16, 1, true),
    flat(0x8f96a6, { emissive: 0x1c2234, side: THREE.DoubleSide }),
  );
  stadiumBase.position.y = 9;
  const stadiumRoof = new THREE.Mesh(
    new THREE.SphereGeometry(46, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    flat(0xe6eaf2, { emissive: 0x2c3350 }),
  );
  stadiumRoof.scale.y = 0.52;
  stadiumRoof.position.y = 18;
  const stadiumRing = new THREE.Mesh(new THREE.TorusGeometry(46.6, 0.7, 4, 24), glow(0x3aa0ff));
  stadiumRing.rotation.x = Math.PI / 2;
  stadiumRing.position.y = 18;
  stadium.add(stadiumBase, stadiumRoof, stadiumRing);
  stadium.position.set(-82, GROUND_Y, zOfKm(7.62));
  scene.add(stadium);

  // --- CN Tower: never fogged, so it is visible from the first kilometre ----
  const tower = new THREE.Group();
  const towerConcrete = new THREE.MeshLambertMaterial({ color: 0x9aa0b0, emissive: 0x2a3048, flatShading: true, fog: false });
  const towerDark = new THREE.MeshLambertMaterial({ color: 0x3a4052, emissive: 0x10131e, flatShading: true, fog: false });
  const part = (rTop: number, rBottom: number, h: number, y: number, sides: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, sides), material);
    mesh.position.y = y + h / 2;
    tower.add(mesh);
    return mesh;
  };
  part(5.5, 15, 192, 0, 6, towerConcrete); // main shaft
  part(18, 12, 6, 190, 12, towerConcrete); // radome
  const podBand = new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false });
  part(20, 18, 4, 196, 12, towerDark);
  part(20, 20, 3.2, 200, 12, podBand); // observation deck windows
  part(19, 20, 3, 203.2, 12, towerDark);
  part(17.5, 19, 2.6, 206.2, 12, podBand); // restaurant level
  part(12, 17.5, 6, 208.8, 12, towerConcrete);
  part(4.2, 5.5, 44, 214.8, 6, towerConcrete); // upper shaft
  part(6.4, 6.4, 4, 250, 8, towerDark); // sky pod
  part(0.7, 2.6, TOWER_HEIGHT - 258.8, 258.8, 4, towerConcrete); // antenna
  // Colour-cycling light strips up the shaft.
  const ledMaterial = new THREE.MeshBasicMaterial({ color: 0xff3d7f, fog: false });
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const bottom = new THREE.Vector3(Math.sin(a) * 15.4, 2, Math.cos(a) * 15.4);
    const top = new THREE.Vector3(Math.sin(a) * 5.9, 190, Math.cos(a) * 5.9);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.2, bottom.distanceTo(top), 1.2), ledMaterial);
    strip.position.copy(bottom).lerp(top, 0.5);
    strip.quaternion.setFromUnitVectors(up, top.clone().sub(bottom).normalize());
    tower.add(strip);
  }
  const towerBeacon = pointCloud([0, TOWER_HEIGHT + 1, 0], 0xff2a1e, 60, sprite, false);
  (towerBeacon.material as THREE.PointsMaterial).sizeAttenuation = false;
  (towerBeacon.material as THREE.PointsMaterial).size = 9;
  tower.add(towerBeacon);
  tower.position.copy(TOWER_POSITION);
  scene.add(tower);

  // --- Overhead signs ------------------------------------------------------
  const gantry = flat(0x5b606b);
  for (const sign of SIGNS) {
    const z = zOfKm(sign.km);
    scene.add(box(0.5, 9, 0.5, gantry, 0.9, 4.5, z), box(0.5, 9, 0.5, gantry, 13.6, 4.5, z));
    scene.add(box(13.2, 0.5, 0.5, gantry, 7.25, 8.6, z), box(13.2, 0.3, 0.3, gantry, 7.25, 7.4, z));
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 3.6),
      fogCull(new THREE.MeshBasicMaterial({ map: signTexture(sign.text, sign.sub), color: 0xc9c9c9 })),
    );
    face.position.set(6.4, 9.4, z + 0.36);
    scene.add(face, box(9.9, 3.9, 0.3, gantry, 6.4, 9.4, z + 0.18));
  }

  // --- Per-frame -----------------------------------------------------------
  const ledColor = new THREE.Color();
  const firstLampZ = ROAD_START_Z - 10;
  return {
    update(time, dt, carZ, camera) {
      sky.position.copy(camera.position);
      wheel.rotation.z += dt * 0.12;
      blades.rotation.z += dt * 0.7;
      water.offset.x = time * 0.004;
      water.offset.y = time * 0.011;
      const blink = Math.sin(time * 2.6) > 0.2 ? 1 : 0.15;
      (beaconPoints.material as THREE.PointsMaterial).opacity = blink;
      (towerBeacon.material as THREE.PointsMaterial).opacity = Math.sin(time * 3.4) > -0.2 ? 1 : 0.1;
      ledColor.setHSL((0.9 + time * 0.006) % 1, 0.9, 0.55);
      ledMaterial.color.copy(ledColor);
      // Snap the two real lights to the lamp posts either side of the car.
      const index = Math.floor((firstLampZ - carZ) / LAMP_SPACING);
      lampLights[0]!.position.set(4.3, 10.5, firstLampZ - index * LAMP_SPACING);
      lampLights[1]!.position.set(4.3, 10.5, firstLampZ - (index + 1) * LAMP_SPACING);
    },
  };
}
