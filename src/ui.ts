/** DOM overlay: title screen, HUD, answer reveal, results and archive. No user text is ever set as HTML. */
import { addDays, dayIndex, dayNumber } from '../shared/daily';
import { isUnlocked, unlockProgress, type CarRecord, type GarageStats } from '../shared/garage';
import { tierLadder, type Tier } from '../shared/rarity';
import { LANDMARKS, ROUTE_KM, landmarkAt } from '../shared/route';
import { STATS_BUCKET_KM, type DayAnswers, type DayStats, PublicPrompt } from '../shared/types';
import { createMinimap } from './minimap';
import { TIER_LABEL } from './share';
import type { AnswerRecord, Settings } from './storage';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function formatDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-CA', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** "12% of drivers said this", or "Under 1%" for a one-of-a-kind answer. */
const shareLabel = (pct: number) => (pct < 1 ? 'Under 1%' : `${pct}%`);

/** The tier ladder: what each rarity band is worth. `active` highlights one rung. */
function ladder(active?: Tier): HTMLElement {
  const list = el('ul', 'ladder');
  for (const rung of tierLadder()) {
    const item = el('li', `rung ${rung.tier}${rung.tier === active ? ' active' : ''}`);
    item.append(el('i'), el('b', '', TIER_LABEL[rung.tier]), el('span', 'share', rung.share), el('span', 'km', rung.km));
    list.append(item);
  }
  return list;
}

const TOWER_KM = LANDMARKS.find((landmark) => landmark.key === 'cn-tower')!.km;
const STATION_NAME = 'LAKESHORE 104.6';
const STATION_TRACK = 'Humber Haze · lo-fi after dark';
/** Spotify's official embed of its "This Is Drake" playlist. Audio is streamed by Spotify, not hosted here. */
const SPOTIFY_EMBED = 'https://open.spotify.com/embed/playlist/37i9dQZF1DX7QOv5kjbU68?theme=0';

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag: string, attributes: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Today's field: rank and averages, then a histogram of where the finished
 * drivers ended up, with a bell curve drawn from their average and spread and
 * a marker for this drive.
 */
function fieldStats(stats: DayStats, myKm: number): HTMLElement {
  const box = el('div', 'field');
  box.dataset.testid = 'field-stats';
  const facts = el('div', 'facts');
  const fact = (value: string, label: string) => {
    const item = el('div');
    item.append(el('b', '', value), el('span', '', label));
    facts.append(item);
  };
  fact(`#${stats.rank.toLocaleString()}`, `of ${stats.finished.toLocaleString()}`);
  fact(`${stats.averageKm.toFixed(2)} km`, 'average');
  fact(`${stats.bestKm.toFixed(2)} km`, 'best today');
  fact(stats.reachedTower.toLocaleString(), 'reached the tower');
  box.append(facts);

  const W = 340;
  const H = 118;
  const left = 6;
  const right = W - 6;
  const base = H - 20;
  const top = 22;
  const xOf = (km: number) => left + (Math.min(8, Math.max(0, km)) / 8) * (right - left);
  const enough = stats.finished >= 5 && stats.sdKm >= 0.05;
  const pdf = (km: number) => Math.exp(-0.5 * ((km - stats.averageKm) / stats.sdKm) ** 2) / (stats.sdKm * Math.sqrt(2 * Math.PI));
  // Expected drivers per bucket under the bell curve, on the same scale as the bars.
  const bell = (km: number) => stats.finished * STATS_BUCKET_KM * pdf(km);
  const peak = Math.max(1, ...stats.histogram, enough ? bell(stats.averageKm) : 0);
  const yOf = (count: number) => base - (count / peak) * (base - top);
  const myBucket = Math.min(stats.histogram.length - 1, Math.floor(Math.min(8, myKm) / STATS_BUCKET_KM));

  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'curve' });
  const z = enough ? (Math.min(8, myKm) - stats.averageKm) / stats.sdKm : null;
  const zText =
    z === null
      ? ''
      : Math.abs(z) < 0.05
        ? 'Right on today\u2019s average.'
        : `${Math.abs(z).toFixed(1)} standard deviations ${z > 0 ? 'above' : 'below'} today\u2019s average.`;
  chart.setAttribute('aria-label', `Finished drivers by distance, in half-kilometre steps from 0 to 8 km. You drove ${myKm.toFixed(2)} km. ${zText}`);
  stats.histogram.forEach((count, i) => {
    const x = xOf(i * STATS_BUCKET_KM) + 1;
    const width = xOf((i + 1) * STATS_BUCKET_KM) - xOf(i * STATS_BUCKET_KM) - 2;
    const y = count > 0 ? Math.min(yOf(count), base - 2) : base;
    const bar = svg('rect', { x, y, width, height: base - y, class: i === myBucket ? 'bar mine' : 'bar' });
    const from = (i * STATS_BUCKET_KM).toFixed(1);
    const to = ((i + 1) * STATS_BUCKET_KM).toFixed(1);
    bar.append(svg('title', {}, `${from} to ${to} km: ${count.toLocaleString()} ${count === 1 ? 'driver' : 'drivers'}`));
    chart.append(bar);
  });
  if (enough) {
    let d = '';
    for (let i = 0; i <= 64; i++) {
      const km = (i / 64) * 8;
      d += `${i ? 'L' : 'M'}${xOf(km).toFixed(1)} ${yOf(bell(km)).toFixed(1)}`;
    }
    chart.append(svg('path', { d, class: 'bell' }));
    chart.append(svg('line', { x1: xOf(stats.averageKm), x2: xOf(stats.averageKm), y1: top, y2: base, class: 'mean' }));
  }
  chart.append(svg('line', { x1: left, x2: right, y1: base, y2: base, class: 'axis' }));
  for (const km of [0, 2, 4, 6, 8]) {
    chart.append(svg('text', { x: xOf(km), y: H - 6, class: 'tick', 'text-anchor': km === 0 ? 'start' : km === 8 ? 'end' : 'middle' }, `${km} km`));
  }
  const mx = xOf(myKm);
  chart.append(svg('line', { x1: mx, x2: mx, y1: 12, y2: base, class: 'you' }));
  chart.append(svg('text', { x: mx, y: 9, class: 'you-label', 'text-anchor': mx > W - 40 ? 'end' : mx < 40 ? 'start' : 'middle' }, 'You'));
  box.append(el('div', 'chart-title', 'Today\u2019s finished drivers by distance'), chart);
  const key = el('div', 'key');
  const keyItem = (className: string, label: string) => {
    const item = el('span');
    item.append(el('i', className), document.createTextNode(label));
    key.append(item);
  };
  keyItem('bars', 'Drivers');
  if (enough) keyItem('line', 'Bell curve from the average and spread');
  box.append(key);
  box.append(
    el('div', 'sigma', enough ? `You: ${zText}` : 'The bell curve appears once at least five drivers have finished.'),
  );
  return box;
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export interface ResultsView {
  date: string;
  archive: boolean;
  answers: AnswerRecord[];
  prompts: PublicPrompt[];
  totalKm: number;
  percentile: number | null;
  finishedPlayers: number;
  stats: DayStats | null;
  shareText: string;
  /** A friend's distance to beat, from a shared link, when it was for this day. */
  challengeKm?: number | null;
  onShared?: () => void;
  /** Loads what everyone said. Absent in tests that don't need it. */
  loadAnswers?: () => Promise<DayAnswers>;
  msUntilNext: () => number;
}

