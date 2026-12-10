import { dayNumber } from '../shared/daily';
import type { Tier } from '../shared/rarity';
import { ROUTE_KM, landmarkAt } from '../shared/route';

export const TIER_EMOJI: Record<Tier, string> = {
  stall: '🟥',
  obvious: '⬜',
  solid: '🟨',
  rare: '🟩',
  legendary: '🟪',
};

export const TIER_LABEL: Record<Tier, string> = {
  stall: 'Stalled',
  obvious: 'Obvious',
  solid: 'Solid',
  rare: 'Rare',
  legendary: 'Deep cut',
};

/** Ten-slot road with the car where you finished and the tower at the end. */
function roadLine(totalKm: number): string {
  const slots = 10;
  const position = Math.min(slots - 1, Math.floor((totalKm / ROUTE_KM) * slots));
  let line = '';
  for (let i = 0; i < slots; i++) line += i === position ? '🚗' : i < position ? '▪️' : '▫️';
  return `${line}🗼`;
}

export function shareText(date: string, tiers: Tier[], totalKm: number, url: string): string {
  const place = landmarkAt(totalKm).name;
  return [
    `Drake: Late Night Drive #${dayNumber(date)}`,
    `${totalKm.toFixed(2)} km → ${place}`,
    tiers.map((t) => TIER_EMOJI[t]).join(''),
    roadLine(totalKm),
    url,
  ].join('\n');
}
