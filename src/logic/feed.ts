import { sampleBeen, sampleWants } from '@/data/people';
import { hash01 } from '@/data/hash';
import type { Entry, Place, User } from '@/types';

/** A visit a friend wrote up and chose to share. */
export type SharedEntry = { id: string; note?: string; best?: string[]; again?: true; photos?: string[]; /** Your own, and nobody else sees it. */ private?: true };
/** Everything one friend did at one place on one day. The day has no time, on purpose. */
export type FeedItem = {
  userId: string; placeId: string; /** "2026-12-30" */ day: string;
  visit?: 'first' | 'again'; score?: number; tip?: string; /** Wants to go. */ saved?: true; entries?: SharedEntry[];
};
export const FILTERS = [{ id: 'all', title: 'Everything' }, { id: 'visits', title: 'Visits' }, { id: 'saved', title: 'Saved' }, { id: 'recommended', title: 'Recommended' }] as const;
export type Filter = (typeof FILTERS)[number]['id'];
/** How far back the feed goes. The database keeps to the same number. */
export const FEED_DAYS = 60;

export const keyOf = (i: FeedItem) => `${i.userId}|${i.placeId}`;
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const count = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
const back = (day: string, n: number) => new Date((count(day) - n) * 864e5).toISOString().slice(0, 10);

/** Same as friend_feed in 0010_feed.sql: a top pile score, a tip, or a visit they'd repeat. */
export const recommends = (i: FeedItem) => (i.score ?? 0) >= 7 || !!i.tip || !!i.entries?.some((e) => e.again);
export const fits = (i: FeedItem, f: Filter) => (f === 'all' ? true : f === 'visits' ? !!i.visit || !!i.entries?.length : f === 'saved' ? !!i.saved : recommends(i));

/** One item for each friend, place and day, newest day first. Within a day the order says nothing about the time. */
export function mergeItems(items: FeedItem[]): FeedItem[] {
  const out = new Map<string, FeedItem>();
  for (const i of items) {
    const k = `${i.day}|${keyOf(i)}`, had = out.get(k);
    if (!had) { out.set(k, i); continue; }
    const entries = [...new Map([...(had.entries ?? []), ...(i.entries ?? [])].map((e) => [e.id, e])).values()];
    const visit = had.visit === 'first' || i.visit === 'first' ? 'first' : had.visit ?? i.visit, all: FeedItem = { ...had, ...i };
    delete all.saved; delete all.visit; delete all.entries;
    out.set(k, { ...all, ...(visit && { visit }), ...(entries.length && { entries }), ...(!visit && !entries.length && (had.saved || i.saved) && { saved: true as const }) });
  }
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...out.values()].sort((a, b) => order(b.day, a.day) || order(keyOf(a), keyOf(b)));
}
/** The first `n` that fit, and whether there are more. Never endless: it stops at FEED_DAYS. */
export function firstOf(items: FeedItem[], f: Filter, n: number) {
  const all = items.filter((i) => fits(i, f));
  return { items: all.slice(0, n), more: all.length > n };
}

/** When, for beside a name: "Today", "Monday" or "Dec 3". Someone further east can be a day ahead, and that still reads as today. */
export function dayLine(day: string, today: string) {
  const ago = count(today) - count(day);
  if (ago < 2) return ago <= 0 ? 'Today' : 'Yesterday';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...(ago < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric', ...(ago > 300 && { year: 'numeric' }) }) });
}
/** The only things worth a word on a card. An ordinary visit needs none, and a score speaks for itself. */
export const markerOf = (i: FeedItem): 'Wants to go' | 'Went back' | null => (i.visit === 'again' ? 'Went back' : i.saved && !i.visit ? 'Wants to go' : null);
/** What they did in words, for a screen reader: "went here, ranked it and left a tip". */
export function says(i: FeedItem, mine = false) {
  const did = [i.visit === 'again' ? 'went back here' : i.visit ? 'went here' : '', i.score !== undefined ? 'ranked' : '', i.tip ? 'left a tip' : '', i.entries?.length ? (i.visit ? 'shared the visit' : 'shared a visit') : '', i.saved ? (mine ? 'saved this for later' : 'wants to go here') : ''].filter(Boolean)
    .map((x, n) => (x === 'ranked' ? (n ? 'ranked it' : 'ranked this') : x));
  return did.length < 2 ? did.join('') : `${did.slice(0, -1).join(', ')} and ${did[did.length - 1]}`;
}

/** Each place comes round once in this many days, so about half of a sample friend's places are recent. */
const ROUND = 110;
/**
 * A sample friend's made-up activity, from the same places as their map and list. Items age by a day each day, like real ones.
 * Only visits, scores and saves: sample people never write anything about a real place.
 */
export function sampleActivity(u: User, cities: Place[][], mine: string[], today: string): FeedItem[] {
  const ago = (id: string) => (count(today) + Math.floor(hash01(`${u.id}${id}day`) * ROUND)) % ROUND;
  const been = cities.flatMap((ps) => sampleBeen(u, ps, mine)).map((r): FeedItem => {
    const x = hash01(`${u.id}${r.placeId}did`);
    return { userId: u.id, placeId: r.placeId, day: back(today, ago(r.placeId)), visit: x < 0.25 ? 'again' : 'first', ...(x > 0.12 && x < 0.75 && { score: r.score }) };
  });
  const wants = cities.flatMap((ps) => sampleWants(u, ps)).map((placeId): FeedItem => ({ userId: u.id, placeId, day: back(today, ago(placeId)), saved: true }));
  return mergeItems([...been, ...wants].filter((i) => ago(i.placeId) < FEED_DAYS));
}

type Mine = { checkins: string[]; visits: Record<string, number[]>; when: Record<string, number>; wants: string[]; tips: Record<string, string>; journal: Record<string, Entry> };
/** Everything you've done, for your own profile. Goes back as far as there are dates, and includes what only you can see. */
export function myActivity(d: Mine, scoreOf: (id: string) => number | null): FeedItem[] {
  const out: FeedItem[] = [], day = (ms: number) => dayOf(new Date(ms)), add = (placeId: string, ms: number, x: Partial<FeedItem>) => out.push({ userId: 'me', placeId, day: day(ms), ...x });
  for (const id of d.checkins) {
    const went = [...(d.visits[id] ?? [])].sort((a, b) => a - b), ranked = d.when[id], score = scoreOf(id);
    if (!went.length && ranked !== undefined) went.push(ranked);
    went.forEach((ms, i) => add(id, ms, { visit: i ? 'again' : 'first' }));
    if (score !== null && ranked !== undefined) add(id, ranked, { score, ...(d.tips[id] && { tip: d.tips[id] }) });
  }
  for (const id of d.wants) if (d.when[id] !== undefined && !d.checkins.includes(id)) add(id, d.when[id], { saved: true });
  for (const e of Object.values(d.journal)) add(e.placeId, e.at, { entries: [{ id: e.id, ...(e.note && { note: e.note }), ...(e.best && { best: e.best }), ...(e.again && { again: true as const }), ...(e.photos && { photos: e.photos }), ...(!e.shared && { private: true as const }) }] });
  return mergeItems(out);
}
