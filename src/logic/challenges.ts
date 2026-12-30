import { BEST_OF, CHALLENGES, FRIEND_LOVED, MOST_ACTIVE, type Def } from '@/config/challenges';
import { tagOf } from '@/config/tags';
import { slug } from '@/data/hash';
import type { Data } from '@/store';
import { CATEGORY_LABEL, type Category, type Hood, type Place, type Taste, type User } from '@/types';
import { km } from './geo';
import { ordered } from './ranking';
import { canSee, type World } from './ratings';

/**
 * Challenges, worked out from visits. Only when each was taken on is saved, under its id.
 *
 * How far someone got is kept beside it as "museums#2": the date of their second. Visits stay the source, but this means
 * a place leaving the map or a friend going private can't take away what they've done, and finishing is noticed only once.
 */
type Saved = Record<string, number>;
export type Challenge = { id: string; def: Def; key: string; start: number; mark: { n: number; at: number } };
const isDate = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Null for anything we don't recognize: saved data can come from an older or newer version. */
export function parse(id: string, knownCity: (id: string) => boolean): { def: Def; key: string } | null {
  const cut = id.indexOf(':'), name = cut < 0 ? id : id.slice(0, cut), key = cut < 0 ? '' : id.slice(cut + 1), def = CHALLENGES.find((d) => d.id === name);
  if (!def || !def.choice !== cut < 0) return null;
  if (def.choice === 'best' && !BEST_OF.some((b) => b.key === key)) return null;
  if ((def.choice === 'area' || def.choice === 'borough') && !(/^[a-z0-9-]+:[a-z0-9-]+$/.test(key) && knownCity(key.split(':')[0]))) return null;
  return { def, key };
}
/** Newest first. */
export function readChallenges(saved: Saved, knownCity: (id: string) => boolean): Challenge[] {
  return Object.entries(saved ?? {}).flatMap(([id, start]) => {
    const x = parse(id, knownCity);
    if (!x || !isDate(start)) return [];
    let mark = { n: 0, at: 0 };
    // One from before the start is left over from an earlier try.
    for (let n = 1; n <= x.def.goal; n++) { const at = saved[`${id}#${n}`]; if (isDate(at) && at >= start) mark = { n, at }; }
    return [{ id, ...x, start, mark }];
  }).sort((a, b) => b.start - a.start || a.id.localeCompare(b.id));
}
const own = (id: string) => (k: string) => k === id || k.startsWith(`${id}#`);
export const dropped = (saved: Saved, id: string): Saved => Object.fromEntries(Object.entries(saved).filter(([k]) => !own(id)(k)));
export const started = (saved: Saved, id: string, now: number): Saved => ({ ...dropped(saved, id), [id]: now });
/** Unchanged if it's been stopped or restarted since, or they're already this far. */
export const marked = (saved: Saved, c: Pick<Challenge, 'id' | 'start' | 'def'>, n: number, at: number): Saved =>
  (saved[c.id] !== c.start || Array.from({ length: c.def.goal - n + 1 }, (_, i) => saved[`${c.id}#${n + i}`]).some((x) => x >= c.start) ? saved : { ...started(saved, c.id, c.start), [`${c.id}#${n}`]: at });

/** Everything about someone that decides what counts. `at` is 0 for a visit from before dates were kept. */
export type Facts = {
  visits: { p: Place; at: number; /** They'd been on an earlier day. */ back: boolean }[];
  been: Set<string>; ranked: Set<string>; loved: Set<string>; picks: Set<string>; boroughOf: (hoodId: string) => string | undefined;
  /** Where they live, which is never new to them. */ home: string;
};
const day = (n: number) => new Date(n).toDateString();
export function factsFrom(d: Pick<Data, 'visits' | 'checkins' | 'ranking' | 'favorites'>, picks: Set<string>, place: (id: string) => Place | undefined, boroughOf: Facts['boroughOf'], home: string): Facts {
  // A favorite picked while setting up is somewhere they already knew.
  const been = new Set([...d.checkins, ...Object.keys(d.visits), ...d.favorites]), known = new Set(d.favorites);
  const visits = [...been].flatMap((id) => {
    const p = place(id), dates = (d.visits[id] ?? []).filter(isDate).sort((a, b) => a - b), old = known.has(id) || !dates.length;
    return p ? [...(old ? [{ p, at: 0, back: false }] : []), ...dates.map((at) => ({ p, at, back: old || day(at) !== day(dates[0]) }))] : [];
  }).sort((a, b) => a.at - b.at);
  return { visits, been, ranked: new Set(ordered(d.ranking)), loved: new Set([...d.ranking.great, ...d.favorites]), picks, boroughOf, home };
}

