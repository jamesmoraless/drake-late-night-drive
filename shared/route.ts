/** The drive: east along the Gardiner from Humber Bay to the CN Tower. */

export const ROUTE_KM = 8;

export interface Landmark {
  key: string;
  name: string;
  /** Where this stretch of the route begins. */
  km: number;
  /** Line shown on the results card. */
  blurb: string;
}

export const LANDMARKS: readonly Landmark[] = [
  { key: 'humber', name: 'Humber Bay', km: 0, blurb: 'Still idling by the Humber Bay condos.' },
  { key: 'sunnyside', name: 'Sunnyside', km: 1.2, blurb: 'Rolled past Sunnyside with the lake on your right.' },
  { key: 'ontario-place', name: 'Ontario Place', km: 2.6, blurb: 'Pulled up beside Ontario Place.' },
  { key: 'exhibition', name: 'Exhibition Place', km: 3.8, blurb: 'Made it to the Exhibition grounds.' },
  { key: 'fort-york', name: 'Fort York', km: 5.0, blurb: 'Reached Fort York, downtown is right there.' },
  { key: 'rogers-centre', name: 'Rogers Centre', km: 6.4, blurb: 'Parked in the shadow of the Rogers Centre dome.' },
  { key: 'cn-tower', name: 'CN Tower', km: 7.4, blurb: 'You made it. The CN Tower fills the windshield.' },
];

/** Overhead gantry signs, by km. */
export const SIGNS: readonly { km: number; text: string; sub: string }[] = [
  { km: 0.7, text: 'Gardiner Expwy', sub: 'EAST · Downtown' },
  { km: 2.1, text: 'Jameson Ave', sub: 'EXIT 1 km' },
  { km: 3.4, text: 'Lake Shore Blvd', sub: 'Exhibition' },
  { km: 5.6, text: 'Spadina Ave', sub: 'EXIT ONLY' },
  { km: 6.7, text: 'York St', sub: 'Harbourfront' },
  { km: 7.25, text: 'Bay St', sub: 'Downtown' },
];

export function clampToRoute(km: number): number {
  return Math.min(ROUTE_KM, Math.max(0, km));
}

/** The stretch of the route a given distance lands in. */
export function landmarkAt(km: number): Landmark {
  let current = LANDMARKS[0]!;
  for (const landmark of LANDMARKS) {
    if (km + 1e-9 >= landmark.km) current = landmark;
  }
  return current;
}
