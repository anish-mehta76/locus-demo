import { rankedAs } from './ranking';
import { CATEGORIES, type Category, type Place } from '@/types';

/** One place on someone's map. No score means they've been but haven't ranked it. */
export type Visit = { place: Place; score: number | null };
/** Best first, with anything unranked at the end. */
export const sortVisits = (v: Visit[]) => [...v].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
/** The kinds of place in a list with how many of each, in the app's usual order. */
export const countByCategory = (places: Place[]): { c: Category; n: number }[] =>
  CATEGORIES.map((c) => ({ c, n: places.filter((p) => rankedAs(p) === c).length })).filter((x) => x.n);
/** Cities someone has places in, busiest first. */
export function citiesOf(places: Place[]) {
  const n = new Map<string, number>();
  for (const p of places) n.set(p.cityId, (n.get(p.cityId) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
/** A mixed starter list for the sample account: one of each kind before a second of any. */
export function firstWants(places: Place[], been: string[], limit = 7) {
  const seen = new Set(been), turn = new Map<Category, number>();
  return places.filter((p) => !seen.has(p.id)).map((p) => { const k = turn.get(p.category) ?? 0; turn.set(p.category, k + 1); return { id: p.id, k }; })
    .sort((a, b) => a.k - b.k).slice(0, limit).map((x) => x.id);
}
