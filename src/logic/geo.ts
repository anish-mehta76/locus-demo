import type { LatLng, TravelMode } from '@/types';
const rad = Math.PI / 180;
export function km(a: LatLng, b: LatLng) {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const miles = (kilometers: number) => { const m = kilometers * 0.6214; return m < 0.95 ? `${m.toFixed(1)} mile` : `${m.toFixed(1).replace('.0', '')} ${m.toFixed(1) === '1.0' ? 'mile' : 'miles'}`; };
/** Replace with a directions API later; the planner only knows this shape. */
export type TravelTime = (a: LatLng, b: LatLng, mode: TravelMode) => number;
export const estimateTravel: TravelTime = (a, b, mode) => {
  const street = km(a, b) * 1.3;
  const walk = (street / 4.8) * 60;
  const min = mode === 'walk' ? walk : mode === 'transit' ? Math.min(walk, 6 + (street / 20) * 60) : Math.min(walk, 4 + (street / 24) * 60);
  return Math.max(2, Math.round(min));
};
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
