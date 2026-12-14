/** Drizzy's Crib: a walkaround easter egg at /drizzy-crib. No score, no goal. */
import * as THREE from 'three';
import { loadCar, loadSettings } from '../storage';
import { heightAt, slide, zoneAt } from './collide';
import { Controls } from './controls';
import { buildHouse, type RoomZone, type Thing } from './house';
import { RoomRadio } from './radio';
import { Sfx } from './sfx';
import './crib.css';

const EYE = 1.7;
const RADIUS = 0.38;
const WALK = 4.6;
const RUN = 8;
const FOUND_KEY = 'lnd:crib-found';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function loadFound(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FOUND_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveFound(found: Set<string>): void {
  try {
    window.localStorage.setItem(FOUND_KEY, JSON.stringify([...found]));
  } catch {
    /* storage unavailable: finds last for this visit only */
  }
}

function boot(): void {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const fx = document.getElementById('fx')!;
  const app = document.getElementById('app')!;
  const settings = loadSettings();
  fx.classList.toggle('plain', !settings.scanlines);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    app.append(el('p', 'crib-fail', 'This needs WebGL, which this browser has turned off.'));
    return;
  }
  renderer.setPixelRatio(1);

  const sfx = new Sfx();
  const house = buildHouse(sfx, loadCar());
  const scene = house.scene;
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 900);
  camera.rotation.order = 'YXZ';
  const ambient = new THREE.AmbientLight(0xffd9a0, 1.5);
  const sky = new THREE.HemisphereLight(0x5a6aa8, 0x2a2018, 0.9);
  const carried = new THREE.PointLight(0xffd9a0, 12, 20, 1.2);
  scene.add(ambient, sky, carried);

  // --- Interface ---------------------------------------------------------------
  const hud = el('div', 'crib-hud');
  hud.hidden = true;
  const roomName = el('div', 'crib-room');
  roomName.setAttribute('data-testid', 'room');
  const finds = el('div', 'crib-finds');
  finds.setAttribute('data-testid', 'finds');
  const back = el('a', 'crib-back', '← Back to the drive');
  back.href = '/';
  const top = el('div', 'crib-top');
  top.append(roomName, finds, back);
  const dot = el('div', 'crib-dot');
  const caption = el('p', 'crib-caption');
  caption.setAttribute('data-testid', 'caption');
  caption.setAttribute('role', 'status');
  caption.hidden = true;
  const prompt = el('button', 'crib-prompt');
  prompt.type = 'button';
  prompt.setAttribute('data-testid', 'prompt');
  prompt.hidden = true;
  const brim = el('div', 'crib-brim');
  brim.hidden = true;
  const knob = el('div', 'crib-knob');
  knob.hidden = true;
  const radioRoot = el('div');
  hud.append(brim, top, dot, caption, prompt, radioRoot, knob);

  const intro = el('div', 'crib-intro');
  const card = el('div', 'crib-card');
  const enter = el('button', 'crib-enter', 'Walk in');
  enter.type = 'button';
  const touch = window.matchMedia('(pointer: coarse)').matches;
  card.append(
    el('p', 'crib-kicker', 'You found the secret level'),
    el('h1', '', "Drizzy's Crib"),
    el('p', 'crib-blurb', 'No score. No timer. Open the doors, open the drawers, see what he left lying around.'),
    el(
      'p',
      'crib-keys',
      touch
        ? 'Left thumb to walk. Drag on the right to look. Tap the button to open things.'
        : 'WASD or arrows to walk. Mouse to look. E to open things. Shift to run. Esc frees the mouse.',
    ),
    enter,
    el(
      'p',
      'crib-fine',
      'An unofficial fan parody. A low-poly impression built from publicly published photos and videos, not a floor plan. Not affiliated with or endorsed by Drake, OVO, Spotify or anyone who appears in it.',
    ),
  );
  intro.append(card);
  const introBack = el('a', 'crib-back solo', '← Back to the drive');
  introBack.href = '/';
  intro.append(introBack);
  app.append(hud, intro);

  const controls = new Controls(canvas, knob);
  const radio = new RoomRadio(radioRoot);
  radio.onNeedPointer = () => controls.releasePointer();
  house.onHat = (worn) => (brim.hidden = !worn);

  const found = loadFound();
  const showFinds = () => {
    const count = house.eggs.filter((egg) => found.has(egg)).length;
    finds.textContent = `Found ${count} of ${house.eggs.length}`;
  };
  showFinds();

  let captionTimer = 0;
  const say = (line: string) => {
    if (!line) return;
    caption.textContent = line;
    caption.hidden = false;
    window.clearTimeout(captionTimer);
    captionTimer = window.setTimeout(() => (caption.hidden = true), 5200);
  };

  // --- State -----------------------------------------------------------------------
  const pos = { x: house.spawn.x, y: 0, z: house.spawn.z };
  controls.yaw = house.spawn.yaw;
  let target: Thing | null = null;
  let zone: RoomZone | null = null;
  let bob = 0;
  const lightColor = new THREE.Color(0xffb070);
  const lightGoal = new THREE.Color(0xffb070);
  let level = 0.8;

  const use = () => {
    if (!target) return;
    const line = target.use();
    if (target.egg && !found.has(target.egg)) {
      found.add(target.egg);
      saveFound(found);
      showFinds();
    }
    say(line);
  };
  controls.onInteract = use;
  prompt.addEventListener('click', use);

  enter.addEventListener('click', () => {
    intro.hidden = true;
    hud.hidden = false;
    controls.enabled = true;
    sfx.start();
    say('The gate was open. Probably fine.');
  });

  const pickTarget = (): Thing | null => {
    const fx_ = -Math.sin(controls.yaw);
    const fz = -Math.cos(controls.yaw);
    let best: Thing | null = null;
    let bestScore = -Infinity;
    for (const item of house.things) {
      const dx = item.x - pos.x;
      const dz = item.z - pos.z;
      const distance = Math.hypot(dx, dz);
      if (distance > item.reach || Math.abs(item.y - (pos.y + 1.2)) > 2.3) continue;
      const facing = distance < 0.6 ? 1 : (dx * fx_ + dz * fz) / distance;
      if (facing < 0.55) continue;
      const score = facing * 2 - distance / item.reach;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  };

  const enterZone = (next: RoomZone | null) => {
    zone = next;
    roomName.textContent = next?.name ?? 'The Grounds';
    radio.setTrack(next?.track ?? null);
    lightGoal.set(next?.light ?? 0x8090c0);
  };
  enterZone(zoneAt(house.zones, pos.x, pos.z, pos.y));

  // --- Loop ------------------------------------------------------------------------------
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const scale = Math.min(1, 480 / Math.min(w, h));
    renderer.setSize(Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale)), false);
    camera.aspect = w / h;
    camera.fov = h > w ? 86 : 72;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let time = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;

    const input = controls.read(dt);
    const speed = input.run ? RUN : WALK;
    const sin = Math.sin(controls.yaw);
    const cos = Math.cos(controls.yaw);
    const dx = (-sin * input.forward + cos * input.strafe) * speed * dt;
    const dz = (-cos * input.forward - sin * input.strafe) * speed * dt;
    const next = slide(pos.x, pos.z, dx, dz, RADIUS, house.colliders, pos.y);
    const moved = Math.hypot(next.x - pos.x, next.z - pos.z);
    pos.x = next.x;
    pos.z = next.z;
    pos.y = heightAt(pos.x, pos.z, pos.y, house.ramps, house.levels);
    bob += moved * 1.9;

    const here = zoneAt(house.zones, pos.x, pos.z, pos.y);
    if (here !== zone) enterZone(here);
    lightColor.lerp(lightGoal, Math.min(1, dt * 3));
    level += ((zone?.level ?? 0.7) - level) * Math.min(1, dt * 3);
    ambient.color.copy(lightColor);
    ambient.intensity = 1.5 * level;
    carried.color.copy(lightColor);
    carried.intensity = 12 * level;

    house.update(time, dt, pos.x, pos.z);
    camera.position.set(pos.x, pos.y + EYE + Math.sin(bob) * 0.035, pos.z);
    camera.rotation.set(controls.pitch, controls.yaw, 0);
    carried.position.set(pos.x, pos.y + EYE + 0.5, pos.z);

    const picked = controls.enabled ? pickTarget() : null;
    if (picked !== target || (picked && prompt.dataset.label !== picked.label())) {
      target = picked;
      prompt.hidden = !picked;
      dot.classList.toggle('hot', Boolean(picked));
      if (picked) {
        const label = picked.label();
        prompt.dataset.label = label;
        prompt.replaceChildren(el('kbd', '', touch ? 'TAP' : 'E'), el('span', '', label));
      }
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // A small handle for automated tests, and for the curious.
  (window as unknown as { __crib: unknown }).__crib = {
    go(x: number, z: number, yaw = controls.yaw, pitch = 0, y = 0) {
      pos.x = x;
      pos.y = y;
      pos.z = z;
      controls.yaw = yaw;
      controls.pitch = pitch;
    },
    use,
    where: () => ({ x: pos.x, y: pos.y, z: pos.z, yaw: controls.yaw, room: zone?.id ?? null, target: target?.id ?? null }),
    things: () => house.things.map((item) => ({ id: item.id, x: item.x, y: item.y, z: item.z, reach: item.reach, egg: item.egg ?? null })),
    colliders: () => house.colliders.map((c) => ({ ...c })),
  };
}

boot();
