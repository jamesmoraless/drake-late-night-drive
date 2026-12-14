/** Tiny synthesised sound effects for the house. Original tones only; no samples. */
import { loadMuted, loadSettings } from '../storage';

export class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;

  /** Call from a user gesture. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
      this.out = this.ctx.createGain();
      this.out.gain.value = loadMuted() ? 0 : loadSettings().effects * 0.5;
      this.out.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, at: number, length: number, type: OscillatorType, level: number, slideTo?: number): void {
    if (!this.ctx || !this.out) return;
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  door(): void {
    this.tone(160, 0, 0.18, 'sawtooth', 0.12, 90);
    this.tone(70, 0.16, 0.12, 'square', 0.14);
  }

  drawer(): void {
    this.tone(220, 0, 0.14, 'triangle', 0.14, 320);
  }

  blip(): void {
    this.tone(660, 0, 0.09, 'square', 0.08);
    this.tone(990, 0.07, 0.12, 'square', 0.07);
  }

  /** A short original run of notes. */
  piano(): void {
    [220, 261.6, 329.6, 392, 329.6, 293.7].forEach((f, i) => this.tone(f, i * 0.22, 0.6, 'triangle', 0.16));
  }

  bounce(): void {
    this.tone(120, 0, 0.12, 'sine', 0.3, 60);
  }

  swish(): void {
    this.tone(1800, 0, 0.25, 'sawtooth', 0.04, 500);
  }

  splash(): void {
    this.tone(500, 0, 0.3, 'sawtooth', 0.05, 120);
  }
}
