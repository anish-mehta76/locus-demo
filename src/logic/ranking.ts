/**
 * Rank by comparing. You drop a place in one of three piles, then answer "which did you like more?"
 * until its spot in that pile is known. Scores come from position; nobody types a number.
 */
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

/** Evenly spaced inside the pile's range, so a lone favorite is an 8.5 with room above and below. */
export function scoreOf(r: Ranking, id: string): number | null {
  const b = BUCKETS.find((x) => r[x.id].includes(id));
  if (!b) return null;
  const n = r[b.id].length, i = r[b.id].indexOf(id);
  return Math.round((b.high - ((b.high - b.low) * (i + 0.5)) / n) * 10) / 10;
}
export type Duel = { bucket: Bucket; id: string; list: string[]; lo: number; hi: number };
export const startDuel = (r: Ranking, id: string, bucket: Bucket): Duel => { const list = r[bucket].filter((x) => x !== id); return { bucket, id, list, lo: 0, hi: list.length }; };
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
  list.splice(d.lo, 0, d.id);
  return { ...clean, [d.bucket]: list };
}
export const ordered = (r: Ranking) => BUCKETS.flatMap((b) => r[b.id]);