const keysOf = (def: Def, p: Place) => def.each?.(p) ?? [p.id];
/** The right sort of place, whether or not they've been or ranked it. */
function suitable({ def, key }: Pick<Challenge, 'def' | 'key'>, p: Place, f: Facts) {
  if (def.choice === 'best' && !BEST_OF.find((b) => b.key === key)?.kinds.includes(p.kind)) return false;
  if (def.choice === 'area' && p.hoodId !== key) return false;
  if (def.choice === 'borough' && (p.cityId !== key.split(':')[0] || slug(f.boroughOf(p.hoodId) ?? '') !== key.split(':')[1])) return false;
  return (!def.fits || def.fits(p)) && (!def.picks || f.picks.has(p.id)) && (!def.back || f.loved.has(p.id));
}
export type Progress = {
  n: number; done: boolean; /** When the last one needed was visited. */ finished: number | null; /** The date of the latest that counted. */ at: number;
  /** What counted, in order. Can be shorter than `n` if a place has left the map. */ places: Place[];
  /** Been since the start, but not ranked yet. */ unranked: Place[];
  /** Answers that can't count again. */ used: Set<string>; /** The neighborhood they're furthest in, where one matters. */ spot?: string;
};
/** The journal keeps a day written up later as noon exactly. On the day a challenge began, that says nothing about before or after, so it counts. */
const loggedLater = (at: number, start: number) => { const d = new Date(at); return at < start && day(at) === day(start) && d.getHours() === 12 && !d.getMinutes() && !d.getSeconds() && !d.getMilliseconds(); };
/** Goes by the date of each visit, not when it was written down, so logging an old visit late doesn't count. */
export function progressOf(c: Pick<Challenge, 'def' | 'key' | 'start'> & Partial<Pick<Challenge, 'mark'>>, f: Facts): Progress {
  const { def } = c, had = new Set<string>([f.home]), unranked = new Map<string, Place>(), groups = new Map<string, { places: Place[]; dates: number[]; used: Set<string>; at: number }>();
  for (const { p, at: went, back } of f.visits) {
    const at = loggedLater(went, c.start) ? c.start : went;
    if (at < c.start) { if (def.fresh) keysOf(def, p).forEach((k) => had.add(k)); continue; }
    if (!suitable(c, p, f) || (def.back && !back)) continue;
    if (def.ranked && !f.ranked.has(p.id)) { unranked.set(p.id, p); continue; }
    const at0 = def.together?.(p) ?? '', g = groups.get(at0) ?? { places: [], dates: [], used: new Set<string>(), at: 0 }, k = keysOf(def, p).find((x) => !had.has(x) && !g.used.has(x));
    if (!k || g.places.length >= def.goal) continue;
    g.places.push(p); g.dates.push(at); g.used.add(k); g.at = at; groups.set(at0, g);
  }
  const [best] = [...groups].sort(([, a], [, b]) => b.places.length - a.places.length || a.at - b.at), g = best?.[1], mark = c.mark ?? { n: 0, at: 0 };
  // If something that counted is gone since, carry on from the mark. In a neighborhood crawl the later ones may be from somewhere else, so there it can't be told.
  const since = def.together ? 0 : (g?.dates ?? []).filter((x) => x > mark.at).length, n = Math.min(def.goal, Math.max(g?.places.length ?? 0, mark.n + (mark.n ? since : 0))), at = mark.n >= n ? mark.at : g!.at, done = n >= def.goal;
  return { n, done, finished: done ? at : null, at, places: g?.places ?? [], unranked: [...unranked.values()], used: new Set([...had, ...(g?.used ?? [])]), spot: best?.[0] || undefined };
}
/** Whether going here next would move it along: the answer it would add, or null. */
export function wouldCount(c: Pick<Challenge, 'def' | 'key'>, pr: Progress, f: Facts, spot = pr.spot) {
  return (p: Place): string | null => {
    if (f.been.has(p.id) !== !!c.def.back || !suitable(c, p, f) || (c.def.together && spot && c.def.together(p) !== spot)) return null;
    return keysOf(c.def, p).find((k) => !pr.used.has(k)) ?? null;
  };
}

