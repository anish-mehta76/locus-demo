import { RATINGS } from '@/config/rules';
import { CATEGORIES, type Category, type Place, type Taste, type User } from '@/types';
import { canSee, rowsFor, type World } from './ratings';

/** Where two people's tastes meet, worked out from their profiles rather than from places they've both rated. */
export type Overlap = { percent: number; both: Category[]; apart: { c: Category; mine: boolean }[] };
/** A category counts as loved from here up, and two people differ on it once they're this far apart. */
const LOVES = 62, APART = 32, NEUTRAL = 8;
/** Someone who has told us nothing sits at 50 on everything, which would "match" anybody. */
export const hasTaste = (t: Taste) => CATEGORIES.some((c) => Math.abs(t[c] - 50) > NEUTRAL);
/** Null until both people have opinions. What either feels strongly about counts for more than what neither minds. */
export function overlap(me: Taste, them: Taste): Overlap | null {
  if (!hasTaste(me) || !hasTaste(them)) return null;
  let sum = 0, weight = 0;
  for (const c of CATEGORIES) {
    const w = 0.4 + Math.max(Math.abs(me[c] - 50), Math.abs(them[c] - 50)) / 50;
    sum += Math.abs(me[c] - them[c]) * w; weight += w;
  }
  return {
    percent: Math.round(Math.max(0, 100 - (sum / weight) * 1.2)),
    both: CATEGORIES.filter((c) => me[c] >= LOVES && them[c] >= LOVES).sort((a, b) => me[b] + them[b] - me[a] - them[a]),
    apart: CATEGORIES.filter((c) => Math.abs(me[c] - them[c]) >= APART).sort((a, b) => Math.abs(me[b] - them[b]) - Math.abs(me[a] - them[a])).map((c) => ({ c, mine: me[c] > them[c] })),
  };
}
const THING: Record<Category, string> = { food: 'food', drinks: 'a good bar', museums: 'museums', landmarks: 'the big sights', parks: 'being outside', walks: 'long walks', movies: 'the movies', stage: 'live shows', shopping: 'the shops' };
const DO: Record<Category, string> = { food: 'Meet for a meal', drinks: 'Meet for a drink', museums: 'See a museum together', landmarks: 'Go see something famous', parks: 'Spend the afternoon in a park', walks: 'Take a long walk', movies: 'See a movie', stage: 'Get tickets to something', shopping: 'Go around the shops' };
const list = (c: Category[]) => c.slice(0, 2).map((x) => THING[x]).join(' and ');
export const bothLine = (o: Overlap) => (o.both.length ? `You both go for ${list(o.both)}.` : 'Nothing you both love yet.');
export function apartLine(o: Overlap, name: string) {
  const mine = o.apart.filter((x) => x.mine).map((x) => x.c), theirs = o.apart.filter((x) => !x.mine).map((x) => x.c);
  return [theirs.length && `${name} is keener on ${list(theirs)}`, mine.length && `${theirs.length ? 'you' : 'You'}’re keener on ${list(mine)}`].filter(Boolean).join(', ') + (o.apart.length ? '.' : '');
}
/** One thing to do about it. */
export function together(o: Overlap, name: string) {
  const [first] = o.both, mine = o.apart.find((x) => x.mine), theirs = o.apart.find((x) => !x.mine);
  if (first) return `${DO[first]}${theirs ? `, then let ${name} pick the next stop` : mine ? ', then pick the next stop yourself' : ''}.`;
  if (mine && theirs) return `Take turns: ${THING[theirs.c]} for ${name}, ${THING[mine.c]} for you.`;
  return 'Try somewhere new to you both.';
}
/** People you aren't friends with who let everyone see their taste, closest match first. `skip` holds anyone already asked. */
export function similarPeople(w: World, me: Taste, people: User[], skip: string[] = [], limit = 4) {
  return people.filter((u) => u.id !== w.viewerId && u.privacy === 'everyone' && !w.friendIds.has(u.id) && canSee(w, u.id) && !skip.includes(u.id))
    .flatMap((u) => { const o = overlap(me, u.taste); return o && o.percent >= 50 ? [{ u, o }] : []; })
    .sort((a, b) => b.o.percent - a.o.percent || a.u.name.localeCompare(b.u.name)).slice(0, limit);
}
/** Places on friends' lists: the ones most friends saved come first. Friends who keep their lists private are never counted. */
export function savedByFriends(w: World, listOf: (u: User) => string[], skip: string[] = [], limit = 6): { id: string; by: User[] }[] {
  const seen = new Map<string, { by: User[]; at: number }>(), no = new Set(skip);
  for (const f of w.friendIds) {
    const u = w.user(f);
    if (!u || !canSee(w, f)) continue;
    listOf(u).forEach((id, at) => { if (no.has(id)) return; const x = seen.get(id); if (x) { x.by.push(u); x.at = Math.min(x.at, at); } else seen.set(id, { by: [u], at }); });
  }
  return [...seen].map(([id, x]) => ({ id, ...x })).sort((a, b) => b.by.length - a.by.length || a.at - b.at || a.id.localeCompare(b.id)).slice(0, limit).map(({ id, by }) => ({ id, by }));
}

