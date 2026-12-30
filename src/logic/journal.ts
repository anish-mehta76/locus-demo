import { CATEGORIES, type Category, type Entry, type Place } from '@/types';
import { rankedAs } from './ranking';

/** One day at one place, with whatever they wrote about it. No date means they went before the app kept dates. */
export type Outing = { key: string; placeId: string; at: number | null; entries: Entry[] };

const pad = (n: number) => String(n).padStart(2, '0');
/** The calendar day where they are, as "2026-05-03". Text, so it sorts and compares as it reads. */
export const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();
/** The same clock-free moment on another day. Noon, so changing clocks or a short flight doesn't move it to the day before. */
export const shiftDay = (at: number, by: number) => { const d = new Date(at); return noon(d.getFullYear(), d.getMonth(), d.getDate() + by); };
/** A month or a year away, landing on the last day where that month is shorter. */
export function shiftMonth(at: number, by: number) { const d = new Date(at), last = new Date(d.getFullYear(), d.getMonth() + by + 1, 0); return noon(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate())); }
/** Never later than today, and today means now. */
export const settleDay = (at: number, now = Date.now()) => (dayOf(at) >= dayOf(now) ? now : at);
/** The weeks of a month, Sunday first, with gaps where it starts and ends mid-week. */
export function monthGrid(at: number): (number | null)[][] {
  const d = new Date(at), y = d.getFullYear(), m = d.getMonth(), days = new Date(y, m + 1, 0).getDate(), lead = new Date(y, m, 1).getDay();
  const cells = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => noon(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
/** "Today", "Yesterday", "Tue, May 5", or with the year when it isn't this one. */
export function dayLabel(at: number, now = Date.now()) {
  const day = dayOf(at);
  if (day === dayOf(now)) return 'Today';
  if (day === dayOf(shiftDay(now, -1))) return 'Yesterday';
  return new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });
}
export const longDay = (at: number) => new Date(at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const monthLabel = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

type Been = { checkins: string[]; visits: Record<string, number[]>; journal: Record<string, Entry> };
/** Every outing, newest first, with undated ones at the end. Visits and write-ups of the same place on the same day are one. */
export function timeline({ checkins, visits, journal }: Been, only?: string): Outing[] {
  const out = new Map<string, Outing>(), dated = new Set<string>();
  const on = (placeId: string, at: number) => {
    const key = `${placeId}|${dayOf(at)}`, have = out.get(key);
    dated.add(placeId);
    if (have) { have.at = Math.max(have.at!, at); return have; }
    const x: Outing = { key, placeId, at, entries: [] };
    out.set(key, x);
    return x;
  };
  const real = (at: unknown): at is number => typeof at === 'number' && Number.isFinite(at) && at > 0;
  for (const [id, times] of Object.entries(visits)) if (!only || id === only) for (const at of times ?? []) if (real(at)) on(id, at);
  for (const e of Object.values(journal)) if ((!only || e.placeId === only) && real(e.at)) on(e.placeId, e.at).entries.push(e);
  // `when` has a date for these, but it's only when something was last saved about them, so it isn't passed off as a visit.
  for (const id of new Set(checkins)) if ((!only || id === only) && !dated.has(id)) out.set(`${id}|`, { key: `${id}|`, placeId: id, at: null, entries: [] });
  for (const x of out.values()) x.entries.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
  return [...out.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || (a.key < b.key ? -1 : 1));
}
export type Month = { key: string; title: string; outings: Outing[] };
/** Splits a timeline, already in order, under month headings. */
export function byMonth(list: Outing[]): Month[] {
  const out: Month[] = [];
  for (const x of list) {
    const key = x.at === null ? 'undated' : dayOf(x.at).slice(0, 7);
    if (out[out.length - 1]?.key !== key) out.push({ key, title: x.at === null ? 'No date saved' : monthLabel(x.at), outings: [] });
    out[out.length - 1].outings.push(x);
  }
  return out;
}

export type Companion = { /** A friend's id, or a typed name in lower case. */ key: string; name: string };
/** Who came. Friends come first in `people` and in the same order as `friends`, so their old name is there if they've since left. */
export function companions(e: Entry, nameOf: (id: string) => string | undefined): Companion[] {
  const friends = e.friends ?? [], seen = new Set<string>();
  return [...friends.map((id, i) => ({ key: id, name: nameOf(id) ?? e.people?.[i] ?? 'A friend' })), ...(e.people ?? []).slice(friends.length).map((name) => ({ key: `name:${name.trim().toLowerCase()}`, name }))]
    .filter((c) => !seen.has(c.key) && seen.add(c.key));
}
/** Everyone in the journal, most often first. */
export function everyone(list: Outing[], nameOf: (id: string) => string | undefined): (Companion & { n: number })[] {
  const all = new Map<string, Companion & { n: number }>();
  for (const x of list) for (const c of new Map(x.entries.flatMap((e) => companions(e, nameOf)).map((c) => [c.key, c])).values()) { const had = all.get(c.key); all.set(c.key, { ...c, name: had?.name ?? c.name, n: (had?.n ?? 0) + 1 }); }
  return [...all.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
export type Filter = { category?: Category | null; person?: string | null };
/** Anything whose place isn't known is left out: there'd be nothing to show or open. */
export const narrow = (list: Outing[], place: (id: string) => Place | undefined, f: Filter = {}) => list.filter((x) => {
  const p = place(x.placeId);
  return !!p && (!f.category || rankedAs(p) === f.category) && (!f.person || x.entries.some((e) => companions(e, () => undefined).some((c) => c.key === f.person)));
});
/** The categories in a timeline, in the app's usual order. */
export const kindsIn = (list: Outing[], place: (id: string) => Place | undefined): Category[] => { const has = new Set(list.flatMap((x) => { const p = place(x.placeId); return p ? [rankedAs(p)] : []; })); return CATEGORIES.filter((c) => has.has(c)); };

export type Year = { year: number; visits: number; newPlaces: number; cities: number; most?: { placeId: string; n: number } };
/** This year so far. "New" needs a first date that falls in the year. "Most visited" needs a place they went back to. */
export function yearSoFar(list: Outing[], cityOf: (placeId: string) => string, now = Date.now()): Year {
  const year = new Date(now).getFullYear(), first = new Map<string, number>(), n = new Map<string, number>();
  for (const x of list) if (x.at !== null) first.set(x.placeId, Math.min(first.get(x.placeId) ?? Infinity, x.at));
  const mine = list.filter((x) => x.at !== null && new Date(x.at).getFullYear() === year);
  for (const x of mine) n.set(x.placeId, (n.get(x.placeId) ?? 0) + 1);
  // The list is newest first, so of two places tied for most, the one visited last comes out on top.
  const [top] = [...n].sort((a, b) => b[1] - a[1]);
  return { year, visits: mine.length, newPlaces: [...n.keys()].filter((id) => new Date(first.get(id)!).getFullYear() === year).length, cities: new Set([...n.keys()].map(cityOf)).size, ...(top && top[1] > 1 && { most: { placeId: top[0], n: top[1] } }) };
}
/** The same date in earlier years. February 29 comes round on the 28th when there isn't one. */
export function onThisDay(list: Outing[], now = Date.now()): { outing: Outing; years: number }[] {
  const d = new Date(now), today = dayOf(now).slice(5), leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1;
  return list.flatMap((x) => {
    if (x.at === null) return [];
    const years = d.getFullYear() - new Date(x.at).getFullYear(), day = dayOf(x.at).slice(5);
    return years > 0 && (day === today || (today === '02-28' && !leap && day === '02-29')) ? [{ outing: x, years }] : [];
  });
}

export const LIMITS = { note: 1000, tag: 40, tags: 8, name: 40, people: 12 };
type Words = { /** Finishes "What stood out?" */ hint: string; short: string };
const WORDS: Record<Category, Words> = {
  food: { hint: 'A dish, a table, the service', short: 'a dish' }, drinks: { hint: 'A drink, a song, the crowd', short: 'a drink' }, museums: { hint: 'An exhibit, a painting, a room', short: 'an exhibit' },
  landmarks: { hint: 'A view, a detail, a story', short: 'a view' }, parks: { hint: 'A view, a path, a good bench', short: 'a view' }, walks: { hint: 'A view, a stop, a stretch of the way', short: 'a view' },
  movies: { hint: 'The film, a scene, the seats', short: 'a scene' }, stage: { hint: 'A song, a scene, a performer', short: 'a song' }, shopping: { hint: 'A find, a shelf, someone helpful', short: 'a find' },
};
const BY_KIND: Record<string, Words> = {
  coffee: { hint: 'A drink, a pastry, a good seat', short: 'a drink' }, zoo: { hint: 'An animal, a talk, a feeding', short: 'an animal' }, aquarium: { hint: 'An animal, a tank, a feeding', short: 'an animal' },
  theater: { hint: 'A scene, a performer, the set', short: 'a scene' }, comedy: { hint: 'A joke, a performer, the crowd', short: 'a joke' }, stadium: { hint: 'A moment, a player, the crowd', short: 'a moment' }, 'amusement park': { hint: 'A ride, a snack, a view', short: 'a ride' },
  books: { hint: 'A book, a shelf, a recommendation', short: 'a book' }, records: { hint: 'A record, a crate, a recommendation', short: 'a record' },
};
/** What tends to stand out at this kind of place. */
export const standouts = (p: Pick<Place, 'category' | 'kind'>): Words => BY_KIND[p.kind] ?? WORDS[p.category];

const tidyList = (list: string[] | undefined, most: number, long: number) => { const seen = new Set<string>(); return (list ?? []).map((x) => x.replace(/\s+/g, ' ').trim().slice(0, long).trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, most); };
/** Adds one short tag or name, unless it's empty, already there or there's no room. */
export const addTo = (list: string[], text: string, most: number, long: number) => tidyList([...list, ...text.split(',')], most, long);
/** Ready to save: trimmed, within limits, nothing empty, never in the future. */
export function tidyEntry(e: Entry, now = Date.now()): Entry {
  const note = e.note?.trim().slice(0, LIMITS.note), best = tidyList(e.best, LIMITS.tags, LIMITS.tag), photos = [...new Set(e.photos)].slice(0, 6);
  const friends = (e.friends ?? []).slice(0, LIMITS.people), named = (e.people ?? []).slice(0, friends.length), typed = tidyList(e.people?.slice(friends.length), LIMITS.people - friends.length, LIMITS.name);
  const people = [...friends.map((_, i) => named[i] || 'A friend'), ...typed];
  return { id: e.id, placeId: e.placeId, at: Math.min(e.at, now), ...(note && { note }), ...(best.length && { best }), ...(people.length && { people }), ...(friends.length && { friends }), ...(e.again !== undefined && { again: e.again }), ...(photos.length && { photos }), ...(e.shared && { shared: true }) };
}
/** Nothing on it but a date. */
export const isBare = (e: Entry) => !e.note && !e.best?.length && !e.people?.length && !e.photos?.length && e.again === undefined;