/** The places around someone, a neighborhood at a time and closest first, so a big city is only read as far as it has to be. */
export type Around = { home: Hood; hoods: Hood[]; placesIn: (hoodId: string) => Place[]; place: (id: string) => Place | undefined };
const REACH = 60 /* km */, POOL = 24;
export const nearestFirst = (home: Hood, hoods: Hood[]) => hoods.map((h) => ({ h, d: h.id === home.id ? -1 : km(home, h) })).sort((a, b) => a.d - b.d).map((x) => x.h);
function* candidates(c: Pick<Challenge, 'def' | 'key'>, f: Facts, a: Around): Generator<Place> {
  const few = c.def.picks ? f.picks : c.def.back ? f.loved : null;
  if (few) yield* [...few].flatMap((id) => { const p = a.place(id), d = p ? km(a.home, p) : 0; return p && d <= REACH ? [{ p, d }] : []; }).sort((x, y) => x.d - y.d).map((x) => x.p);
  else for (const h of c.def.choice === 'area' ? a.hoods.filter((x) => x.id === c.key) : a.hoods) yield* a.placesIn(h.id);
}
/** Where a one-neighborhood challenge could be done: the one they've begun in, or the closest with enough variety. */
export function spotFor(c: Pick<Challenge, 'def' | 'key'>, pr: Progress, f: Facts, a: Around): string | undefined {
  if (!c.def.together || pr.spot) return pr.spot;
  return a.hoods.find((h) => { const count = wouldCount(c, pr, f, h.id), keys = new Set(a.placesIn(h.id).map(count)); keys.delete(null); return keys.size >= c.def.goal; })?.id;
}
/** Real places close to home that would count, best first and no two for the same answer. */
export function suggest(c: Pick<Challenge, 'def' | 'key'>, pr: Progress, f: Facts, a: Around, score: (p: Place) => number, most = 3): Place[] {
  const spot = spotFor(c, pr, f, a), count = wouldCount(c, pr, f, spot), pool: { p: Place; k: string; v: number }[] = [], out: Place[] = [], seen = new Set<string>();
  if (c.def.together && !spot) return [];
  let hood = '';
  for (const p of candidates(c, f, a)) {
    // Finish each neighborhood before stopping: its places come sorted by kind, so half of one is all alike.
    if (p.hoodId !== hood && pool.length >= POOL && new Set(pool.map((x) => x.k)).size >= most) break;
    hood = p.hoodId;
    const k = count(p); if (k) pool.push({ p, k, v: score(p) - km(a.home, p) * 4 });
  }
  pool.sort((x, y) => y.v - x.v);
  // A mix of outings first, then whatever's best.
  const tags = new Set<string>();
  for (const mixed of [true, false]) for (const { p, k } of pool) if (out.length < most && !seen.has(k) && !(mixed && tags.has(tagOf(p)))) { seen.add(k); tags.add(tagOf(p)); out.push(p); }
  return out;
}
/** Of the ones going, the closest to done. */
export const closest = <T extends { c: Challenge; pr: Progress }>(rows: T[]): T | undefined => rows.filter((r) => !r.pr.done).sort((a, b) => b.pr.n / b.c.def.goal - a.pr.n / a.c.def.goal || a.c.def.goal - b.c.def.goal || b.c.start - a.c.start)[0];

export type Friend = { id: string; name: string; been: { id: string; score: number }[]; wants: string[] };
/** Friends whose map and lists the viewer can see. Private and blocked ones are never even counted. */
export const visibleFriends = (w: World, listOf: (u: User) => Pick<Friend, 'been' | 'wants'>): Friend[] =>
  [...w.friendIds].flatMap((id) => { const u = w.user(id); return u && canSee(w, id) ? [{ id, name: u.name, ...listOf(u) }] : []; });
