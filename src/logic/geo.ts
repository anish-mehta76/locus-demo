import type { LatLng, TravelMode } from '@/types';
const rad = Math.PI / 180;
export function km(a: LatLng, b: LatLng) {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const miles = (kilometers: number) => { const m = kilometers * 0.6214; return m < 0.95 ? `${m.toFixed(1)} mile` : `${m.toFixed(1).replace('.0', '')} ${m.toFixed(1) === '1.0' ? 'mile' : 'miles'}`; };
/** Minutes between two points. The planner only knows this shape. */
export type TravelTime = (a: LatLng, b: LatLng, mode: TravelMode) => number;
export const WALK_KMH = 4.8;
const streetKm = (a: LatLng, b: LatLng) => km(a, b) * 1.3;
/** Walks worked out along real streets so far. They replace the estimate, in both directions. */
const walked = new Map<string, number>(), spot = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
export const rememberWalk = (a: LatLng, b: LatLng, minutes: number) => { walked.set(`${spot(a)}>${spot(b)}`, minutes); walked.set(`${spot(b)}>${spot(a)}`, minutes); };
const guessWalk = (a: LatLng, b: LatLng) => (streetKm(a, b) / WALK_KMH) * 60;
export const walkMinutes = (a: LatLng, b: LatLng) => (walked.size ? walked.get(`${spot(a)}>${spot(b)}`) : undefined) ?? guessWalk(a, b);
/** A ride includes getting to it and waiting. */
export const rideMinutes = (a: LatLng, b: LatLng, mode: TravelMode) => (mode === 'walk' ? Infinity : mode === 'transit' ? 6 + (streetKm(a, b) / 20) * 60 : 4 + (streetKm(a, b) / 24) * 60);
/** Nobody waits for a train to save a few minutes, so a ride has to beat walking by more than this. */
const WORTH_RIDING = 5;
export const beatsRiding = (walk: number, a: LatLng, b: LatLng, mode: TravelMode) => walk <= rideMinutes(a, b, mode) + WORTH_RIDING;
/** Whether this would be walked, going by distance alone. */
export const walkedLeg = (a: LatLng, b: LatLng, mode: TravelMode) => beatsRiding(guessWalk(a, b), a, b, mode);
export const estimateTravel: TravelTime = (a, b, mode) => { const walk = walkMinutes(a, b); return Math.max(2, Math.round(beatsRiding(walk, a, b, mode) ? walk : rideMinutes(a, b, mode))); };
/** Points along the shortest path over the globe. Works across the date line and near the poles. */
export function greatCircle(a: LatLng, b: LatLng, steps = 48): LatLng[] {
  const v = (p: LatLng) => [Math.cos(p.lat * rad) * Math.cos(p.lng * rad), Math.cos(p.lat * rad) * Math.sin(p.lng * rad), Math.sin(p.lat * rad)];
  const A = v(a), B = v(b);
  const w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const s = w < 1e-6 ? [1 - t, t] : [Math.sin((1 - t) * w) / Math.sin(w), Math.sin(t * w) / Math.sin(w)];
    const p = [0, 1, 2].map((k) => s[0] * A[k] + s[1] * B[k]);
    return { lat: Math.atan2(p[2], Math.hypot(p[0], p[1])) / rad, lng: Math.atan2(p[1], p[0]) / rad };
  });
}
