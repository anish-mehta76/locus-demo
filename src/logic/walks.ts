import type { LatLng, Place } from '@/types';
import { km } from './geo';

export const isWalk = (p: Place) => p.category === 'walks' && !!p.path && p.kind !== 'bike ride';
const priority = (p: Place) => p.waypoints ? 0 : p.kind === 'shopping street' && p.fame === 3 ? 6 :
  /park/i.test(p.name) && p.fame === 3 ? 5 : 1 + p.fame;
export function walkingRoutes(places: Place[], maxMinutes: number, shopping: boolean) {
  return places.filter(p => isWalk(p) && p.minutes <= maxMinutes && (!shopping || p.kind === 'shopping street'))
    .sort((a, b) => priority(b) - priority(a) || a.minutes - b.minutes || a.name.localeCompare(b.name));
}

export type Pause = { segment: number; point: LatLng; remaining: number; back: number };
const cache = new WeakMap<Place, WeakMap<Place, Pause | null>>();

// Project onto the segments, including stretches between the recorded waypoints.
export function passingStop(walk: Place | undefined, stop: Place, minutes?: number): Pause | null {
  if (!walk?.path || !isWalk(walk) || stop.path) return null;
  let row = cache.get(walk);
  if (!row) cache.set(walk, row = new WeakMap());
  if (minutes === undefined && row.has(stop)) return row.get(stop)!;
  const path = walk.path, scale = Math.cos(stop.lat * Math.PI / 180);
  let total = 0, along = 0, nearest = Infinity, segment = 0, point = path[0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], length = km(a, b);
    if (!length) continue;
    const dx = (b.lng - a.lng) * scale, dy = b.lat - a.lat;
    const fraction = Math.max(0, Math.min(1, ((stop.lng - a.lng) * scale * dx + (stop.lat - a.lat) * dy) / (dx * dx + dy * dy)));
    const q = { lat: a.lat + fraction * dy, lng: a.lng + fraction * (b.lng - a.lng) };
    const d = km(q, stop);
    if (d < nearest) { nearest = d; along = total + fraction * length; segment = i; point = q; }
    total += length;
  }
  const duration = minutes ?? walk.minutes;
  const remaining = Math.round(duration * (1 - along / total) / 5) * 5;
  const pause = nearest <= .16 && nearest * 2 + .08 < km(path[path.length - 1], stop) &&
    remaining >= 5 && duration - remaining >= 5
    ? { segment, point, remaining, back: Math.ceil(nearest * 16.25) } : null;
  if (minutes === undefined) row.set(stop, pause);
  return pause;
}

// One outgoing line per numbered stop, including any walk resumed after a visit.
export function routeParts(places: Place[], stops: { resume?: Pause }[]) {
  return places.map((p, i) => {
    const pause = stops[i + 1]?.resume, resume = stops[i].resume;
    if (pause && p.path) return { ...p, path: [...p.path.slice(0, pause.segment), pause.point] };
    if (resume && places[i - 1]?.path) return { ...p, path: [p, resume.point, ...places[i - 1].path!.slice(resume.segment)] };
    return p;
  });
}