export class UI {
  private root: HTMLElement;
  private hud = el('div', 'hud');
  private radio = el('div', 'radio panel');
  private muteButton = el('button', 'btn small ghost mute', '\u266a');
  private zone = el('div', 'zone');
  private km = el('span');
  private meterLabel = el('div', 'label', 'Distance');
  private checkingTimer: number | null = null;
  private speed = el('div', 'speed');
  private barFill = el('i');
  private promptForm = el('form', 'prompt panel');
  private promptMeta = el('span');
  private pips = el('div', 'pips');
  private promptText = el('p', 'text');
  private input = el('input');
  private error = el('p', 'error');
  private reveal = el('div', 'reveal');
  private titleScreen = el('div', 'screen title-screen');
  private resultsScreen = el('div', 'screen results-screen');
  private archiveScreen = el('div', 'screen archive-screen');
  private garageScreen = el('div', 'screen garage-screen');
  private garageKeys: ((event: KeyboardEvent) => void) | null = null;
  private toastNode = el('div', 'toast');
  private drawMinimap: (km: number, time: number) => void;
  private countdownTimer: number | null = null;
  private toastTimer: number | null = null;
  private lastZone = '';

  onSubmit: (answer: string) => void = () => {};
  onMute: () => void = () => {};
  /** Opens the settings panel. Set by the game, which owns the settings. */
  onSettings: () => void = () => {};
  private settingsButton = el('button', 'btn small ghost gear', '\u2699');
  private settingsLayer = el('div', 'screen settings-screen');
  /** Fired when the Spotify player is opened or closed, so the lo-fi loop can step aside. */
  onStation: (spotify: boolean) => void = () => {};
  private stationButton = el('button', 'btn small ghost station-btn', 'Drake');
  private spotify = el('div', 'spotify panel');
  private stationLabel = el('div', 'station', STATION_NAME);
  private trackLabel = el('div', 'track', STATION_TRACK);

