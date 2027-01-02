import { BUDGETS, ROUTE } from '@/config/rules';
import { hash01 } from '@/data/hash';
import type { Place, User } from '@/types';
import { layOut, type DayOptions, type Plan } from './itinerary';

/** A list several people build together. Inside a day, `items` is in the order the day goes. */
export type SharedNote = { id: string; by: string; text: string; at: number };
export type SharedItem = { placeId: string; /** Missing once they've left, or if you can't see them. */ by: string | null; day: number | null; added: number; votes: string[]; notes: SharedNote[] };
export type Person = { id: string; name: string };
export type SharedList = { id: string; title: string; cityId: string | null; /** YYYY-MM-DD */ starts: string | null; days: number; code?: string; owner: string | null; /** Longest-standing first. */ people: Person[]; items: SharedItem[] };
export type Summary = { id: string; title: string; cityId: string | null; people: Person[]; owner: boolean; places: string[]; /** The ones you added. */ mine: string[] };
/** The same caps as the database (0013_shared_lists.sql). */
export const LIMITS = { owned: 20, people: 20, places: 200, notes: 20, days: 14, title: 60, note: 280 };

/** One change by one person. Never a whole list, so two people's changes can't overwrite each other. */
export type Op =
  | { do: 'add'; place: string } | { do: 'remove'; place: string } | { do: 'restore'; item: SharedItem; before: string | null }
  | { do: 'vote'; place: string; yes: boolean } | { do: 'move'; place: string; day: number | null; /** The place it goes just ahead of, or last. */ before: string | null }
  | { do: 'note'; place: string; text: string; id: string } | { do: 'unnote'; place: string; id: string }
  | { do: 'rename'; title: string } | { do: 'dates'; starts: string | null; days: number } | { do: 'join'; who: Person } | { do: 'part'; who: string };

const put = (items: SharedItem[], it: SharedItem, before: string | null) => {
  const rest = items.filter((x) => x.placeId !== it.placeId), i = rest.findIndex((x) => x.placeId === before && x.day === it.day);
  return i < 0 ? [...rest, it] : [...rest.slice(0, i), it, ...rest.slice(i)];
};
/** What a list looks like after a change. The database does the same thing on its side; a change that no longer makes sense does nothing. */
export function apply(l: SharedList, op: Op, me: string, now = Date.now()): SharedList {
  const has = (id: string) => l.items.some((x) => x.placeId === id), edit = (id: string, f: (x: SharedItem) => SharedItem) => ({ ...l, items: l.items.map((x) => (x.placeId === id ? f(x) : x)) });
  switch (op.do) {
    case 'add': return has(op.place) || l.items.length >= LIMITS.places ? l : { ...l, items: [...l.items, { placeId: op.place, by: me, day: null, added: now, votes: [], notes: [] }] };
    case 'remove': return { ...l, items: l.items.filter((x) => x.placeId !== op.place) };
    case 'restore': return has(op.item.placeId) ? l : { ...l, items: put(l.items, { ...op.item, day: op.item.day && op.item.day <= l.days ? op.item.day : null }, op.before) };
    case 'vote': return edit(op.place, (x) => ({ ...x, votes: [...x.votes.filter((v) => v !== me), ...(op.yes ? [me] : [])] }));
    case 'move': { const it = l.items.find((x) => x.placeId === op.place); return !it || (op.day !== null && (op.day < 1 || op.day > l.days)) || op.before === op.place ? l : { ...l, items: put(l.items, { ...it, day: op.day }, op.day === null ? null : op.before) }; }
    case 'note': return edit(op.place, (x) => (x.notes.length >= LIMITS.notes || !op.text.trim() ? x : { ...x, notes: [...x.notes, { id: op.id, by: me, text: op.text.trim(), at: now }] }));
    case 'unnote': return edit(op.place, (x) => ({ ...x, notes: x.notes.filter((n) => n.id !== op.id || n.by !== me) }));
    case 'rename': return op.title.trim() ? { ...l, title: op.title.trim() } : l;
    case 'dates': return { ...l, starts: op.starts, days: op.days, items: l.items.map((x) => (x.day && x.day > op.days ? { ...x, day: null } : x)) };
    case 'join': return l.people.some((p) => p.id === op.who.id) || l.people.length >= LIMITS.people ? l : { ...l, people: [...l.people, op.who] };
    case 'part': { const people = l.people.filter((p) => p.id !== op.who); return { ...hide(l, new Set([op.who])), people, owner: l.owner === op.who ? people[0]?.id ?? null : l.owner }; }
  }
}
/** The list without some people: their names, votes and notes. Places they added stay. */
export function hide(l: SharedList, who: Set<string>, notes: (n: SharedNote) => boolean = () => true): SharedList {
  return { ...l, people: l.people.filter((p) => !who.has(p.id)), items: l.items.map((x) => ({ ...x, by: x.by && who.has(x.by) ? null : x.by, votes: x.votes.filter((v) => !who.has(v)), notes: x.notes.filter((n) => !who.has(n.by) && notes(n)) })) };
}
/** Most votes first, then whatever has been on the list longest. */
export const byVotes = (items: SharedItem[]) => [...items].sort((a, b) => b.votes.length - a.votes.length || a.added - b.added || a.placeId.localeCompare(b.placeId));
/** Not planned yet first, most wanted at the top, then each day in its own order. */
export const inDays = (l: Pick<SharedList, 'items' | 'days'>): { day: number | null; items: SharedItem[] }[] =>
  [{ day: null, items: byVotes(l.items.filter((x) => !x.day)) }, ...Array.from({ length: l.days }, (_, i) => ({ day: i + 1, items: l.items.filter((x) => x.day === i + 1) }))];
