import { sampleBeen, sampleWants } from '@/data/people';
import { hash01 } from '@/data/hash';
import type { Place, User } from '@/types';

/** A visit a friend wrote up and chose to share. */
export type SharedEntry = { id: string; note?: string; best?: string[]; again?: true; photos?: string[] };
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

export type DayGroup = { title: 'Today' | 'Yesterday' | 'This week' | 'Earlier'; items: FeedItem[] };
/** Someone further east can be a day ahead. That still reads as today. */
function titleFor(day: string, today: string): DayGroup['title'] {
  const ago = count(today) - count(day);
  return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago < 7 ? 'This week' : 'Earlier';
}
export function groupDays(items: FeedItem[], today: string): DayGroup[] {
  const out: DayGroup[] = [];
  for (const i of items) {
    const title = titleFor(i.day, today), last = out.find((g) => g.title === title);
    if (last) last.items.push(i); else out.push({ title, items: [i] });
  }
  return out;
}
/** "Today", "Monday" or "December 3". */
export function dayLine(day: string, today: string) {
  const t = titleFor(day, today);
  if (t === 'Today' || t === 'Yesterday') return t;
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...(t === 'This week' ? { weekday: 'long' } : { month: 'long', day: 'numeric' }) });
}
/** What they did, to follow their name: "went here, ranked it and left a tip". */
export function says(i: FeedItem) {
  const did = [i.visit === 'again' ? 'went back here' : i.visit ? 'went here' : '', i.score !== undefined ? 'ranked' : '', i.tip ? 'left a tip' : '', i.entries?.length ? (i.visit ? 'shared the visit' : 'shared a visit') : '', i.saved ? 'wants to go here' : ''].filter(Boolean)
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