  constructor(root: HTMLElement) {
    this.root = root;

    // --- HUD top: radio + minimap
    const top = el('div', 'hud-top');
    const eq = el('div', 'eq');
    eq.append(el('i'), el('i'), el('i'));
    const labels = el('div');
    labels.append(this.stationLabel, this.trackLabel);
    this.muteButton.type = 'button';
    this.muteButton.addEventListener('click', () => this.onMute());
    this.stationButton.type = 'button';
    this.stationButton.setAttribute('aria-pressed', 'false');
    this.stationButton.setAttribute('aria-label', 'Play Drake on Spotify');
    this.stationButton.addEventListener('click', () => this.toggleSpotify());
    this.settingsButton.type = 'button';
    this.settingsButton.setAttribute('aria-label', 'Settings');
    this.settingsButton.addEventListener('click', () => this.onSettings());
    this.radio.append(eq, labels, this.stationButton, this.muteButton, this.settingsButton);
    this.spotify.hidden = true;
    const radioColumn = el('div', 'radio-col');
    radioColumn.append(this.radio, this.spotify);
    const map = el('div', 'minimap panel');
    const mapCanvas = el('canvas');
    mapCanvas.setAttribute('aria-hidden', 'true');
    this.drawMinimap = createMinimap(mapCanvas);
    map.append(mapCanvas, this.zone);
    top.append(radioColumn, map);

    // --- HUD bottom: distance meter + prompt
    const bottom = el('div', 'hud-bottom');
    const meter = el('div', 'meter panel');
    const kmWrap = el('div', 'km');
    kmWrap.append(this.km, el('small', '', 'KM'));
    const bar = el('div', 'bar');
    bar.append(this.barFill);
    for (const landmark of LANDMARKS.slice(1)) {
      const tick = el('b');
      tick.style.left = `${(landmark.km / ROUTE_KM) * 100}%`;
      tick.title = landmark.name;
      bar.append(tick);
    }
    meter.append(this.meterLabel, kmWrap, this.speed, bar);

    const meta = el('div', 'meta');
    meta.append(this.promptMeta, this.pips);
    const row = el('div', 'row');
    this.input.type = 'text';
    this.input.maxLength = 80;
    this.input.autocomplete = 'off';
    this.input.autocapitalize = 'off';
    this.input.spellcheck = false;
    this.input.enterKeyHint = 'send';
    this.input.placeholder = 'Type one answer';
    this.input.setAttribute('aria-label', 'Your answer');
    const send = el('button', 'btn', 'Send it');
    send.type = 'submit';
    row.append(this.input, send);
    this.error.setAttribute('role', 'alert');
    this.promptForm.append(meta, this.promptText, row, this.error);
    this.promptForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const answer = this.input.value.trim();
      if (!answer) {
        this.setError('Type an answer first.');
        return;
      }
      this.onSubmit(answer);
    });
    bottom.append(meter, this.promptForm);

    this.hud.append(top, bottom);
    this.reveal.setAttribute('aria-live', 'polite');
    this.toastNode.setAttribute('role', 'status');
    for (const node of [this.hud, this.reveal, this.titleScreen, this.resultsScreen, this.archiveScreen, this.garageScreen, this.settingsLayer, this.toastNode]) {
      node.hidden = true;
      root.append(node);
    }

    // Keep the prompt above the on-screen keyboard on browsers that overlay it.
    const viewport = window.visualViewport;
    if (viewport) {
      const sync = () => {
        const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
        document.documentElement.style.setProperty('--kb', `${covered}px`);
      };
      viewport.addEventListener('resize', sync);
      viewport.addEventListener('scroll', sync);
    }
  }

  /**
   * Opens or closes the official Spotify player. The iframe is only created on
   * the first click, so nothing is requested from Spotify until the player asks.
   * Closing removes it, which stops playback.
   */
  private toggleSpotify(): void {
    const open = this.spotify.hidden !== false;
    if (open) {
      const frame = el('iframe');
      frame.src = SPOTIFY_EMBED;
      frame.title = 'Spotify player: This Is Drake';
      frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      // Minimising keeps the player in the page, so the music carries on.
      const bar = el('div', 'bar');
      const fold = el('button', 'fold', 'Hide player');
      fold.type = 'button';
      fold.setAttribute('aria-expanded', 'true');
      fold.addEventListener('click', () => {
        const folded = this.spotify.classList.toggle('folded');
        fold.textContent = folded ? 'Show player' : 'Hide player';
        fold.setAttribute('aria-expanded', String(!folded));
      });
      bar.append(el('span', '', 'Drake on Spotify'), fold);
      this.spotify.classList.remove('folded');
      this.spotify.replaceChildren(
        bar,
        frame,
        el('p', 'fineprint', 'Press play. Full songs if you are logged in to Spotify, 30 second previews if not.'),
      );
    } else {
      this.spotify.replaceChildren();
    }
    this.spotify.hidden = !open;
    this.stationButton.textContent = open ? 'Lo-fi' : 'Drake';
    this.stationButton.setAttribute('aria-pressed', String(open));
    this.stationButton.setAttribute('aria-label', open ? 'Back to the lo-fi station' : 'Play Drake on Spotify');
    this.stationLabel.textContent = open ? 'SPOTIFY' : STATION_NAME;
    this.trackLabel.textContent = open ? 'This Is Drake' : STATION_TRACK;
    this.radio.classList.toggle('external', open);
    this.onStation(open);
  }

  setMuted(muted: boolean): void {
    this.muteButton.classList.toggle('off', muted);
    this.muteButton.setAttribute('aria-pressed', String(muted));
    this.muteButton.setAttribute('aria-label', muted ? 'Unmute radio' : 'Mute radio');
    this.radio.classList.toggle('muted', muted);
  }

  /** Called every frame. */
  setTelemetry(km: number, kmh: number, time: number): void {
    this.km.textContent = km.toFixed(2);
    this.speed.textContent = `${Math.round(kmh)} km/h`;
    const left = TOWER_KM - km;
    this.meterLabel.textContent = left > 0.005 ? `${left.toFixed(2)} km to the tower` : 'At the tower';
    this.barFill.style.width = `${Math.min(100, (km / ROUTE_KM) * 100)}%`;
    const zone = landmarkAt(km).name;
    if (zone !== this.lastZone) {
      this.lastZone = zone;
      this.zone.textContent = zone;
    }
    this.drawMinimap(km, time);
  }

  // --- Title ---------------------------------------------------------------

  showTitle(options: {
    date: string;
    played: boolean;
    inProgress: boolean;
    carName: string;
    challenge?: { km: number; today: boolean } | null;
    onStart: () => void;
    onArchive: () => void;
    onGarage: () => void;
  }): void {
    this.hideScreens();
    this.hud.hidden = true;
    const screen = this.titleScreen;
    screen.replaceChildren();
    const logo = el('div', 'logo');
    logo.append(
      el('div', 'pre', 'DRAKE'),
      el('h1', '', 'Late Night Drive'),
      el('div', 'day', `Day #${dayNumber(options.date)} · ${formatDate(options.date)}`),
    );
    const card = el('div', 'title-bottom panel');
    card.append(
      el('p', '', `Five prompts, one answer each. The rarer your answer, the further you drive. The CN Tower is ${TOWER_KM} km away.`),
      ladder(),
    );
    const actions = el('div', 'actions');
    const start = el('button', 'btn', options.played ? 'See your drive' : options.inProgress ? 'Keep driving' : 'Start the drive');
    start.type = 'button';
    start.dataset.action = 'start';
    start.addEventListener('click', options.onStart);
    const archive = el('button', 'btn ghost', 'Archive');
    archive.type = 'button';
    archive.dataset.action = 'archive';
    archive.addEventListener('click', options.onArchive);
    if (dayIndex(options.date) < 1) archive.disabled = true;
    const garage = el('button', 'btn ghost', 'Garage');
    garage.type = 'button';
    garage.dataset.action = 'garage';
    garage.addEventListener('click', options.onGarage);
    const settings = el('button', 'btn ghost', 'Settings');
    settings.type = 'button';
    settings.dataset.action = 'settings';
    settings.addEventListener('click', () => this.onSettings());
    actions.append(start, garage, archive, settings);
    if (options.challenge) {
      const dare = el(
        'p',
        'dare',
        options.challenge.today
          ? `A friend drove ${options.challenge.km.toFixed(2)} km today. Beat it.`
          : `A friend drove ${options.challenge.km.toFixed(2)} km on an earlier day. Today has new prompts: see how far you get.`,
      );
      dare.dataset.testid = 'challenge';
      card.prepend(dare);
    }
    card.append(el('p', 'driving', `Tonight's car: ${options.carName}`));
    card.append(
      actions,
      el('p', 'fineprint', 'An unofficial fan-made trivia game. Not affiliated with or endorsed by Drake, OVO or Spotify. Original art and lo-fi music; the optional Drake station is the official Spotify player.'),
    );
    screen.append(logo, card);
    screen.hidden = false;
    start.focus({ preventScroll: true });
  }

  // --- Prompt --------------------------------------------------------------

  showPrompt(index: number, prompts: PublicPrompt[], tiers: Tier[], archive: boolean): void {
    this.hideScreens();
    this.hud.hidden = false;
    this.promptForm.hidden = false;
    const prompt = prompts[index]!;
    this.promptMeta.textContent = `Prompt ${index + 1}/${prompts.length} · ${prompt.category}${archive ? ' · archive' : ''}`;
    this.promptMeta.classList.toggle('unscored', archive);
    this.setPips(tiers, index, prompts.length);
    this.promptText.textContent = prompt.prompt;
    this.input.value = '';
    this.setError('');
    this.setBusy(false);
    // Don't pop the keyboard open on touch devices; do focus on desktop.
    if (window.matchMedia('(pointer: fine)').matches) this.input.focus({ preventScroll: true });
  }

  private setPips(tiers: Tier[], current: number, total: number): void {
    this.pips.replaceChildren();
    for (let i = 0; i < total; i++) {
      const pip = el('i', tiers[i] ?? (i === current ? 'now' : ''));
      this.pips.append(pip);
    }
  }

  hidePrompt(tiers: Tier[], total: number): void {
    this.setPips(tiers, -1, total);
    this.promptForm.hidden = true;
  }

  setBusy(busy: boolean): void {
    this.promptForm.classList.toggle('busy', busy);
    this.input.readOnly = busy;
    if (busy) this.input.blur();
  }

  setError(message: string): void {
    this.error.textContent = message;
  }

  // --- Reveal --------------------------------------------------------------

  showChecking(): void {
    this.reveal.className = 'reveal checking';
    const stamp = el('div', 'stamp', 'Checking…');
    const note = el('div', 'canon');
    this.reveal.replaceChildren(stamp, note);
    this.reveal.hidden = false;
    // Answers the judge does not recognise get looked up, which takes longer.
    this.clearCheckingTimer();
    this.checkingTimer = window.setTimeout(() => {
      stamp.textContent = 'Deep cut?';
      note.textContent = 'Not one we know. Looking it up…';
    }, 4000);
  }

  private clearCheckingTimer(): void {
    if (this.checkingTimer !== null) window.clearTimeout(this.checkingTimer);
    this.checkingTimer = null;
  }

  hideReveal(): void {
    this.clearCheckingTimer();
    this.reveal.hidden = true;
  }

  /** Validity stamp, then the rarity count-up, then the distance. Resolves when the car should start moving. */
  async showVerdict(record: AnswerRecord): Promise<void> {
    this.clearCheckingTimer();
    this.reveal.className = `reveal ${record.valid ? 'valid' : 'invalid'}`;
    const stamp = el('div', 'stamp', record.valid ? 'Valid' : 'Not valid');
    const canon = el('div', 'canon', record.canonical);
    this.reveal.replaceChildren(stamp, canon);
    this.reveal.hidden = false;
    await sleep(750);

    if (!record.valid) {
      this.reveal.append(el('div', 'gain tier-stall', 'Engine stalled · +0.00 km'));
      await sleep(1700);
      return;
    }

    const rarity = el('div', 'rarity');
    const pct = el('b', '', '0%');
    rarity.append(pct, document.createTextNode(' of drivers said this'));
    this.reveal.append(rarity);
    const steps = 14;
    for (let i = 1; i <= steps; i++) {
      // Spin through numbers before landing on the real one.
      pct.textContent = i === steps ? shareLabel(record.popularityPct) : `${Math.max(1, Math.round(Math.random() * 99))}%`;
      await sleep(45 + i * 5);
    }
    await sleep(350);
    this.reveal.append(
      el('div', `gain tier-${record.tier}`, `${TIER_LABEL[record.tier]} · +${record.distanceKm.toFixed(2)} km`),
      ladder(record.tier),
    );
    await sleep(1500);
  }

  // --- Results -------------------------------------------------------------

  showResults(view: ResultsView, actions: { onArchive: () => void; onToday: () => void; onHome: () => void }): void {
    this.hideScreens();
    this.hud.hidden = false;
    this.hud.classList.add('results-open');
    this.promptForm.hidden = true;
    this.reveal.hidden = true;
    const screen = this.resultsScreen;
    screen.replaceChildren();
    const card = el('div', 'results panel');
    const landmark = landmarkAt(view.totalKm);
    card.append(
      el('h2', '', view.archive ? `Archive · Day #${dayNumber(view.date)} · not scored` : `Day #${dayNumber(view.date)} · final distance`),
    );
    const total = el('div', 'total', view.totalKm.toFixed(2));
    total.append(el('small', '', 'KM'));
    total.dataset.testid = 'final-distance';
    card.append(total, el('div', 'place', `${landmark.name}. ${landmark.blurb}`));

    if (!view.archive) {
      const rank =
        view.percentile === null
          ? 'You’re one of the first drivers to finish today. Check back later for your rank.'
          : `You drove further than ${view.percentile}% of today’s ${view.finishedPlayers.toLocaleString()} drivers.`;
      const rankNode = el('div', 'rank', rank);
      rankNode.dataset.testid = 'percentile';
      card.append(rankNode);
      if (typeof view.challengeKm === 'number') {
        const gap = view.totalKm - view.challengeKm;
        const verdict =
          Math.abs(gap) < 0.005
            ? `Dead level with your friend\u2019s ${view.challengeKm.toFixed(2)} km.`
            : gap > 0
              ? `You beat your friend\u2019s ${view.challengeKm.toFixed(2)} km by ${gap.toFixed(2)} km.`
              : `${(-gap).toFixed(2)} km short of your friend\u2019s ${view.challengeKm.toFixed(2)} km.`;
        const dare = el('div', 'dare', verdict);
        dare.dataset.testid = 'challenge-result';
        card.append(dare);
      }
      if (view.stats && view.stats.finished >= 2) card.append(fieldStats(view.stats, view.totalKm));
    }

    const list = el('ol');
    view.answers.forEach((answer, i) => {
      const item = el('li');
      const chip = el('i');
      chip.className = '';
      chip.style.background =
        { stall: '#ff2a1e', obvious: '#f2e9d0', solid: '#ffd24a', rare: '#5fe08a', legendary: '#b98cff' }[answer.tier];
      const body = el('span', 'a', answer.canonical);
      const detail = answer.valid
        ? `${TIER_LABEL[answer.tier]} · ${shareLabel(answer.popularityPct)} said this`
        : 'Not valid · engine stalled';
      body.append(el('span', 'd', `${view.prompts[i]?.prompt ?? ''} — ${detail}`));
      item.append(chip, body, el('span', 'k', `+${answer.distanceKm.toFixed(2)}`));
      list.append(item);
    });
    card.append(list);
    if (view.loadAnswers) {
      const said = el('button', 'said-link', 'See what everyone said');
      said.type = 'button';
      said.dataset.action = 'said';
      said.addEventListener('click', () => this.showSaid(view));
      card.append(said);
    }

    const buttons = el('div', 'actions');
    if (!view.archive) {
      const share = el('pre', '', view.shareText);
      share.dataset.testid = 'share-text';
      card.append(share);
      const copyIt = () => {
        view.onShared?.();
        void this.copy(view.shareText).then((ok) => this.toast(ok ? 'Copied. Go flex.' : 'Select the text above to copy it.'));
      };
      // Phones and tablets get the system share sheet first; copy stays as the second option.
      const canShare = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
      if (canShare) {
        const send = el('button', 'btn', 'Share');
        send.type = 'button';
        send.dataset.action = 'share';
        send.addEventListener('click', () => {
          view.onShared?.();
          navigator.share({ text: view.shareText }).catch((error: unknown) => {
            // Closing the share sheet is not a failure. Anything else falls back to copying.
            if (!(error instanceof DOMException && error.name === 'AbortError')) copyIt();
          });
        });
        buttons.append(send);
      }
      const copy = el('button', canShare ? 'btn ghost' : 'btn', canShare ? 'Copy' : 'Copy result');
      copy.type = 'button';
      copy.dataset.action = 'copy';
      copy.addEventListener('click', copyIt);
      buttons.append(copy);
    } else {
      const today = el('button', 'btn', 'Back to today');
      today.type = 'button';
      today.addEventListener('click', actions.onToday);
      buttons.append(today);
    }
    const archive = el('button', 'btn ghost', 'Archive');
    archive.type = 'button';
    archive.dataset.action = 'archive';
    archive.addEventListener('click', actions.onArchive);
    if (dayIndex(view.date) < 1 && !view.archive) archive.disabled = true;
    const home = el('button', 'btn ghost', 'Home');
    home.type = 'button';
    home.dataset.action = 'home';
    home.addEventListener('click', actions.onHome);
    buttons.append(archive, home);
    card.append(buttons);

    const next = el('div', 'next', 'Next prompts in');
    const clock = el('b', '', '--:--:--');
    clock.dataset.testid = 'countdown';
    next.append(clock);
    card.append(next);
    const tick = () => {
      const ms = view.msUntilNext();
      if (ms <= 0) {
        clock.textContent = 'New prompts are up';
        return;
      }
      const s = Math.floor(ms / 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      clock.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    };
    tick();
    this.countdownTimer = window.setInterval(tick, 1000);

    screen.append(card);
    screen.hidden = false;
  }

  private async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const area = el('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.append(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  // --- Archive -------------------------------------------------------------

  showArchive(today: string, onPick: (date: string) => void, onClose: () => void): void {
    this.hideScreens();
    const screen = this.archiveScreen;
    screen.replaceChildren();
    const card = el('div', 'archive panel');
    card.append(
      el('h2', '', 'Archive'),
      el('p', '', 'Replay any past day for fun. Archive runs are not scored and never count toward rarity.'),
    );
    const days = el('div', 'days');
    for (let i = dayIndex(today) - 1; i >= 0; i--) {
      const date = addDays(today, -(dayIndex(today) - i));
      const button = el('button', '', `Day #${i + 1}`);
      button.type = 'button';
      button.dataset.date = date;
      button.append(el('small', '', formatDate(date)));
      button.addEventListener('click', () => onPick(date));
      days.append(button);
    }
    if (!days.childElementCount) card.append(el('p', '', 'No past days yet. Come back tomorrow.'));
    const close = el('button', 'btn ghost', 'Back');
    close.type = 'button';
    close.addEventListener('click', onClose);
    card.append(days, close);
    screen.append(card);
    screen.hidden = false;
  }

  // --- Garage --------------------------------------------------------------

  showGarage(options: {
    cars: CarRecord[];
    stats: GarageStats;
    selectedId: string;
    onView: (id: string) => void;
    onSelect: (id: string) => void;
    onBack: () => void;
  }): void {
    this.hideScreens();
    this.hud.hidden = true;
    const screen = this.garageScreen;
    screen.replaceChildren();
    const { cars, stats } = options;
    let selectedId = options.selectedId;
    let index = Math.max(0, cars.findIndex((car) => car.id === selectedId));

    const unlockedCount = cars.filter((car) => isUnlocked(car.unlock_rule, stats)).length;
    const header = el('div', 'garage-head');
    header.append(el('h2', '', 'Garage'), el('div', 'count', `${unlockedCount} of ${cars.length} unlocked`));

    const card = el('div', 'garage panel');
    const name = el('h3');
    const inspired = el('div', 'inspired');
    const specs = el('div', 'specs');
    const description = el('p', 'description');
    const lock = el('div', 'lock');
    const dots = el('div', 'dots');
    dots.setAttribute('aria-hidden', 'true');
    const position = el('div', 'position');
    const choose = el('button', 'btn');
    choose.type = 'button';
    choose.dataset.action = 'choose-car';
    const previous = el('button', 'btn ghost', '‹');
    previous.type = 'button';
    previous.setAttribute('aria-label', 'Previous car');
    const next = el('button', 'btn ghost', '›');
    next.type = 'button';
    next.setAttribute('aria-label', 'Next car');
    const back = el('button', 'btn ghost', 'Back');
    back.type = 'button';
    back.dataset.action = 'garage-back';

    const render = () => {
      const car = cars[index]!;
      const unlocked = isUnlocked(car.unlock_rule, stats);
      screen.dataset.car = car.id;
      screen.classList.toggle('locked', !unlocked);
      name.textContent = unlocked ? car.name : `${car.name} · locked`;
      inspired.textContent = `Inspired by: ${car.inspired_by}`;
      specs.replaceChildren(
        el('span', '', `Top speed ${car.top_speed} km/h`),
        el('span', '', `Handling: ${car.handling_feel}`),
      );
      description.textContent = car.description;
      lock.replaceChildren();
      if (!unlocked) {
        lock.append(el('b', '', `To unlock: ${car.unlock_rule.label}`), el('span', '', unlockProgress(car.unlock_rule, stats)));
      }
      lock.hidden = unlocked;
      choose.disabled = !unlocked || car.id === selectedId;
      choose.textContent = !unlocked ? 'Locked' : car.id === selectedId ? 'Your car' : 'Drive this one';
      // One SVG with fixed coordinates: page layout (or a browser extension restyling
      // small elements) can't squash or stack the squares the way separate elements could.
      const STEP = 22;
      const SIZE = 14;
      const strip = svg('svg', { viewBox: `0 0 ${cars.length * STEP} 26`, width: cars.length * STEP, height: 26, class: 'strip' });
      cars.forEach((other, i) => {
        const open = isUnlocked(other.unlock_rule, stats);
        const x = i * STEP + (STEP - SIZE) / 2;
        if (i === index) strip.append(svg('rect', { x: x - 4, y: 2, width: SIZE + 8, height: SIZE + 8, class: 'ring' }));
        const square = svg('rect', { x: x + 1, y: 7, width: SIZE - 2, height: SIZE - 2, class: `dot${open ? '' : ' shut'}${other.id === selectedId ? ' mine' : ''}` });
        square.append(svg('title', {}, `${other.name}${open ? '' : ' (locked)'}`));
        square.addEventListener('click', () => go(i));
        strip.append(square);
      });
      dots.replaceChildren(strip);
      const openCount = cars.filter((other) => isUnlocked(other.unlock_rule, stats)).length;
      position.textContent = `Car ${index + 1} of ${cars.length} \u00b7 ${openCount} unlocked`;
      options.onView(car.id);
    };
    const go = (to: number) => {
      index = (to + cars.length) % cars.length;
      render();
    };
    previous.addEventListener('click', () => go(index - 1));
    next.addEventListener('click', () => go(index + 1));
    choose.addEventListener('click', () => {
      selectedId = cars[index]!.id;
      options.onSelect(selectedId);
      render();
    });
    back.addEventListener('click', options.onBack);
    this.garageKeys = (event) => {
      if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === 'ArrowRight') go(index + 1);
      else if (event.key === 'Escape') options.onBack();
    };
    window.addEventListener('keydown', this.garageKeys);

    const nav = el('div', 'nav');
    nav.append(previous, dots, next);
    const actions = el('div', 'actions');
    actions.append(choose, back);
    card.append(
      name,
      inspired,
      specs,
      description,
      lock,
      nav,
      position,
      actions,
      el('p', 'fineprint', 'Cars change how the drive looks and feels. They never change your score.'),
    );
    screen.append(header, card);
    screen.hidden = false;
    render();
  }

  // --- Settings ------------------------------------------------------------

  /** A panel over whatever is on screen. Every change is applied and saved straight away. */
  /** What everyone said: the most common answers to each prompt, with the player's own marked. */
  private showSaid(view: ResultsView): void {
    const layer = this.settingsLayer;
    layer.replaceChildren();
    const card = el('div', 'settings said panel');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'What everyone said');
    card.append(el('h2', '', 'What everyone said'));
    const body = el('div', 'said-body');
    body.append(el('p', 'fineprint', 'Loading\u2026'));
    const close = el('button', 'btn', 'Done');
    close.type = 'button';
    const hide = () => {
      layer.hidden = true;
      layer.replaceChildren();
      window.removeEventListener('keydown', onKey);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    close.addEventListener('click', hide);
    layer.onclick = (event) => {
      if (event.target === layer) hide();
    };
    window.addEventListener('keydown', onKey);
    card.append(body, close);
    layer.append(card);
    layer.hidden = false;
    close.focus({ preventScroll: true });

    view.loadAnswers!().then(
      (day) => {
        body.replaceChildren();
        day.prompts.forEach((entry, i) => {
          const mine = view.answers[i];
          const section = el('section');
          section.append(el('h3', '', view.prompts[i]?.prompt ?? `Prompt ${i + 1}`));
          if (!entry.top.length) {
            section.append(el('p', 'fineprint', 'No valid answers yet.'));
          } else {
            const list = el('ul');
            const row = (answer: { answer: string; count: number; pct: number }, note = '') => {
              const item = el('li');
              const you = Boolean(mine?.valid && mine.canonical === answer.answer);
              if (you) item.className = 'you';
              const bar = el('i');
              bar.style.width = `${Math.max(2, answer.pct)}%`;
              const name = el('span', 'name', `${note}${answer.answer}${you ? ' (you)' : ''}`);
              const count = el('span', 'count', `${answer.pct}% \u00b7 ${answer.count.toLocaleString()}`);
              item.append(bar, name, count);
              list.append(item);
            };
            entry.top.forEach((answer) => row(answer));
            if (entry.rarest) row(entry.rarest, 'Rarest: ');
            section.append(list);
            const drivers = `${entry.total.toLocaleString()} ${entry.total === 1 ? 'driver' : 'drivers'}`;
            const kinds = `${entry.distinct.toLocaleString()} different valid ${entry.distinct === 1 ? 'answer' : 'answers'}`;
            section.append(el('p', 'fineprint', `${drivers} answered \u00b7 ${kinds}`));
          }
          body.append(section);
        });
      },
      (error: unknown) => {
        body.replaceChildren(el('p', 'fineprint', error instanceof Error ? error.message : 'Answers are not available right now.'));
      },
    );
  }

  showSettings(options: { settings: Settings; muted: boolean; onChange: (settings: Settings) => void; onMute: (muted: boolean) => void }): void {
    const layer = this.settingsLayer;
    layer.replaceChildren();
    const current = { ...options.settings };
    const card = el('div', 'settings panel');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Settings');
    card.append(el('h2', '', 'Settings'));

    const slider = (label: string, key: 'music' | 'effects') => {
      const row = el('label', 'row');
      const value = el('span', 'value', `${Math.round(current[key] * 100)}%`);
      const input = el('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '5';
      input.value = String(Math.round(current[key] * 100));
      input.name = key;
      input.addEventListener('input', () => {
        current[key] = Number(input.value) / 100;
        value.textContent = `${input.value}%`;
        options.onChange({ ...current });
      });
      row.append(el('span', 'name', label), input, value);
      return row;
    };
    const toggle = (label: string, checked: boolean, name: string, onToggle: (on: boolean) => void) => {
      const row = el('label', 'row check');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = checked;
      input.name = name;
      input.addEventListener('change', () => onToggle(input.checked));
      row.append(input, el('span', 'name', label));
      return row;
    };
    const close = el('button', 'btn', 'Done');
    close.type = 'button';
    close.dataset.action = 'settings-close';
    const hide = () => {
      layer.hidden = true;
      window.removeEventListener('keydown', onKey);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    close.addEventListener('click', hide);
    layer.onclick = (event) => {
      if (event.target === layer) hide();
    };
    window.addEventListener('keydown', onKey);

    card.append(
      el('h3', '', 'Sound'),
      slider('Music', 'music'),
      slider('Engine and effects', 'effects'),
      toggle('Mute everything', options.muted, 'muted', (on) => options.onMute(on)),
      el('h3', '', 'Picture'),
      toggle('Scanlines and vignette', current.scanlines, 'scanlines', (on) => {
        current.scanlines = on;
        options.onChange({ ...current });
      }),
      toggle('Speed lines and camera shake', current.speedEffects, 'speedEffects', (on) => {
        current.speedEffects = on;
        options.onChange({ ...current });
      }),
      el('p', 'fineprint', 'The Drake station has its own volume inside the Spotify player. Settings are saved on this device.'),
      close,
    );
    layer.append(card);
    layer.hidden = false;
    close.focus({ preventScroll: true });
  }

  toast(message: string): void {
    this.toastNode.textContent = message;
    this.toastNode.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastNode.hidden = true), 2600);
  }

  private hideScreens(): void {
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.hud.classList.remove('results-open');
    this.titleScreen.hidden = true;
    this.resultsScreen.hidden = true;
    this.archiveScreen.hidden = true;
    this.garageScreen.hidden = true;
    if (this.garageKeys) {
      window.removeEventListener('keydown', this.garageKeys);
      this.garageKeys = null;
    }
  }

  get rootElement(): HTMLElement {
    return this.root;
  }
}
