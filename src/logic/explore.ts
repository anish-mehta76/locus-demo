import { TAG, TAGS, tagOf, type Tag } from '@/config/tags';
import type { Hood, Place } from '@/types';

/** What someone is up for: one of the five buttons, or any of the 13 kinds. Empty means everything. */
export type Want = Tag[];
export const WANTS: { title: string; icon: Tag; tags: Want }[] = [
  { title: 'Eat', icon: 'eat', tags: ['eat'] }, { title: 'Coffee', icon: 'cafe', tags: ['cafe'] }, { title: 'Drinks', icon: 'drinks', tags: ['drinks'] },
  { title: 'See', icon: 'museums', tags: ['live', 'museums', 'sights', 'movies'] }, { title: 'Outside', icon: 'outdoors', tags: ['aquarium', 'zoo', 'fun', 'outdoors', 'walks'] },
];
const same = (a: Want, b: Want) => a.length === b.length && a.every((x) => b.includes(x));
export const wantTitle = (w: Want) => WANTS.find((x) => same(x.tags, w))?.title ?? (w.length === 1 ? TAG[w[0]].many : `${w.length} kinds`);

/** Where someone is in Explore. Each tap adds one of these, and going back takes it off. */
export type Step = { cityId: string; borough?: string; want: Want } & (
  | { at: 'open' | 'areas' | 'search' | 'kinds' | 'where' | 'country' }
  | { at: 'hood' | 'about'; hoodId: string }
  /** No neighborhood means the whole city, or the borough when there is one. `near` means around the person instead. */
  | { at: 'places' | 'adjust'; hoodId?: string; near?: boolean }
  | { at: 'place'; placeId: string; hoodId?: string; near?: boolean });
export type StepAt = Step['at'];
export const opening = (cityId: string, borough?: string): Step => ({ at: 'open', cityId, borough, want: [] });

export type Trail = { steps: Step[]; i: number };
export type Move = { do: 'go'; step: Step } | { do: 'swap'; step: Step } | { do: 'to'; i: number } | { do: 'reset'; step: Step };
/** Going forward drops whatever was ahead, as a browser does. */
export function move(t: Trail, m: Move): Trail {
  if (m.do === 'go') return { steps: [...t.steps.slice(0, t.i + 1), m.step], i: t.i + 1 };
  if (m.do === 'swap') return { ...t, steps: t.steps.map((s, k) => (k === t.i ? m.step : s)) };
  if (m.do === 'reset') return { steps: [m.step], i: 0 };
  const i = Math.max(0, Math.min(t.steps.length - 1, m.i));
  return i === t.i ? t : { ...t, i };
}
/** Lists, search and settings leave the map as it was, so it follows the last step that has a place on it. */
const ON_MAP: StepAt[] = ['open', 'areas', 'hood', 'places', 'place'];
export function mapStep({ steps, i }: Trail): Step {
  for (let k = i; k >= 0; k--) if (ON_MAP.includes(steps[k].at)) return steps[k];
  return { ...steps[i], at: 'open' } as Step;
}
/** A neighborhood opens on its one line. If they've said what they're after, it goes straight to the picks. */
export const intoHood = (from: Step, hoodId: string): Step => ({ at: from.want.length ? 'places' : 'hood', cityId: hoodId.split(':')[0], borough: from.borough, want: from.want, hoodId });

const tallies = new WeakMap<Place[], Map<string, Partial<Record<Tag, number>>>>();
/** How many of each kind every neighborhood has. */
export function tally(places: Place[]) {
  let t = tallies.get(places);
  if (!t) {
    t = new Map();
    for (const p of places) { let n = t.get(p.hoodId); if (!n) t.set(p.hoodId, (n = {})); const k = tagOf(p); n[k] = (n[k] ?? 0) + 1; }
    tallies.set(places, t);
  }
  return t;
}
export type Area = { h: Hood; n: number; /** 0 has none, 3 has the most. */ heat: 0 | 1 | 2 | 3 };
/** Neighborhoods with the most of something first. The greenest are about the top twentieth, and always at least one. */
export function areasFor(hoods: Hood[], places: Place[], want: Want): Area[] {
  const t = tally(places), tags: readonly Tag[] = want.length ? want : TAGS, count = (h: Hood) => tags.reduce<number>((n, k) => n + (t.get(h.id)?.[k] ?? 0), 0);
  const list = hoods.map((h) => ({ h, n: count(h) })).sort((a, b) => b.n - a.n || a.h.name.localeCompare(b.h.name));
  // Neighborhoods with the same number get the same color, however many of them there are.
  const least = [0.05, 0.18, 0.45].map((share) => Math.max(1, list[Math.min(list.length - 1, Math.floor(list.length * share))]?.n ?? 1));
  return list.map((x) => ({ ...x, heat: x.n < least[2] ? 0 : x.n >= least[0] ? 3 : x.n >= least[1] ? 2 : 1 }));
}

/** Where to open a city for someone who hasn't said where home is: the neighborhood in the middle of its best-known places. */
export function heartOf(hoods: Hood[], places: Place[]): Hood {
  const known = places.filter((p) => p.fame === 3), busiest = hoods.reduce((a, b) => (b.count > a.count ? b : a));
  if (!known.length) return busiest;
  // The middle one each way, so a single far-off beach doesn't drag it out to sea.
  const mid = (of: (p: Place) => number) => known.map(of).sort((a, b) => a - b)[known.length >> 1], lat = mid((p) => p.lat), lng = mid((p) => p.lng);
  return hoods.reduce((a, b) => ((b.lat - lat) ** 2 + (b.lng - lng) ** 2 < (a.lat - lat) ** 2 + (a.lng - lng) ** 2 ? b : a));
}

/** Where a sheet comes to rest. `low` leaves the map in charge; `high` is as far as its content, or the screen, allows. */
export function sheetStops({ content, screen, top, tall }: { content: number; screen: number; /** Kept clear above the sheet. */ top: number; /** Goes straight up. */ tall?: boolean }) {
  const most = Math.max(0, screen - top), cap = Math.min(most, Math.round(screen * 0.62)), high = tall ? most : Math.min(most, content), low = tall ? most : Math.min(cap, content);
  return { low, high, lifts: high - low > 24 };
}
/** What letting go of a dragged sheet means. A quick flick counts even when it's short. */
export function dropped(dy: number, speed: number): 'up' | 'down' | 'stay' {
  if (Math.abs(dy) < 12) return 'stay';
  if (dy > 56 || (speed > 600 && dy > 0)) return 'down';
  return dy < -56 || (speed < -600 && dy < 0) ? 'up' : 'stay';
}
