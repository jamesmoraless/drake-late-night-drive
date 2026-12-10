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

export interface Challenge {
  km: number;
  /** Day number the challenger drove on. */
  day: number;
}

/** A link back to the game that carries the distance to beat. */
export function challengeUrl(base: string, date: string, totalKm: number): string {
  return `${base}?beat=${totalKm.toFixed(2)}&day=${dayNumber(date)}`;
}

/** Reads a challenge out of a page URL's query string. Anything odd is ignored. */
export function parseChallenge(search: string): Challenge | null {
  const params = new URLSearchParams(search);
  const beat = params.get('beat');
  const dayText = params.get('day');
  if (!beat || !dayText || !/^\d{1,2}(\.\d{1,2})?$/.test(beat) || !/^\d{1,5}$/.test(dayText)) return null;
  const km = Number(beat);
  const day = Number(dayText);
  if (km < 0 || km > ROUTE_KM || day < 1) return null;
  return { km, day };
}

export function shareText(date: string, tiers: Tier[], totalKm: number, url: string): string {
  const landmark = landmarkAt(totalKm);
  // One line of bragging (or the opposite) for the two endings.
  const badge = landmark.key === 'cn-tower' ? ' · Views from the top' : totalKm < 1 ? ' · Walk of shame' : '';
  return [
    `Drake: Late Night Drive #${dayNumber(date)}`,
    `${totalKm.toFixed(2)} km → ${landmark.name}${badge}`,
    tiers.map((t) => TIER_EMOJI[t]).join(''),
    roadLine(totalKm),
    `Think you know Drake better? Beat my ${totalKm.toFixed(2)} km:`,
    challengeUrl(url, date, totalKm),
  ].join('\n');
}
