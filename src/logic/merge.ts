import { BUCKETS, bucketOf, remove, type Ranking } from './ranking';
import type { Data } from '@/store';
import type { Collection } from '@/types';

/** The part of the saved data that belongs to an account. The rest is about this device or the sample friends. */
export type Synced = Pick<Data, 'name' | 'homeHood' | 'favorites' | 'least' | 'swipes' | 'overrides' | 'checkins' | 'wants' | 'ranking' | 'tips' | 'privacy' | 'trips' | 'when' | 'visits' | 'duels' | 'overrideAt' | 'journal' | 'lists' | 'challenges' | 'activity' | 'bio' | 'photo' | 'ring' | 'banner' | 'mostFriends'>;
/** Everything else in the saved data, on purpose. Type-checking fails here if a new field is in neither list, so nothing goes unsaved by accident. */
type OnDevice = 'onboarded' | 'friends' | 'incoming' | 'outgoing' | 'blocked' | 'reported' | 'trust' | 'view' | 'flown' | 'sound' | 'sample' | 'followers' | 'hold' | 'draft' /* not saved until they say so */ | 'account';
const everyFieldIsSorted: Exclude<keyof Data, keyof Synced | OnDevice> extends never ? true : false = true;
void everyFieldIsSorted;
export const pick = (d: Synced): Synced => ({ name: d.name, homeHood: d.homeHood, favorites: d.favorites, least: d.least, swipes: d.swipes, overrides: d.overrides, checkins: d.checkins, wants: d.wants, ranking: d.ranking, tips: d.tips, privacy: d.privacy, trips: d.trips, when: d.when, visits: d.visits, duels: d.duels, overrideAt: d.overrideAt, journal: d.journal, lists: d.lists, challenges: d.challenges, activity: d.activity, bio: d.bio, photo: d.photo, ring: d.ring, banner: d.banner, mostFriends: d.mostFriends });