const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
/** How locals and visitors differ on one place. Null when either group is too small to average. */
function gapAt(w: World, p: Place) {
  if (w.crowd) {
    // Real averages come ready-made from the database, which leaves out anything that would give someone away.
    const c = w.crowd(p.id), away = c ? c.everyone.count - c.locals.count : 0;
    if (!c || c.locals.count < RATINGS.minCount.locals || away < RATINGS.minCount.everyone) return null;
    return { p, locals: c.locals.avg, visitors: (c.everyone.avg * c.everyone.count - c.locals.avg * c.locals.count) / away };
  }
  const local = (id: string) => { const u = w.user(id); return !!u && w.isLocal(u, p.hoodId); };
  const locals = rowsFor(w, p, { view: 'locals' }), away = w.ratings(p.id).filter((r) => !w.blockedIds.has(r.userId) && !local(r.userId));
  // Same rule as every other average: private ratings only count in a group big enough to hide in.
  const hidden = away.filter((r) => !canSee(w, r.userId)), others = hidden.length >= RATINGS.minPrivateGroup ? away : away.filter((r) => canSee(w, r.userId));
  if (locals.length < RATINGS.minCount.locals || others.length < RATINGS.minCount.everyone) return null;
  return { p, locals: mean(locals.map((r) => r.score)), visitors: mean(others.map((r) => r.score)) };
}
export type LocalProfile = { leans: { c: Category; by: number }[]; favorites: { place: Place; locals: number; visitors: number }[]; places: number };
/** What the people who live somewhere like more than visitors do. Averages only, so nobody can be named. */
export function localProfile(w: World, places: Place[]): LocalProfile | null {
  const rows = places.flatMap((p) => gapAt(w, p) ?? []);
  if (rows.length < 5) return null;
  const leans = CATEGORIES.flatMap((c) => { const x = rows.filter((r) => r.p.category === c); return x.length < 2 ? [] : [{ c, by: mean(x.map((r) => r.locals - r.visitors)) }]; }).filter((x) => x.by >= 0.15).sort((a, b) => b.by - a.by).slice(0, 3);
  const favorites = rows.filter((r) => r.locals >= 7.5 && r.locals - r.visitors >= 0.5).sort((a, b) => b.locals - b.visitors - a.locals + a.visitors).slice(0, 3).map((r) => ({ place: r.p, locals: r.locals, visitors: r.visitors }));
  return leans.length || favorites.length ? { leans, favorites, places: rows.length } : null;
}

export type Member = { id: string; name: string; taste: Taste };
/** Friend ids to what the scorer needs. Drops anyone who isn't a friend or keeps their taste private. */
export const partyOf = (w: World, ids: string[] = []): Member[] => ids.flatMap((id) => { const u = w.user(id); return u && w.friendIds.has(id) && canSee(w, id) ? [{ id, name: u.name, taste: u.taste }] : []; });
export type Fit = { who: Member; percent: number; best?: Place };
/** How well a day suits each person, and the stop that's most theirs. Different people get different stops where there are enough. */
export function dayFit(places: Place[], people: Member[]): Fit[] {
  if (!places.length) return [];
  const given = new Set<string>();
  return people.map((who) => {
    const others = people.filter((x) => x !== who), lean = (p: Place) => who.taste[p.category] - (others.length ? mean(others.map((x) => x.taste[p.category])) : 50) * 0.6;
    const likes = places.filter((p) => who.taste[p.category] >= 55).sort((a, b) => lean(b) - lean(a)), best = likes.find((p) => !given.has(p.id)) ?? likes[0];
    if (best) given.add(best.id);
    return { who, percent: Math.round(mean(places.map((p) => who.taste[p.category]))), best };
  });
}
