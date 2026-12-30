import type { Category, Place } from '@/types';

/**
 * Rank by comparing. You drop a place in one of three piles, then answer "which did you like more?"
 * until its spot in that pile is known. Scores come from position; nobody types a number.
 *
 * Only places in the same category are ever compared: a walk is never up against a restaurant. Each pile is saved as one
 * list, but only the order within a category means anything, so everything here that reads the order asks for the category.
 */
/** The category a place is ranked in. Food halls and food courts are sights to the planner, but people compare them with places to eat. */
export const rankedAs = (p: Pick<Place, 'category' | 'kind'>): Category => (p.kind === 'market hall' ? 'food' : p.category);
export type CategoryOf = (id: string) => string | undefined;
export type Bucket = 'great' | 'fine' | 'no';
export type Ranking = Record<Bucket, string[]>; // best first
export const BUCKETS: { id: Bucket; label: string; line: string; low: number; high: number }[] = [
  { id: 'great', label: 'Loved it', line: 'I’d take a friend', low: 7, high: 10 },
  { id: 'fine', label: 'It was alright', line: 'Fine, not a plan', low: 4, high: 6.9 },
  { id: 'no', label: 'Wouldn’t go back', line: 'Once was enough', low: 1, high: 3.9 },
];
export const emptyRanking = (): Ranking => ({ great: [], fine: [], no: [] });
export const bucketOf = (r: Ranking, id: string) => BUCKETS.find((b) => r[b.id].includes(id))?.id;
export const remove = (r: Ranking, id: string): Ranking => ({ great: r.great.filter((x) => x !== id), fine: r.fine.filter((x) => x !== id), no: r.no.filter((x) => x !== id) });

const alike = (ids: string[], id: string, categoryOf: CategoryOf) => { const c = categoryOf(id); return ids.filter((x) => categoryOf(x) === c); };
/** Evenly spaced inside the pile's range among its own category, so a lone favorite is an 8.5 with room above and below. */
export function scoreOf(r: Ranking, id: string, categoryOf: CategoryOf): number | null {
  const b = BUCKETS.find((x) => r[x.id].includes(id));
  if (!b) return null;
  const list = alike(r[b.id], id, categoryOf), n = list.length, i = list.indexOf(id);
  return Math.round((b.high - ((b.high - b.low) * (i + 0.5)) / n) * 10) / 10;
}
export type Duel = { bucket: Bucket; id: string; list: string[]; lo: number; hi: number };
export const startDuel = (r: Ranking, id: string, bucket: Bucket, categoryOf: CategoryOf): Duel => { const list = alike(r[bucket], id, categoryOf).filter((x) => x !== id); return { bucket, id, list, lo: 0, hi: list.length }; };
export const isSettled = (d: Duel) => d.lo >= d.hi;
export const rival = (d: Duel) => d.list[(d.lo + d.hi) >> 1];
/** Halves the remaining spots each time: 100 places take at most 7 questions. */
export function answer(d: Duel, says: 'new' | 'old' | 'same'): Duel {
  const mid = (d.lo + d.hi) >> 1;
  return says === 'new' ? { ...d, hi: mid } : says === 'old' ? { ...d, lo: mid + 1 } : { ...d, lo: mid + 1, hi: mid + 1 };
}
export const questionsLeft = (d: Duel) => Math.ceil(Math.log2(d.hi - d.lo + 1));
export function settle(r: Ranking, d: Duel): Ranking {
  const clean = remove(r, d.id), list = [...clean[d.bucket]];
  // Right above the one it beat, or right below the last of its category.
  const below = list.indexOf(d.list[d.lo]), above = list.indexOf(d.list[d.lo - 1]);
  list.splice(below >= 0 ? below : above >= 0 ? above + 1 : list.length, 0, d.id);
  return { ...clean, [d.bucket]: list };
}
/** Everything ranked, all categories together. Only for looking things up: the order across categories means nothing. */
export const ordered = (r: Ranking) => BUCKETS.flatMap((b) => r[b.id]);
/** Everything ranked in the same category as this place, best first. */
export const rankedWith = (r: Ranking, id: string, categoryOf: CategoryOf) => alike(ordered(r), id, categoryOf);
/** The best of each category, starting with the categories ranked most. Leaves out anything they wouldn't go back to. */
export function favorites(r: Ranking, categoryOf: CategoryOf): string[] {
  const by = new Map<string | undefined, string[]>();
  for (const id of [...r.great, ...r.fine]) { const c = categoryOf(id); by.set(c, [...(by.get(c) ?? []), id]); }
  return [...by.values()].sort((a, b) => b.length - a.length).map((ids) => ids[0]);
}
