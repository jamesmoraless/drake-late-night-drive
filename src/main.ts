import * as THREE from 'three';
import publicPrompts from 'virtual:prompts';
import { dayNumber, msUntilNextToronto, pickDaily, torontoDate } from '../shared/daily';
import { CARS, DEFAULT_CAR_ID, carById, driveTimeScale, garageStats, isUnlocked, type DaySummary } from '../shared/garage';
import { tierFor, type Tier } from '../shared/rarity';
import { ROUTE_KM, clampToRoute, landmarkAt } from '../shared/route';
import type { DayStats, PublicPrompt } from '../shared/types';
import { SubmitFailure, fetchAnswers, submitAnswer, track } from './api';
import { Radio } from './audio';
import { parseChallenge, shareText } from './share';
import {
  deviceId,
  loadAllDays,
  loadChallenge,
  saveChallenge,
  loadCar,
  loadDay,
  loadMuted,
  loadSettings,
  saveCar,
  saveDay,
  saveMuted,
  saveSettings,
  type AnswerRecord,
  type DayState,
} from './storage';
import './style.css';
import { UI } from './ui';
import { buildCar } from './world/car';
import { CEREMONY, SHAME, buildDriver } from './world/driver';
import { buildGarage } from './world/garage';
import { PLAYER_LANE_X, UNITS_PER_KM, zOfKm } from './world/materials';
import { buildTraffic } from './world/traffic';
import { buildWorld } from './world/world';

type Phase = 'title' | 'garage' | 'prompt' | 'checking' | 'reveal' | 'driving' | 'finish' | 'results';

interface Session {
  archive: boolean;
  date: string;
  prompts: PublicPrompt[];
  answers: AnswerRecord[];
  percentile: number | null;
  finishedPlayers: number;
  stats: DayStats | null;
}

interface Drive {
  from: number;
  to: number;
  start: number;
  duration: number;
  boost: boolean;
  resolve: () => void;
}

/** A finished day under this distance gets the walk of shame. */
const SHAME_KM = 1;
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sumKm = (answers: AnswerRecord[]) =>
  Math.round(clampToRoute(answers.reduce((total, a) => total + a.distanceKm, 0)) * 100) / 100;