/** One place earlier or later among `shown`, which may leave some of the day out. Null at either end. */
export function step(shown: SharedItem[], place: string, by: -1 | 1): Op | null {
  const i = shown.findIndex((x) => x.placeId === place);
  if (i < 0 || !shown[i + by]) return null;
  return { do: 'move', place, day: shown[i].day, before: by < 0 ? shown[i - 1].placeId : shown[i + 2]?.placeId ?? null };
}
/** What undoing a removal needs to put things back as they were. */
export function undoOf(l: SharedList, place: string): Op | null {
  const item = l.items.find((x) => x.placeId === place);
  if (!item) return null;
  const day = l.items.filter((x) => x.day === item.day);
  return { do: 'restore', item, before: item.day ? day[day.indexOf(item) + 1]?.placeId ?? null : null };
}

// Dates are plain calendar days, worked out in UTC so no time zone can move them.
export const isDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const addDays = (s: string, n: number) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10);
export const weekdayOf = (s: string) => new Date(s).getUTCDay();
export const dateLine = (s: string) => new Date(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const dayName = (l: Pick<SharedList, 'starts'>, day: number | null) => (day === null ? 'Not planned yet' : `Day ${day}${l.starts ? `, ${dateLine(addDays(l.starts, day - 1))}` : ''}`);
/** "Fri, Jan 8 to Sun, Jan 10", or "3 days". */
export const whenLine = (l: Pick<SharedList, 'starts' | 'days'>) => (l.starts ? (l.days === 1 ? dateLine(l.starts) : `${dateLine(l.starts)} to ${dateLine(addDays(l.starts, l.days - 1))}`) : l.days > 1 ? `${l.days} days` : '');
/** The weeks of a month for a calendar, with gaps where other months would be. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1)), n = new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), start = first.toISOString().slice(0, 10);
  const cells = [...Array<null>(first.getUTCDay()).fill(null), ...Array.from({ length: n }, (_, i) => addDays(start, i))];
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => cells[w * 7 + d] ?? null));
}

/** Pins for the map, numbered in the order the days go. Looking at one day, its numbers start from 1. Places with no day come last and have no number. */
export function numbered(l: Pick<SharedList, 'items' | 'days'>, only?: number | null): { item: SharedItem; n: number | null }[] {
  let n = 0;
  const days = inDays(l), rows = [...days.slice(1), days[0]].filter((d) => only === undefined || d.day === only);
  return rows.flatMap((d) => d.items.map((item) => ({ item, n: d.day ? ++n : null })));
}

/** A day's places as a plan, in the order the group put them, or a plain reason why not. `start` from the usual options is kept unless an earlier one makes everything fit. */
export function dayToPlan(places: (Place | undefined)[], usual: DayOptions, cityName: (id: string) => string): { plan: Plan; options: DayOptions } | { problem: string } {
  const stops = places.filter((p): p is Place => !!p), lost = places.length - stops.length, cities = [...new Set(stops.map((p) => p.cityId))];
  if (!places.length) return { problem: 'Put a place on this day first.' };
  if (lost) return { problem: `${lost === 1 ? 'One place on this day isn’t' : `${lost} places on this day aren’t`} on our map any more. Take ${lost === 1 ? 'it' : 'them'} off first.` };
  if (cities.length > 1) return { problem: `This day has places in ${cities.map(cityName).join(' and ')}. A plan covers one city, so move some to another day.` };
  if (stops.length > ROUTE.maxStops) return { problem: `A plan holds up to ${ROUTE.maxStops} places and this day has ${stops.length}. Move ${stops.length - ROUTE.maxStops} to another day.` };
  const tries = [usual.start, 540, 480].filter((s) => s <= usual.start).map((start) => { const o = { ...usual, start }, plan = layOut(stops, o); return { o, plan, ends: plan.stops[plan.stops.length - 1].leave }; });
  const best = tries.find((x) => x.ends <= usual.end) ?? tries[tries.length - 1];
  if (best.ends > 1440) return { problem: `These places need about ${Math.round((best.ends - best.o.start) / 60)} hours with travel, which is too much for one day. Move something to another day.` };
  const areas = best.plan.areas.length, budget = (Object.keys(BUDGETS) as DayOptions['budget'][]).find((b) => BUDGETS[b] >= best.plan.spend) ?? 'high';
  return { plan: best.plan, options: { ...best.o, end: Math.max(usual.end, Math.ceil(best.ends / 30) * 30), budget, scope: areas === 1 ? 'one' : areas <= ROUTE.maxAreas ? 'near' : 'city' } };
}

// SAMPLE FRIENDS. What they'd add and vote for, from their made-up tastes. The same every time, and never a written word about a real place.
const LIKES = 60;
export const sampleVotes = (p: Place, friends: User[]) => friends.filter((u) => u.taste[p.category] >= LIKES && hash01(`${u.id}${p.id}vote`) < 0.7).map((u) => u.id);
export function samplePicks(friends: User[], places: Place[], each = 3, now = Date.now()): SharedItem[] {
  const out: SharedItem[] = [];
  for (const u of friends) {
    const best = places.filter((p) => u.taste[p.category] >= LIKES && !/[()]/.test(p.name)).map((p) => ({ p, s: u.taste[p.category] / 100 + p.fame + (p.hoursKnown && p.more?.web ? 1 : 0) + hash01(`${u.id}${p.id}list`) })).sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id));
    const got: Place[] = [];
    for (const { p } of best) {
      if (got.length === each) break;
      if (out.some((x) => x.placeId === p.id) || got.some((g) => g.category === p.category)) continue;
      got.push(p); out.push({ placeId: p.id, by: u.id, day: null, added: now + out.length, votes: [...new Set([u.id, ...sampleVotes(p, friends)])], notes: [] });
    }
  }
  return out;
}