/** Equal in meaning: key order doesn't matter, and a missing value equals an undefined one. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}
const sorted = (d: Synced) => ({ ...pick(d), checkins: [...d.checkins].sort() });
export const sameData = (a: Synced, b: Synced) => same(sorted(a), sorted(b));

const value = <T>(base: T, mine: T, theirs: T) => (same(mine, base) ? theirs : mine);
function list(base: string[], mine: string[], theirs: string[]) {
  const gone = base.filter((x) => !mine.includes(x));
  return [...new Set([...theirs.filter((x) => !gone.includes(x)), ...mine.filter((x) => !base.includes(x))])];
}
/** Newest first, so this device's additions go on top. */
const wanted = (base: string[], mine: string[], theirs: string[]) => [...new Set([...mine.filter((x) => !base.includes(x)), ...theirs.filter((x) => mine.includes(x) || !base.includes(x))])];
function record<T>(base: Record<string, T>, mine: Record<string, T>, theirs: Record<string, T>): Record<string, T> {
  const keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])];
  return Object.fromEntries(keys.map((k) => [k, value(base[k], mine[k], theirs[k])]).filter(([, v]) => v !== undefined));
}
/** Keeps this device's order, then fits in what the other device added, moved or removed. */
function piles(base: Ranking, mine: Ranking, theirs: Ranking): Ranking {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  let out = mine;
  for (const id of BUCKETS.flatMap((b) => [...base[b.id], ...theirs[b.id]])) {
    const to = bucketOf(theirs, id);
    if (to === bucketOf(base, id) || bucketOf(mine, id) !== bucketOf(base, id)) continue;
    out = remove(out, id);
    if (to) { const pile = [...out[to]]; pile.splice(theirs[to].indexOf(id), 0, id); out = { ...out, [to]: pile }; }
  }
  return out;
}
/** History only grows, so both sides' entries are kept. The later date wins where there's one per place. */
const latest = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, Math.max(a[k] ?? 0, b[k] ?? 0)]));
const everyVisit = (a: Synced['visits'], b: Synced['visits']) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, [...new Set([...(a[k] ?? []), ...(b[k] ?? [])])].sort((x, y) => x - y)]));
const everyAnswer = (a: Synced['duels'], b: Synced['duels']) => [...new Map([...a, ...b].map((x) => [`${x.at}|${x.win}|${x.lose}`, x])).values()].sort((x, y) => x.at - y.at || (x.win < y.win ? -1 : 1));
const keyed = <T extends { id: string }>(t: T[]): Record<string, T> => Object.fromEntries(t.map((x) => [x.id, x]));
/** Both devices changed the same list: a place or line added or taken off on either stays that way. This device's order and words win. */
function bothLists(base: Collection, mine: Collection, theirs: Collection): Collection {
  const had = new Set(base.placeIds), here = new Set(mine.placeIds), there = new Set(theirs.placeIds);
  const placeIds = same(mine.placeIds, base.placeIds) ? theirs.placeIds : [...mine.placeIds.filter((x) => there.has(x) || !had.has(x)), ...theirs.placeIds.filter((x) => !had.has(x) && !here.has(x))].slice(0, 200);
  const notes = Object.fromEntries(Object.entries(record(base.notes, mine.notes, theirs.notes)).filter(([id]) => placeIds.includes(id)));
  return { ...mine, title: value(base.title, mine.title, theirs.title), note: value(base.note, mine.note, theirs.note), ranked: value(base.ranked, mine.ranked, theirs.ranked), placeIds, notes };
}
function mergeLists(base: Collection[], mine: Collection[], theirs: Collection[]): Collection[] {
  const b = keyed(base), m = keyed(mine), t = keyed(theirs);
  return Object.values(record(b, m, t)).map((l) => (b[l.id] && m[l.id] && t[l.id] ? bothLists(b[l.id], m[l.id], t[l.id]) : l));
}
/** `base` is what both sides last agreed on. Changes from either side survive; if both changed the same thing, this device wins. */
export function merge(base: Synced, mine: Synced, theirs: Synced): Synced {
  const checkins = list(base.checkins, mine.checkins, theirs.checkins), /** Taken back on either device, so its visits mustn't come back from the other. */ undone = new Set(base.checkins.filter((id) => !checkins.includes(id))), overrides = record(base.overrides as Record<string, number>, mine.overrides as Record<string, number>, theirs.overrides as Record<string, number>);
  return {
    name: value(base.name, mine.name, theirs.name), homeHood: value(base.homeHood, mine.homeHood, theirs.homeHood), privacy: value(base.privacy, mine.privacy, theirs.privacy),
    favorites: value(base.favorites, mine.favorites, theirs.favorites), least: value(base.least, mine.least, theirs.least),
    swipes: record(base.swipes, mine.swipes, theirs.swipes), overrides, tips: record(base.tips, mine.tips, theirs.tips),
    checkins, wants: wanted(base.wants, mine.wants, theirs.wants).filter((x) => !checkins.includes(x)), ranking: piles(base.ranking, mine.ranking, theirs.ranking),
    journal: record(base.journal, mine.journal, theirs.journal), lists: mergeLists(base.lists, mine.lists, theirs.lists), challenges: record(base.challenges, mine.challenges, theirs.challenges), activity: value(base.activity, mine.activity, theirs.activity),
    bio: value(base.bio, mine.bio, theirs.bio), photo: value(base.photo, mine.photo, theirs.photo), ring: value(base.ring, mine.ring, theirs.ring), banner: value(base.banner, mine.banner, theirs.banner), mostFriends: Math.max(mine.mostFriends, theirs.mostFriends),
    trips: Object.values(record(keyed(base.trips), keyed(mine.trips), keyed(theirs.trips))),
    when: latest(mine.when, theirs.when), visits: Object.fromEntries(Object.entries(everyVisit(mine.visits, theirs.visits)).filter(([id]) => !undone.has(id))), duels: everyAnswer(mine.duels, theirs.duels).filter((x) => !undone.has(x.win) && !undone.has(x.lose)),
    overrideAt: Object.fromEntries(Object.entries(latest(mine.overrideAt as Record<string, number>, theirs.overrideAt as Record<string, number>)).filter(([c]) => c in overrides)),
  };
}
/** First sign-in on a device that was already in use: the account's profile wins, and places and plans from both are kept. */
export const firstBase = (blank: Synced, mine: Synced, theirs: Synced): Synced =>
  ({ ...blank, bio: theirs.bio && mine.bio, photo: theirs.photo && mine.photo, ring: theirs.ring && mine.ring, banner: theirs.banner && mine.banner, /* what the account doesn't have yet comes along */ name: mine.name, homeHood: mine.homeHood, privacy: mine.privacy, favorites: mine.favorites, least: mine.least, overrides: mine.overrides, trips: mine.trips.filter((t) => theirs.trips.some((x) => x.id === t.id)) });