export const picksOf = (friends: Friend[]) => new Set(friends.flatMap((x) => [...x.been.filter((r) => r.score >= FRIEND_LOVED).map((r) => r.id), ...x.wants]));
/** How many places each friend has been to that would count. Only places that are loaded, and never when they went. */
export function friendsWith(friends: Friend[], count: (p: Place) => string | null, place: Around['place']) {
  return friends.map(({ id, name, been }) => ({ id, name, n: new Set(been.flatMap((r) => { const p = place(r.id); return p && count(p) !== null ? [r.id] : []; })).size })).filter((x) => x.n).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
/** "Bob has been to 6 that would count and Mei to 2." */
export const friendsLine = (x: { name: string; n: number }[], where = '') => (x.length ? `${x[0].name} has been to ${x[0].n} that would count${where}${x.slice(1, 3).map((y, i, all) => `${i === all.length - 1 ? ' and' : ','} ${y.name} to ${y.n}`).join('')}.` : '');
/** "Bob gave it 8.9", or "On Mei’s list". */
export function pickedBy(friends: Friend[], id: string) {
  const [top] = friends.flatMap((x) => x.been.filter((r) => r.id === id && r.score >= FRIEND_LOVED).map((r) => ({ name: x.name, score: r.score }))).sort((a, b) => b.score - a.score), saved = friends.find((x) => x.wants.includes(id));
  return top ? `${top.name} gave it ${top.score.toFixed(1)}` : saved ? `On ${saved.name}’s list` : '';
}

const the = (n: string) => (/^((Upper|Lower) (East|West) Side|(East|West) Village|.+ District)$/.test(n) ? `the ${n}` : n.replace(/^The /, 'the '));
/** What the choice is called in a sentence. Works before its city has loaded. */
export function choiceName({ def, key }: Pick<Challenge, 'def' | 'key'>, hood: (id: string) => Hood, hoods: Hood[] = []): string {
  if (def.choice === 'best') return BEST_OF.find((b) => b.key === key)!.many;
  if (def.choice === 'borough') return the(hoods.find((h) => h.cityId === key.split(':')[0] && h.borough && slug(h.borough) === key.split(':')[1])?.borough ?? hood(key).name);
  return def.choice === 'area' ? the(hood(key).name) : '';
}

export type Suit = { taste: Taste; kinds?: Record<string, number>; friends: Friend[]; inHood: (id: string) => Hood };
export type Offer = { def: Def; /** Empty for a challenge without a choice. */ keys: string[]; /** Why it suits them, for each choice. */ why: (key: string) => string; v: number };
const names = (n: string[]) => (n.length < 3 ? n.join(' and ') : `${n.slice(0, 2).join(', ')} and ${n.length === 3 ? n[2] : 'others'}`);
const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
/** What they could take on around home, most fitting first. Leaves out anything there aren't enough places for. */
export function offers(mine: Challenge[], f: Facts, a: Around, s: Suit): Offer[] {
  const taken = new Set(mine.map((c) => c.id)), knew = f.visits.map((v) => v.p), beenTo = (ok: (p: Place) => boolean) => new Set(knew.filter(ok).map((p) => p.id)).size;
  const lean = (c: Category, otherwise: string) => (s.taste[c] >= 60 ? `You like ${CATEGORY_LABEL[c].toLowerCase()}.` : s.taste[c] <= 40 ? 'Not your usual pick, so it’s a change.' : otherwise);
  const possible = (def: Def, key = '') => {
    const c = { def, key }, pr = progressOf({ ...c, start: Infinity }, f);
    if (def.together) return !!spotFor(c, pr, f, a);
    const count = wouldCount(c, pr, f), keys = new Set<string>();
    for (const p of candidates(c, f, a)) { const k = count(p); if (k && keys.add(k).size >= def.goal) return true; }
    return false;
  };
  const free = (def: Def, keys: string[]) => keys.filter((k) => !taken.has(`${def.id}:${k}`) && possible(def, k));
  return CHALLENGES.flatMap((def): Offer[] => {
    if (def.choice === 'best') {
      const v = (key: string) => { const b = BEST_OF.find((x) => x.key === key)!; return s.taste[b.category] + Math.max(...b.kinds.map((k) => s.kinds?.[k] ?? 0)) * 16; };
      const keys = free(def, BEST_OF.map((b) => b.key)).sort((x, y) => v(y) - v(x));
      return keys.length ? [{ def, keys, v: v(keys[0]), why: (key) => { const b = BEST_OF.find((x) => x.key === key)!, n = beenTo((p) => b.kinds.includes(p.kind)); return n ? `You’ve been to ${n === 1 ? 'one' : n} already, so there’s something to compare with.` : lean(b.category, 'You haven’t been to one here yet.'); } }] : [];
    }
    if (def.choice) {
      const boroughs = [a.home.borough, ...a.hoods.map((h) => h.borough)].flatMap((b) => b ?? []), all = def.choice === 'area' ? a.hoods.slice(0, 12).map((h) => h.id) : [...new Set(boroughs)].map((b) => `${a.home.cityId}:${slug(b)}`);
      const keys = free(def, all).slice(0, 8), home = def.choice === 'area' ? a.home.id : `${a.home.cityId}:${slug(a.home.borough ?? '')}`;
      return keys.length ? [{ def, keys, v: def.choice === 'area' ? 58 : 56, why: (key) => { const n = beenTo((p) => suitable({ def, key }, p, f)); return key === home ? `You live there${n ? `, and you’ve been to ${places(n)} so far` : ', so it’s an easy one to start'}.` : n ? `You’ve been to ${places(n)} there so far.` : 'You haven’t been to anywhere there yet.'; } }] : [];
    }
    if (taken.has(def.id) || !possible(def)) return [];
    const one = (v: number, line: string): Offer[] => [{ def, keys: [], v, why: () => line }];
    switch (def.id) {
      case 'kinds': { const n = new Set(knew.map((p) => p.kind)).size; return one(60, n ? `You’ve been to ${n} ${n === 1 ? 'kind' : 'kinds'} of place so far. There are plenty left.` : 'A quick way to find out what you like.'); }
      case 'cuisines': return one(s.taste.food, s.taste.food >= 60 ? 'You already plan around food.' : 'You have to eat anyway.');
      case 'friends': { const has = s.friends.filter((x) => picksOf([x]).size), n = [...f.picks].filter((id) => !f.been.has(id) && a.place(id)).length; return one(66, `${names(has.map((x) => x.name))} ${has.length === 1 ? 'has' : 'have'} ${places(n)} for you to try.`); }
      case 'crawl': { const c = { def, key: '' }, spot = spotFor(c, progressOf({ ...c, start: Infinity }, f), f, a)!; return one(57, spot === a.home.id ? `You could do it all in ${the(a.home.name)}, close to home.` : `${s.inHood(spot).name} is close by and has enough to do it.`); }
      case 'museums': return one(s.taste.museums, lean('museums', 'An easy plan in any weather.'));
      case 'walks': return one(s.taste.walks, lean('walks', 'A good excuse to get outside.'));
      case 'show': return one(s.taste.stage, lean('stage', 'One night out is all it takes.'));
      case 'rain': return one(48, 'Good to have ready for the next wet day.');
      case 'free': return one(52, 'It costs nothing but the trip there.');
      case 'again': { const p = [...candidates({ def, key: '' }, f, a)].find((x) => f.been.has(x.id))!; return one(54, `You loved ${p.name}. It might be time for another visit.`); }
      case 'fresh': { const h = a.hoods.find((x) => x.id !== a.home.id && a.placesIn(x.id).length && !knew.some((p) => p.hoodId === x.id)); return one(55, h ? `${h.name} is close by and you haven’t been.` : 'There’s still a neighborhood you haven’t been to.'); }
      default: return one(50, 'A good reason to go out.');
    }
  }).sort((x, y) => y.v - x.v);
}
/** Whether there's room for another. Finished ones don't take up a place. */
export const hasRoom = (rows: { pr: Progress }[]) => rows.filter((r) => !r.pr.done).length < MOST_ACTIVE;
/** Celebrate what they just did. Something finished a while ago, or on another device, only gets its badge. */
export const isNews = (finished: number, seenGoing: boolean, now: number) => seenGoing || (finished <= now && now - finished < 864e5);
export const challengeText = (app: string, what: string) => `A challenge for you on ${app}: ${what}. I’m doing it too.`;