function boot(): void {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const fx = document.getElementById('fx')!;
  const ui = new UI(document.getElementById('app')!);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    ui.toast('This game needs WebGL, which this browser has turned off.');
    return;
  }
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 9000);
  const world = buildWorld(scene);
  const garage = buildGarage();
  const driver = buildDriver();
  scene.add(driver.group);
  /** When the tower ceremony began, or null if it is not playing (then he is simply seated). */
  let ceremonyStart: number | null = null;

  // --- Garage: which cars this browser has unlocked ------------------------
  const toSummary = (day: DayState): DaySummary => ({
    date: day.date,
    done: day.done,
    totalKm: sumKm(day.answers),
    rareAnswers: day.answers.filter((a) => a.tier === 'rare' || a.tier === 'legendary').length,
  });
  const stats = () => garageStats(loadAllDays().map(toSummary));
  const savedCar = carById(loadCar());
  let carRecord = isUnlocked(savedCar.unlock_rule, stats()) ? savedCar : carById(DEFAULT_CAR_ID);
  let car = buildCar(carRecord.id);
  car.group.position.set(PLAYER_LANE_X, 0, 0);
  scene.add(car.group);
  const setPlayerCar = (id: string) => {
    if (id === car.id) return;
    scene.remove(car.group);
    carRecord = carById(id);
    car = buildCar(carRecord.id);
    scene.add(car.group);
    saveCar(carRecord.id);
  };
  const traffic = buildTraffic(scene);
  const radio = new Radio();

  // --- State ---------------------------------------------------------------
  const today = torontoDate();
  // Arrived through a friend's "beat my drive" link? Remember it, then tidy the address bar.
  const linked = parseChallenge(location.search);
  if (linked) {
    saveChallenge(linked);
    track('challenge', deviceId());
    try {
      history.replaceState(null, '', location.pathname);
    } catch {
      /* the address just keeps its query */
    }
  }
  const challenge = loadChallenge();
  track('visit', deviceId());
  let phase: Phase = 'title';
  let session: Session = {
    archive: false,
    date: today,
    prompts: pickDaily(today, publicPrompts),
    answers: [],
    percentile: null,
    finishedPlayers: 0,
    stats: null,
  };
  let carKm = 0;
  let speed = 0; // world units per second
  let drive: Drive | null = null;
  let stalledUntil = 0;
  let boost = 0;
  let muted = loadMuted();
  ui.setMuted(muted);

  const tiers = (): Tier[] => session.answers.map((a) => a.tier);

  const persist = (done: boolean) => {
    if (session.archive) return;
    const state: DayState = {
      date: session.date,
      answers: session.answers,
      done,
      percentile: session.percentile,
      finishedPlayers: session.finishedPlayers,
      stats: session.stats,
    };
    saveDay(state);
  };

  // --- Flow ----------------------------------------------------------------
  const showResults = () => {
    phase = 'results';
    const total = sumKm(session.answers);
    ui.showResults(
      {
        date: session.date,
        archive: session.archive,
        answers: session.answers,
        prompts: session.prompts,
        totalKm: total,
        percentile: session.percentile,
        finishedPlayers: session.finishedPlayers,
        stats: session.stats,
        shareText: shareText(session.date, tiers(), total, `${location.origin}${location.pathname}`),
        // A friend's distance only counts as a challenge on the day they drove it: other days have other prompts.
        challengeKm: !session.archive && challenge && challenge.day === dayNumber(session.date) ? challenge.km : null,
        onShared: () => track('share', deviceId()),
        loadAnswers: () => {
          track('answers', deviceId());
          return fetchAnswers(session.date, deviceId());
        },
        msUntilNext: () => msUntilNextToronto(),
      },
      { onArchive: openArchive, onToday: () => startDaily(), onHome: () => showTitle() },
    );
  };

  const nextPrompt = () => {
    phase = 'prompt';
    ui.showPrompt(session.answers.length, session.prompts, tiers(), session.archive);
  };

  const finish = async () => {
    phase = 'finish';
    ui.hidePrompt(tiers(), session.prompts.length);
    persist(true);
    if (!session.archive) track('finish', deviceId());
    radio.finish();
    const towerRun = landmarkAt(carKm).key === 'cn-tower';
    const shameRun = carKm < SHAME_KM;
    if (!towerRun && !shameRun) {
      await sleep(4200);
      showResults();
      return;
    }
    ceremonyStart = performance.now() / 1000;
    const run = ceremonyStart;
    const cue = async (at: number, action: () => void) => {
      await sleep(at * 1000 - (performance.now() / 1000 - run) * 1000);
      if (ceremonyStart === run && phase === 'finish') action();
    };
    if (shameRun) {
      // Under 1 km: the walk of shame. He kicks the tyre, regrets it, and sits on the curb.
      const kick = () => {
        radio.stall();
        stalledUntil = performance.now() / 1000 + 0.45;
      };
      await cue(SHAME.out, () => ui.toast('That is it. He has had enough.'));
      await cue(SHAME.kick1, kick);
      await cue(SHAME.kick2, () => {
        kick();
        ui.toast('Not the car\'s fault.');
      });
      await cue(SHAME.sit, () => ui.toast('Rough night.'));
      await cue(SHAME.total, () => showResults());
      return;
    }
    // Made it to the tower: the driver gets out, dances, and takes his seat at the top.
    await cue(CEREMONY.out, () => ui.toast('Hold on. He is getting out.'));
    await cue(CEREMONY.crouch, () => {
      radio.rare();
      ui.toast('Going up.');
    });
    await cue(CEREMONY.land, () => {
      radio.valid();
      ui.toast('Views.');
    });
    await cue(CEREMONY.total, () => showResults());
  };

  const startDaily = () => {
    radio.start(muted);
    track('start', deviceId());
    const saved = loadDay(today);
    session = {
      archive: false,
      date: today,
      prompts: pickDaily(today, publicPrompts),
      answers: saved?.answers ?? [],
      percentile: saved?.percentile ?? null,
      finishedPlayers: saved?.finishedPlayers ?? 0,
      stats: saved?.stats ?? null,
    };
    carKm = sumKm(session.answers);
    drive = null;
    ceremonyStart = null;
    if (saved?.done || session.answers.length >= session.prompts.length) showResults();
    else nextPrompt();
  };

  const startArchive = (date: string) => {
    radio.start(muted);
    session = { archive: true, date, prompts: pickDaily(date, publicPrompts), answers: [], percentile: null, finishedPlayers: 0, stats: null };
    carKm = 0;
    drive = null;
    nextPrompt();
  };

  function showTitle(): void {
    phase = 'title';
    const saved = loadDay(today);
    carKm = saved ? sumKm(saved.answers) : 0;
    ui.showTitle({
      date: today,
      played: Boolean(saved?.done),
      inProgress: Boolean(saved && saved.answers.length > 0 && !saved.done),
      carName: carRecord.name,
      challenge: challenge && !saved?.done ? { km: challenge.km, today: challenge.day === dayNumber(today) } : null,
      onStart: startDaily,
      onArchive: openArchive,
      onGarage: openGarage,
    });
  }

  function openGarage(): void {
    phase = 'garage';
    const current = stats();
    ui.showGarage({
      cars: CARS,
      stats: current,
      selectedId: carRecord.id,
      onView: (id) => garage.show(id, !isUnlocked(carById(id).unlock_rule, current)),
      onSelect: (id) => {
        if (isUnlocked(carById(id).unlock_rule, current)) setPlayerCar(id);
      },
      onBack: showTitle,
    });
  }

  function openArchive(): void {
    ui.showArchive(today, startArchive, () => {
      if (phase === 'results') showResults();
      else showTitle();
    });
  }

  const driveTo = (distanceKm: number, burst: boolean) =>
    new Promise<void>((resolve) => {
      const to = clampToRoute(carKm + distanceKm);
      if (to - carKm < 0.005) {
        resolve();
        return;
      }
      phase = 'driving';
      drive = { from: carKm, to, start: performance.now() / 1000, duration: (2.4 + (to - carKm) * 1.7) * driveTimeScale(carRecord.top_speed), boost: burst, resolve };
    });

  ui.onSubmit = async (answer) => {
    if (phase !== 'prompt') return;
    phase = 'checking';
    ui.setBusy(true);
    ui.setError('');
    ui.showChecking();
    const prompt = session.prompts[session.answers.length]!;
    let result;
    try {
      result = await submitAnswer({
        date: session.date,
        promptId: prompt.id,
        answer,
        deviceId: deviceId(),
        archive: session.archive || undefined,
      });
    } catch (error) {
      ui.hideReveal();
      ui.setBusy(false);
      phase = 'prompt';
      const failure = error instanceof SubmitFailure ? error : null;
      ui.setError(failure?.message ?? 'Something went wrong. Try again.');
      if (failure?.code === 'not_today' && !session.archive) window.setTimeout(() => location.reload(), 2500);
      return;
    }

    const tier = tierFor(result.valid, result.popularity);
    const record: AnswerRecord = {
      promptId: prompt.id,
      answer,
      canonical: result.canonicalAnswer || answer,
      valid: result.valid,
      popularityPct: result.popularityPct,
      distanceKm: result.valid ? result.distanceKm : 0,
      tier,
    };
    session.answers.push(record);
    if (result.run) {
      session.percentile = result.run.percentile;
      session.finishedPlayers = result.run.finishedPlayers;
      if (result.run.stats) session.stats = result.run.stats;
    }
    persist(false);

    phase = 'reveal';
    ui.hidePrompt(tiers(), session.prompts.length);
    const burst = tier === 'rare' || tier === 'legendary';
    if (!result.valid) {
      radio.stall();
      stalledUntil = performance.now() / 1000 + 2.4;
    } else if (burst) radio.rare();
    else radio.valid();
    await ui.showVerdict(record);
    window.setTimeout(() => ui.hideReveal(), 1200);
    if (record.valid) await driveTo(record.distanceKm, burst);
    ui.hideReveal();

    if (session.answers.length >= session.prompts.length) void finish();
    else nextPrompt();
  };

  ui.onStation = (spotify) => radio.setMusicEnabled(!spotify);

  let settings = loadSettings();
  const applySettings = () => {
    radio.setLevels(settings.music, settings.effects);
    fx.classList.toggle('plain', !settings.scanlines);
  };
  applySettings();
  const setMuted = (value: boolean) => {
    muted = value;
    saveMuted(muted);
    radio.setMuted(muted);
    ui.setMuted(muted);
  };
  ui.onSettings = () =>
    ui.showSettings({
      settings,
      muted,
      onChange: (next) => {
        settings = next;
        saveSettings(settings);
        applySettings();
      },
      onMute: setMuted,
    });

  ui.onMute = () => setMuted(!muted);

  // --- Rendering -----------------------------------------------------------
  let portrait = false;
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Render at roughly 480 lines on the short side and let CSS scale it up, pixelated.
    const scale = Math.min(1, 480 / Math.min(w, h));
    renderer.setSize(Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale)), false);
    portrait = h > w;
    camera.aspect = w / h;
    // Shift the optical centre up so the car is not hidden behind the HUD.
    const stretch = portrait ? 1.32 : 1.24;
    const bw = renderer.domElement.width;
    const bh = renderer.domElement.height;
    camera.setViewOffset(bw, bh * stretch, 0, bh * (stretch - 1), bw, bh);
    camera.updateProjectionMatrix();
    garage.resize(bw, bh, portrait);
  };
  window.addEventListener('resize', resize);
  resize();

  const cameraPosition = new THREE.Vector3(PLAYER_LANE_X, 4, 12);
  const cameraTarget = new THREE.Vector3(PLAYER_LANE_X, 1.5, -20);
  const wantPosition = new THREE.Vector3();
  const wantTarget = new THREE.Vector3();
  const side = new THREE.Vector3();
  let first = true;
  let last = performance.now() / 1000;
  let fov = 62;

  const frame = () => {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - last);
    last = now;

    // Advance the drive.
    const previousKm = carKm;
    if (drive) {
      const t = Math.min(1, (now - drive.start) / drive.duration);
      carKm = drive.from + (drive.to - drive.from) * easeInOut(t);
      if (t >= 1) {
        const done = drive;
        drive = null;
        done.resolve();
      }
    }
    const rawSpeed = dt > 0 ? ((carKm - previousKm) * UNITS_PER_KM) / dt : 0;
    speed += (rawSpeed - speed) * Math.min(1, dt * 10);
    const boosting = Boolean(drive?.boost) && speed > 45;
    boost += ((boosting ? 1 : 0) - boost) * Math.min(1, dt * 5);
    fx.classList.toggle('boost', boost > 0.5 && settings.speedEffects);
    const stalled = now < stalledUntil;

    const carZ = zOfKm(carKm);
    car.group.position.set(PLAYER_LANE_X + (stalled ? Math.sin(now * 40) * 0.03 : 0), 0, carZ);
    car.update(now, dt, speed, boost, stalled);
    traffic.update(dt, carZ);
    world.update(now, dt, carZ, camera);
    radio.setEngine(Math.min(1, speed / 150));

    // Camera.
    const shake = settings.speedEffects ? boost * 0.07 : 0;
    const atTower = landmarkAt(carKm).key === 'cn-tower';
    const over = phase === 'finish' || phase === 'results';
    const ending = over && atTower;
    const shame = over && !atTower && carKm < SHAME_KM && session.answers.length >= session.prompts.length;
    const ceremonyTime = !ending && !shame ? null : ceremonyStart === null ? Infinity : now - ceremonyStart;
    const driverLook = driver.update(now, ceremonyTime, car.group.position, shame ? 'shame' : 'tower');
    // In the chair he is already on show: once the ending has him on his feet, the seat is empty.
    if (car.rider) car.rider.visible = !driverLook;
    let chase = false;
    if (shame && driverLook) {
      // Stay low and close on him. In landscape he sits left of the results card.
      const card = phase === 'results' && !portrait ? 1.9 : 0;
      wantPosition.set(PLAYER_LANE_X - 2.4 + card * 0.4, 1.7, carZ + (portrait ? 12.5 : 11));
      wantTarget.set(driverLook.x + card, driverLook.y + 0.9, driverLook.z);
      fov += ((portrait ? 62 : 46) - fov) * Math.min(1, dt * 2.5);
    } else if (ending && driverLook && ceremonyTime !== null && ceremonyTime < CEREMONY.crouch) {
      // Close on the dance.
      wantPosition.set(PLAYER_LANE_X - 3.6, 1.5, carZ + 6.2);
      wantTarget.copy(driverLook);
      fov += ((portrait ? 80 : 52) - fov) * Math.min(1, dt * 2.5);
    } else if (ending && driverLook && ceremonyTime !== null && ceremonyTime < CEREMONY.land) {
      // The leap: the camera goes up with him, just behind and below.
      chase = true;
      side.set(driver.towardCar.z, 0, -driver.towardCar.x);
      wantPosition.copy(driverLook).addScaledVector(driver.towardCar, 15).addScaledVector(side, 6);
      wantPosition.y -= 3;
      wantTarget.copy(driverLook);
      fov += ((portrait ? 78 : 62) - fov) * Math.min(1, dt * 2.5);
    } else if (ending) {
      // The album-cover shot: out past the pod and a little below it, looking
      // back at a tiny figure sitting on the edge against the sky.
      chase = ceremonyStart !== null;
      side.set(driver.towardCar.z, 0, -driver.towardCar.x);
      const out = portrait ? 62 : 52;
      wantPosition.copy(driver.seat).addScaledVector(driver.towardCar, out).addScaledVector(side, out * 0.55);
      wantPosition.y -= 9 + Math.sin(now * 0.25) * 1.2;
      wantTarget.copy(driver.seat);
      wantTarget.y -= portrait ? 8 : 3;
      // In landscape the results card covers the right: slide him to the left of it
      // by aiming the camera a little to his right.
      if (phase === 'results' && !portrait) {
        side.subVectors(wantTarget, wantPosition).setY(0).normalize();
        wantTarget.x += -side.z * 13;
        wantTarget.z += side.x * 13;
      }
      fov += ((portrait ? 54 : 40) - fov) * Math.min(1, dt * 1.5);
    } else if (phase === 'finish' || phase === 'results') {
      const a = now * 0.12;
      wantPosition.set(PLAYER_LANE_X - 4 + Math.sin(a) * 1.5, 2.6, carZ + 9.5);
      wantTarget.set(PLAYER_LANE_X - 6, 6, carZ - 40);
      fov += ((portrait ? 78 : 64) - fov) * Math.min(1, dt * 1.5);
    } else if (phase === 'title') {
      wantPosition.set(PLAYER_LANE_X - 3.2 + Math.sin(now * 0.3) * 0.5, 2.4, carZ + 8.4);
      wantTarget.set(PLAYER_LANE_X - 2.4, 1.6, carZ - 30);
      fov += ((portrait ? 76 : 60) - fov) * Math.min(1, dt * 2);
    } else {
      const pull = Math.min(1, speed / 140);
      wantPosition.set(
        PLAYER_LANE_X - (portrait ? 0.2 : 1.1) + (Math.random() - 0.5) * shake,
        (portrait ? 4.2 : 3.7) + (Math.random() - 0.5) * shake - pull * 0.5,
        carZ + (portrait ? 10.5 : 9) + pull * 1.6,
      );
      wantTarget.set(PLAYER_LANE_X - (portrait ? 0.6 : 1.8), 1.5, carZ - 18);
      fov += ((portrait ? 74 : 62) + pull * 16 - fov) * Math.min(1, dt * 4);
    }
    const follow = first ? 1 : Math.min(1, dt * (chase ? 6 : phase === 'driving' ? 9 : 2.2));
    cameraPosition.lerp(wantPosition, follow);
    cameraTarget.lerp(wantTarget, first ? 1 : Math.min(1, dt * (chase ? 7 : (ending || shame) && ceremonyStart !== null ? 4.5 : 2.2)));
    // Along the road the camera is locked to the car: at burst speed a lagging
    // camera or look-target would end up behind it and face the wrong way.
    if (phase !== 'finish' && phase !== 'results') {
      cameraPosition.z = wantPosition.z;
      cameraTarget.z = wantTarget.z;
    }
    first = false;
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraTarget);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // The speedometer is flavour: it tops out at the car's own top speed.
    ui.setTelemetry(carKm, Math.min(carRecord.top_speed, (speed * 0.8 * carRecord.top_speed) / 180), now);
    if (phase === 'garage') {
      garage.update(now, dt);
      renderer.render(garage.scene, garage.camera);
    } else renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };

  // Read-only hook for the Playwright run.
  Object.defineProperty(window, '__lnd', {
    value: {
      get phase() {
        return phase;
      },
      get km() {
        return carKm;
      },
      get ceremony() {
        return ceremonyStart !== null;
      },
      get car() {
        return car.id;
      },
      get routeKm() {
        return ROUTE_KM;
      },
    },
  });

  showTitle();
  requestAnimationFrame(frame);
}

boot();
