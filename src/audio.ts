/**
 * "Lakeshore FM": an original lo-fi loop synthesised live with WebAudio.
 * No samples and no recordings. Also the engine hum and a few UI stings.
 */

const BPM = 74;
const STEP = 60 / BPM / 4; // sixteenth note
const STEPS_PER_BAR = 16;

const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/** Four-bar progression: Fm9, Dbmaj7, Abmaj7, Eb6/9. Voiced close, like a dusty Rhodes. */
const CHORDS: { bass: number; notes: number[] }[] = [
  { bass: 41, notes: [56, 60, 63, 67] },
  { bass: 37, notes: [56, 60, 61, 65] },
  { bass: 44, notes: [55, 60, 63, 68] },
  { bass: 39, notes: [55, 58, 60, 65] },
];
/** A sparse lead phrase per bar: [step, midi note, length in steps]. */
const LEAD: [number, number, number][][] = [
  [[0, 72, 3], [6, 75, 2], [10, 79, 4]],
  [[2, 77, 3], [8, 73, 2], [12, 72, 3]],
  [[0, 75, 2], [4, 72, 2], [10, 68, 5]],
  [[3, 70, 3], [8, 72, 2], [11, 75, 4]],
];

export class Radio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private musicLevel = 1;
  private sfxLevel = 1;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private muted = false;
  private musicOn = true;

  get isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a user gesture. Safe to call more than once. */
  start(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = muted ? 0 : 0.8;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master.connect(limiter).connect(ctx.destination);

    // The whole band runs through a lowpass and a little wow for the tape feel.
    this.music = ctx.createGain();
    this.music.gain.value = this.musicOn ? 0.9 * this.musicLevel : 0;
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxLevel;
    this.sfx.connect(this.master);
    const tape = ctx.createBiquadFilter();
    tape.type = 'lowpass';
    tape.frequency.value = 2600;
    tape.Q.value = 0.4;
    this.music.connect(tape).connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Vinyl crackle: sparse clicks over a bed of hiss.
    const crackle = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const cd = crackle.getChannelData(0);
    for (let i = 0; i < cd.length; i++) {
      cd[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0007 ? (Math.random() * 2 - 1) * 0.5 : 0);
    }
    const crackleSource = ctx.createBufferSource();
    crackleSource.buffer = crackle;
    crackleSource.loop = true;
    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'highpass';
    crackleFilter.frequency.value = 1400;
    const crackleGain = ctx.createGain();
    // Part of the radio: it follows the music volume and the music toggle.
    crackleGain.gain.value = 0.22;
    crackleSource.connect(crackleFilter).connect(crackleGain).connect(this.music);
    crackleSource.start();

    // Engine: a filtered saw that follows the car's speed.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 42;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.05;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.sfx);
    this.engineOsc.start();

    this.nextStepTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    }
  }

  /** Music and effects volume, each 0..1. Works before or after the audio has started. */
  setLevels(music: number, effects: number): void {
    this.musicLevel = music;
    this.sfxLevel = effects;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.music?.gain.setTargetAtTime(this.musicOn ? 0.9 * music : 0, t, 0.05);
    this.sfx?.gain.setTargetAtTime(effects, t, 0.05);
  }

  /** Silences the lo-fi loop (engine and stings stay) while an external player is on. */
  setMusicEnabled(on: boolean): void {
    this.musicOn = on;
    if (this.ctx && this.music) this.music.gain.setTargetAtTime(on ? 0.9 * this.musicLevel : 0, this.ctx.currentTime, 0.1);
  }

  /** speed 0..1 of top speed. */
  setEngine(speed: number): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(42 + speed * 110, t, 0.12);
    this.engineFilter.frequency.setTargetAtTime(170 + speed * 900, t, 0.12);
    this.engineGain.gain.setTargetAtTime(0.045 + speed * 0.07, t, 0.12);
    // Duck the radio slightly when the engine opens up.
    this.music?.gain.setTargetAtTime(this.musicOn ? (0.9 - speed * 0.25) * this.musicLevel : 0, t, 0.2);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this.nextStepTime < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextStepTime);
      // A touch of swing on the off sixteenths.
      this.nextStepTime += this.step % 2 === 0 ? STEP * 1.14 : STEP * 0.86;
      this.step = (this.step + 1) % (STEPS_PER_BAR * 4);
    }
  }

  private playStep(step: number, time: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chord = CHORDS[bar]!;
    if (s === 0) {
      for (const note of chord.notes) this.keys(midi(note), time, STEP * 15, 0.05);
      this.bass(midi(chord.bass), time, STEP * 6);
    }
    if (s === 10) this.bass(midi(chord.bass), time, STEP * 3);
    if (s === 13) this.bass(midi(chord.bass + 7), time, STEP * 2);
    if (s === 8) for (const note of chord.notes.slice(1)) this.keys(midi(note), time, STEP * 5, 0.025);
    if (s === 0 || s === 7 || s === 10) this.kick(time);
    if (s === 4 || s === 12) this.snare(time);
    if (s % 2 === 0) this.hat(time, s % 4 === 2 ? 0.05 : 0.028);
    for (const [at, note, length] of LEAD[bar]!) {
      if (at === s) this.lead(midi(note), time, STEP * length);
    }
  }

  private envelope(gain: GainNode, time: number, peak: number, attack: number, release: number): void {
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + release);
  }

  private keys(freq: number, time: number, length: number, level: number): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    this.envelope(gain, time, level, 0.02, length);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1500, time);
    filter.frequency.exponentialRampToValueAtTime(500, time + length);
    for (const detune of [-7, 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + length + 0.1);
    }
    filter.connect(gain).connect(this.music!);
  }

  private lead(freq: number, time: number, length: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5;
    const depth = ctx.createGain();
    depth.gain.value = 3;
    vibrato.connect(depth).connect(osc.frequency);
    const gain = ctx.createGain();
    this.envelope(gain, time, 0.035, 0.03, length);
    osc.connect(gain).connect(this.music!);
    osc.start(time);
    vibrato.start(time);
    osc.stop(time + length + 0.1);
    vibrato.stop(time + length + 0.1);
  }

  private bass(freq: number, time: number, length: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    this.envelope(gain, time, 0.28, 0.015, length);
    osc.connect(gain).connect(this.music!);
    osc.start(time);
    osc.stop(time + length + 0.1);
  }

  private kick(time: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const gain = ctx.createGain();
    this.envelope(gain, time, 0.5, 0.004, 0.22);
    osc.connect(gain).connect(this.music!);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  private burst(time: number, length: number, type: BiquadFilterType, freq: number, level: number, dest: AudioNode): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    this.envelope(gain, time, level, 0.003, length);
    source.connect(filter).connect(gain).connect(dest);
    source.start(time, Math.random());
    source.stop(time + length + 0.05);
  }

  private snare(time: number): void {
    this.burst(time, 0.16, 'bandpass', 1700, 0.16, this.music!);
  }

  private hat(time: number, level: number): void {
    this.burst(time, 0.04, 'highpass', 6500, level, this.music!);
  }

  // --- Stings --------------------------------------------------------------

  private tone(freq: number, delay: number, length: number, level: number, type: OscillatorType = 'triangle'): void {
    if (!this.ctx || !this.sfx) return;
    const time = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    this.envelope(gain, time, level, 0.01, length);
    osc.connect(gain).connect(this.sfx);
    osc.start(time);
    osc.stop(time + length + 0.1);
  }

  valid(): void {
    this.tone(midi(72), 0, 0.18, 0.12);
    this.tone(midi(79), 0.09, 0.3, 0.12);
  }

  rare(): void {
    [72, 75, 79, 84].forEach((note, i) => this.tone(midi(note), i * 0.07, 0.35, 0.12));
    if (this.ctx && this.sfx) this.burst(this.ctx.currentTime, 1.1, 'bandpass', 900, 0.2, this.sfx);
  }

  stall(): void {
    [0, 0.12, 0.26, 0.44].forEach((delay, i) => this.tone(70 - i * 9, delay, 0.1, 0.22, 'sawtooth'));
  }

  finish(): void {
    [65, 68, 72, 77, 80].forEach((note, i) => this.tone(midi(note), i * 0.11, 0.7, 0.1));
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
