/**
 * Every texture in the game is drawn here, in code, at PS2-ish resolutions.
 * No image files, no third-party art.
 */
import * as THREE from 'three';
import { mulberry32 } from '../../shared/daily';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [c, ctx];
}

function toTexture(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number, amount: number, alpha: number) {
  for (let i = 0; i < amount; i++) {
    const v = Math.floor(rand() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    ctx.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1);
  }
}

/** Road deck, 26 units wide by 12 long: asphalt, lane dashes, edge lines, oil stains. */
export function roadTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 128);
  const rand = mulberry32(11);
  ctx.fillStyle = '#23242b';
  ctx.fillRect(0, 0, 256, 128);
  speckle(ctx, 256, 128, rand, 2600, 0.05);
  // Tyre-worn darker strips in each lane.
  const px = (x: number) => ((x + 13) / 26) * 256;
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (const lane of [-9.6, -6, -2.4, 2.4, 6, 9.6]) {
    ctx.fillRect(px(lane - 1.05), 0, 5, 128);
    ctx.fillRect(px(lane + 0.6), 0, 5, 128);
  }
  // Dashed lane dividers.
  ctx.fillStyle = '#c9c4ad';
  for (const x of [-7.8, -4.2, 4.2, 7.8]) ctx.fillRect(Math.round(px(x)) - 1, 0, 3, 44);
  // Solid edge lines: yellow by the median, white on the shoulder.
  ctx.fillStyle = '#b8912c';
  for (const x of [-0.9, 0.9]) ctx.fillRect(Math.round(px(x)) - 1, 0, 2, 128);
  ctx.fillStyle = '#aaa79a';
  for (const x of [-11.5, 11.5]) ctx.fillRect(Math.round(px(x)) - 1, 0, 2, 128);
  // Expansion joint.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 100, 256, 2);
  return toTexture(c);
}

export function concreteTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 32);
  const rand = mulberry32(5);
  ctx.fillStyle = '#6d6a66';
  ctx.fillRect(0, 0, 64, 32);
  speckle(ctx, 64, 32, rand, 500, 0.08);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, 0, 64, 5);
  ctx.fillRect(31, 0, 1, 32);
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = 'rgba(20,14,8,0.25)';
    ctx.fillRect(Math.floor(rand() * 64), 5, 1 + Math.floor(rand() * 2), 6 + Math.floor(rand() * 20));
  }
  return toTexture(c);
}

export type FacadeKind = 'condo' | 'office' | 'lowrise';

/**
 * A tile of 8x8 windows. Returns a colour map and a matching emissive map so
 * lit windows glow through the fog while the walls stay dark.
 */
export function facadeTextures(kind: FacadeKind, seed: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const size = 64;
  const cell = 8;
  const [c, ctx] = canvas(size, size);
  const [e, ectx] = canvas(size, size);
  const rand = mulberry32(seed);
  const wall = kind === 'condo' ? '#1d2433' : kind === 'office' ? '#161a22' : '#2a1f1b';
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, size, rand, 300, 0.04);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, size, size);

  const litChance = kind === 'condo' ? 0.42 : kind === 'office' ? 0.3 : 0.22;
  const warm = ['#ffcf7a', '#ffb65c', '#ffe2a6', '#f7a04a'];
  const cool = ['#cfe4ff', '#a9c8f2', '#e8f1ff'];
  for (let y = 0; y < size / cell; y++) {
    for (let x = 0; x < size / cell; x++) {
      const wx = x * cell + (kind === 'office' ? 1 : 2);
      const wy = y * cell + 2;
      const ww = kind === 'office' ? 6 : 4;
      const wh = kind === 'lowrise' ? 3 : 4;
      const lit = rand() < litChance;
      if (lit) {
        const palette = kind === 'office' ? cool : rand() < 0.8 ? warm : cool;
        const colour = palette[Math.floor(rand() * palette.length)]!;
        ctx.fillStyle = colour;
        ctx.fillRect(wx, wy, ww, wh);
        ectx.fillStyle = colour;
        ectx.fillRect(wx, wy, ww, wh);
        if (rand() < 0.35) {
          // A curtain or a silhouette breaks the window up.
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(wx, wy, Math.ceil(ww / 2), wh);
          ectx.fillStyle = 'rgba(0,0,0,0.6)';
          ectx.fillRect(wx, wy, Math.ceil(ww / 2), wh);
        }
      } else {
        ctx.fillStyle = kind === 'condo' ? '#0d1524' : '#0a0d14';
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
    if (kind === 'condo') {
      // Balcony slab.
      ctx.fillStyle = '#3a4253';
      ctx.fillRect(0, y * cell + 7, size, 1);
    }
  }
  return { map: toTexture(c), emissive: toTexture(e) };
}

export function waterTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  const rand = mulberry32(21);
  ctx.fillStyle = '#060b1c';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 90; i++) {
    const v = rand();
    ctx.fillStyle = v < 0.2 ? 'rgba(255,170,90,0.20)' : 'rgba(90,120,190,0.16)';
    ctx.fillRect(Math.floor(rand() * 64), Math.floor(rand() * 64), 3 + Math.floor(rand() * 7), 1);
  }
  return toTexture(c);
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 32);
  const rand = mulberry32(8);
  ctx.fillStyle = '#0c130f';
  ctx.fillRect(0, 0, 32, 32);
  speckle(ctx, 32, 32, rand, 220, 0.06);
  return toTexture(c);
}

/** Night sky: navy overhead, sodium-orange light pollution at the horizon. */
export function skyTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(4, 256);
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#02030c');
  gradient.addColorStop(0.3, '#070b22');
  gradient.addColorStop(0.44, '#141736');
  gradient.addColorStop(0.5, '#2b2140');
  gradient.addColorStop(0.53, '#2b2140');
  gradient.addColorStop(1, '#0a0d1c');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Matches the sky at the horizon so fogged geometry melts into it. */
export const FOG_COLOR = 0x2b2140;

/** Soft round sprite for lamp glows, taillights and stars. */
export function glowTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 32);
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Green overhead highway sign. Plain sans lettering, original layout. */
export function signTexture(text: string, sub: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 96);
  ctx.fillStyle = '#0d5a34';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#e9efe6';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = '#f2f5ee';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
  ctx.fillText(text, 128, 38, 228);
  ctx.font = 'bold 17px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#ffd95e';
  ctx.fillText(sub.toUpperCase(), 128, 72, 228);
  const texture = toTexture(c, false);
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Headlight pool projected on the asphalt ahead of the car. */
export function headlightTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 128);
  // An ellipse that is brightest near the bumper and fades out before every edge.
  ctx.scale(1, 2);
  const gradient = ctx.createRadialGradient(32, 46, 1, 32, 34, 30);
  gradient.addColorStop(0, 'rgba(255,244,214,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,236,190,0.3)');
  gradient.addColorStop(1, 'rgba(255,236,190,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
