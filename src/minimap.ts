/** The corner minimap: the lakeshore, the route, the landmarks and a blinking car. */
import { LANDMARKS, ROUTE_KM } from '../shared/route';

const W = 184;
const H = 112;

/** Route position (0..1) to minimap pixels. West is left, the lake is at the bottom. */
function routePoint(t: number): [number, number] {
  const x = 14 + t * (W - 34);
  const y = 44 + Math.sin(t * Math.PI * 1.15 + 0.5) * 9 - t * 6;
  return [x, y];
}

export function createMinimap(canvas: HTMLCanvasElement): (km: number, time: number) => void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  // The static layer is drawn once.
  const base = document.createElement('canvas');
  base.width = W;
  base.height = H;
  const b = base.getContext('2d')!;
  b.fillStyle = '#10142a';
  b.fillRect(0, 0, W, H);
  // City blocks north of the highway.
  b.strokeStyle = 'rgba(141,147,173,0.16)';
  b.lineWidth = 1;
  for (let x = 6; x < W; x += 13) {
    b.beginPath();
    b.moveTo(x + 0.5, 0);
    b.lineTo(x + 0.5, H);
    b.stroke();
  }
  for (let y = 5; y < H; y += 11) {
    b.beginPath();
    b.moveTo(0, y + 0.5);
    b.lineTo(W, y + 0.5);
    b.stroke();
  }
  // Lake Ontario.
  b.fillStyle = '#0a2440';
  b.beginPath();
  b.moveTo(0, H);
  for (let i = 0; i <= 40; i++) {
    const [x, y] = routePoint(i / 40 - 0.08);
    b.lineTo(x - 8, y + 13 + Math.sin(i * 0.9) * 2.5);
  }
  b.lineTo(W, 44);
  b.lineTo(W, H);
  b.closePath();
  b.fill();
  b.fillStyle = 'rgba(120,170,230,0.5)';
  b.font = 'bold 9px sans-serif';
  b.fillText('LAKE ONTARIO', 62, H - 12);
  // The route.
  const trace = (from: number, to: number) => {
    b.beginPath();
    for (let i = 0; i <= 40; i++) {
      const [x, y] = routePoint(from + ((to - from) * i) / 40);
      if (i === 0) b.moveTo(x, y);
      else b.lineTo(x, y);
    }
    b.stroke();
  };
  b.lineCap = 'round';
  b.strokeStyle = '#05060d';
  b.lineWidth = 7;
  trace(-0.08, 1.08);
  b.strokeStyle = '#8d93ad';
  b.lineWidth = 3;
  trace(-0.08, 1.08);
  // Landmarks.
  for (const landmark of LANDMARKS) {
    const [x, y] = routePoint(landmark.km / ROUTE_KM);
    b.fillStyle = landmark.key === 'cn-tower' ? '#ff3d7f' : '#f2e9d0';
    b.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
  }
  // The tower marker at the end of the line.
  const [tx, ty] = routePoint(1);
  b.fillStyle = '#ff3d7f';
  b.beginPath();
  b.moveTo(tx + 5, ty - 22);
  b.lineTo(tx + 8, ty - 3);
  b.lineTo(tx + 2, ty - 3);
  b.closePath();
  b.fill();
  b.fillRect(tx + 1, ty - 13, 8, 3);

  return (km, time) => {
    ctx.drawImage(base, 0, 0);
    // Driven stretch.
    ctx.strokeStyle = '#ff9a3c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const end = Math.min(1, km / ROUTE_KM);
    for (let i = 0; i <= 30; i++) {
      const [x, y] = routePoint((end * i) / 30);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const [cx, cy] = routePoint(end);
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    ctx.fillStyle = `rgba(255,154,60,${0.25 + pulse * 0.25})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 7 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(cx) - 3, Math.round(cy) - 3, 6, 6);
    ctx.fillStyle = '#ff2a1e';
    ctx.fillRect(Math.round(cx) - 4, Math.round(cy) - 1, 2, 2);
  };
}
