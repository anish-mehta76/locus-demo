import { CATEGORY_LABEL, type Category, type Place } from '@/types';
import { dayOf, type Outing } from './journal';
import { countByCategory } from './visits';

/** A month ("2026-12") or a year ("2026"), as it's written in the address. */
export type When = { key: string; year: number; /** 0 to 11. Not there for a whole year. */ month?: number };
export function readWhen(key: unknown): When | null {
  const m = typeof key === 'string' && /^(20\d\d)(?:-(0[1-9]|1[0-2]))?$/.exec(key);
  return m ? { key: m[0], year: Number(m[1]), ...(m[2] && { month: Number(m[2]) - 1 }) } : null;
}
export const monthKey = (at: number) => dayOf(at).slice(0, 7);
export const isNow = (w: When, now = Date.now()) => dayOf(now).startsWith(w.key);
const month = (w: When) => new Date(w.year, w.month!, 1).toLocaleDateString('en-US', { month: 'long' });
/** "December", "December 2025" when that isn't this year, or "2026". */
export const whenName = (w: When, now = Date.now()) => (w.month === undefined ? `${w.year}` : `${month(w)}${w.year === new Date(now).getFullYear() ? '' : ` ${w.year}`}`);

export type Recap = {
  when: When; /** Days out, counting a place once a day. */ visits: number;
  /** Everywhere they went, latest first. */ places: Place[]; /** The ones they'd never been to before. */ fresh: Place[];
  kinds: { c: Category; n: number }[]; /** Only when one kind is ahead of the rest. */ top?: { c: Category; n: number };
  best?: { place: Place; score: number }; /** Somewhere they went more than once. */ most?: { place: Place; n: number };
  hoods: { id: string; n: number }[]; cities: { id: string; n: number }[];
};
const tally = (ids: string[]) => { const n = new Map<string, number>(); for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1); return [...n].map(([id, k]) => ({ id, n: k })).sort((a, b) => b.n - a.n); };
/** Everything comes from dated visits. A place they only remember having been to isn't guessed into a month. */
export function recapOf(list: Outing[], when: When, place: (id: string) => Place | undefined, scoreOf: (id: string) => number | null): Recap {
  const first = new Map<string, number>(), dated = list.filter((x): x is Outing & { at: number } => x.at !== null && !!place(x.placeId));
  for (const x of dated) first.set(x.placeId, Math.min(first.get(x.placeId) ?? Infinity, x.at));
  const mine = dated.filter((x) => dayOf(x.at).startsWith(when.key)), times = tally(mine.map((x) => x.placeId));
  const places = [...new Set(mine.map((x) => x.placeId))].map((id) => place(id)!), kinds = countByCategory(places).sort((a, b) => b.n - a.n);
  const [best] = places.flatMap((p) => { const score = scoreOf(p.id); return score === null ? [] : [{ place: p, score }]; }).sort((a, b) => b.score - a.score);
  return {
    when, visits: mine.length, places, fresh: places.filter((p) => dayOf(first.get(p.id)!).startsWith(when.key)), kinds,
    ...(kinds[0] && kinds[0].n > (kinds[1]?.n ?? 0) && { top: kinds[0] }), ...(best && { best }), ...(times[0]?.n > 1 && { most: { place: place(times[0].id)!, n: times[0].n } }),
    hoods: tally(places.map((p) => p.hoodId)), cities: tally(places.map((p) => p.cityId)),
  };
}
/** Which recaps there's something to say in: this month, last month, then the year. In January the year worth looking back on is the last one. */
export function recapsFor(list: Outing[], known: (id: string) => boolean, now = Date.now()): When[] {
  const days = list.flatMap((x) => (x.at !== null && known(x.placeId) ? [dayOf(x.at)] : [])), d = new Date(now), last = new Date(d.getFullYear(), d.getMonth() - 1, 15).getTime();
  return [monthKey(now), monthKey(last), `${d.getFullYear() - (d.getMonth() ? 0 : 1)}`].filter((k) => days.some((x) => x.startsWith(k))).map((k) => readWhen(k)!);
}
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** "6 places, 4 of them new to you" */
export function sumUp(r: Recap, who: 'you' | 'me' = 'you') {
  const n = r.places.length, k = r.fresh.length;
  return `${many(n, 'place')}${!k ? '' : k === n ? `, ${n === 1 ? '' : n === 2 ? 'both ' : 'all '}new to ${who}` : `, ${k} of them new to ${who}`}`;
}
/** A text to a friend. Only what they'd say themselves: counts, their favorite and what they did most. */
export const recapText = (r: Recap, brand: string, hoodName: (id: string) => string, now = Date.now()) => [
  `My ${whenName(r.when, now)}${isNow(r.when, now) ? ' so far' : ''} on ${brand}: ${sumUp(r, 'me')}.`,
  r.top && r.top.n > 1 ? `Mostly ${CATEGORY_LABEL[r.top.c].toLowerCase()}.` : '', r.best ? `Best of them: ${r.best.place.name}, ${hoodName(r.best.place.hoodId)}.` : '',
].filter(Boolean).join('\n');
