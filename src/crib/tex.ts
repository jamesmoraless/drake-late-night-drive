/** Canvas-drawn textures for the house. No image files. */
import * as THREE from 'three';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, repeat: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
}

export interface LabelOptions {
  width?: number;
  height?: number;
  bg?: string;
  fg?: string;
  border?: string;
  size?: number;
}

/** A small sign: centred lines of plain lettering. */
export function labelTexture(lines: string[], options: LabelOptions = {}): THREE.CanvasTexture {
  const { width = 256, height = 96, bg = '#14110f', fg = '#f2e9d0', border, size = 30 } = options;
  const [c, ctx] = canvas(width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, width - 8, height - 8);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${size}px Arial, Helvetica, sans-serif`;
  const step = size * 1.15;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * step, width - 20));
  const texture = finish(c, false);
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Two-tone tiles, for marble floors. */
export function checkerTexture(a: string, b: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 32);
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillRect(16, 16, 16, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 6; i++) ctx.fillRect((i * 11) % 32, (i * 7) % 32, 5, 1);
  return finish(c, true);
}

/** Planks or panels: a base colour with darker seams. */
export function plankTexture(base: string, seam: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 32);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = seam;
  for (let y = 0; y < 32; y += 8) ctx.fillRect(0, y, 32, 1);
  for (let y = 0; y < 32; y += 8) ctx.fillRect((y * 5) % 32, y, 1, 8);
  return finish(c, true);
}

/** A full basketball court, 30 by 18, with plain markings and no logos. */
export function courtTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(480, 288);
  ctx.fillStyle = '#b9824a';
  ctx.fillRect(0, 0, 480, 288);
  ctx.fillStyle = 'rgba(70,40,15,0.25)';
  for (let y = 0; y < 288; y += 6) ctx.fillRect(0, y, 480, 1);
  ctx.strokeStyle = '#f4efe2';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, 456, 264);
  ctx.beginPath();
  ctx.moveTo(240, 12);
  ctx.lineTo(240, 276);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(240, 144, 30, 0, Math.PI * 2);
  ctx.stroke();
  for (const side of [0, 1]) {
    const edge = side ? 468 : 12;
    const dir = side ? -1 : 1;
    ctx.fillStyle = '#1b1a1f';
    ctx.fillRect(Math.min(edge, edge + dir * 92), 104, 92, 80);
    ctx.strokeRect(Math.min(edge, edge + dir * 92), 104, 92, 80);
    ctx.beginPath();
    ctx.arc(edge + dir * 92, 144, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(edge + dir * 26, 144, 114, -Math.PI / 2, Math.PI / 2, Boolean(side));
    ctx.stroke();
  }
  ctx.fillStyle = '#d9a441';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 26px Arial, Helvetica, sans-serif';
  ctx.fillText('THE 6', 240, 144);
  const texture = finish(c, false);
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Pool water: pale blue with drifting highlights. */
export function poolTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  ctx.fillStyle = '#1c6f96';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = i % 3 ? 'rgba(150,230,255,0.28)' : 'rgba(255,255,255,0.3)';
    ctx.fillRect((i * 37) % 64, (i * 23) % 64, 4 + (i % 6), 1);
  }
  return finish(c, true);
}

/** Courtyard paving: pale stone set in a diamond pattern. */
export function harlequinTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 32);
  ctx.fillStyle = '#8f8572';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#b9ad94';
  ctx.beginPath();
  ctx.moveTo(16, 1);
  ctx.lineTo(31, 16);
  ctx.lineTo(16, 31);
  ctx.lineTo(1, 16);
  ctx.closePath();
  ctx.fill();
  return finish(c, true);
}
