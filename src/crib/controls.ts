/** First-person input: keyboard and mouse on desktop, a thumb stick and drag-to-look on touch. */

const LOOK_SPEED = 0.0024;
const TOUCH_LOOK_SPEED = 0.006;
const PITCH_LIMIT = 1.2;
const STICK_RANGE = 56;

export class Controls {
  yaw = 0;
  pitch = 0;
  /** Set to false to ignore input (the intro card, for example). */
  enabled = false;
  onInteract: () => void = () => {};

  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickStart = { x: 0, y: 0 };
  private stick = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };

  constructor(
    private surface: HTMLElement,
    private knob: HTMLElement,
  ) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'A') {
        if (e.code === 'Space' || e.code === 'Enter') return;
      }
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
        if (!e.repeat) this.onInteract();
        e.preventDefault();
        return;
      }
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || document.pointerLockElement !== this.surface) return;
      this.turn(e.movementX * LOOK_SPEED, e.movementY * LOOK_SPEED);
    });

    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        if (document.pointerLockElement !== this.surface) {
          // Lock the pointer when the browser allows it; dragging still works when it does not.
          try {
            void (this.surface.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {});
          } catch {
            /* drag to look instead */
          }
        }
        this.lookId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
        return;
      }
      if (this.stickId === null && e.clientX < window.innerWidth * 0.45) {
        this.stickId = e.pointerId;
        this.stickStart = { x: e.clientX, y: e.clientY };
        this.stick = { x: 0, y: 0 };
        this.knob.hidden = false;
        this.placeKnob(e.clientX, e.clientY);
      } else if (this.lookId === null) {
        this.lookId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
      }
      e.preventDefault();
    });
    surface.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.stickId) {
        const dx = e.clientX - this.stickStart.x;
        const dy = e.clientY - this.stickStart.y;
        const length = Math.hypot(dx, dy) || 1;
        const clamped = Math.min(length, STICK_RANGE);
        this.stick = { x: (dx / length) * (clamped / STICK_RANGE), y: (dy / length) * (clamped / STICK_RANGE) };
        this.placeKnob(this.stickStart.x + (dx / length) * clamped, this.stickStart.y + (dy / length) * clamped);
      } else if (e.pointerId === this.lookId) {
        if (e.pointerType === 'mouse' && document.pointerLockElement === this.surface) return;
        const speed = e.pointerType === 'mouse' ? LOOK_SPEED * 1.6 : TOUCH_LOOK_SPEED;
        this.turn((e.clientX - this.lookLast.x) * speed, (e.clientY - this.lookLast.y) * speed);
        this.lookLast = { x: e.clientX, y: e.clientY };
      }
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) {
        this.stickId = null;
        this.stick = { x: 0, y: 0 };
        this.knob.hidden = true;
      }
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    surface.addEventListener('pointerup', release);
    surface.addEventListener('pointercancel', release);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private placeKnob(x: number, y: number): void {
    this.knob.style.left = `${x}px`;
    this.knob.style.top = `${y}px`;
  }

  private turn(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch - dy));
  }

  releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Forward and strafe in -1..1, plus keyboard turning applied to yaw. */
  read(dt: number): { forward: number; strafe: number; run: boolean } {
    if (!this.enabled) return { forward: 0, strafe: 0, run: false };
    const down = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    if (down('ArrowLeft')) this.yaw += 2.2 * dt;
    if (down('ArrowRight')) this.yaw -= 2.2 * dt;
    let forward = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
    let strafe = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
    forward -= this.stick.y;
    strafe += this.stick.x;
    const length = Math.hypot(forward, strafe);
    if (length > 1) {
      forward /= length;
      strafe /= length;
    }
    return { forward, strafe, run: down('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92 };
  }
}
