import { MATCH, RATINGS } from '@/config/rules';
import type { Category, Place, Rating, User, View } from '@/types';

/** Everything a rating view needs to know about who is looking. */
/** Averages worked out by the database, which leaves out the viewer's own rating and anything that would give someone away. */
export type Crowd = Record<'locals' | 'everyone', { avg: number; count: number }>;
export type World = {
  /** Set for real accounts: how everyone else rated a place. Without it, averages come from `ratings`. */
  crowd?(placeId: string): Crowd | undefined;
  viewerId: string;
  user(id: string): User | undefined;
  ratings(placeId: string): Rating[];
  /** Places the viewer has rated. */
  mine: string[];
  friendIds: Set<string>;
  blockedIds: Set<string>;
  isLocal(user: User, hoodId: string): boolean;
};
export type ViewChoice = { view: View; personId?: string; friendsInCity?: boolean };
export type ViewScore = { score: number | null; count: number; wider?: View };

export function canSee(w: World, userId: string) {
  if (userId === w.viewerId) return true;
  const u = w.user(userId);
  if (!u || w.blockedIds.has(userId) || u.privacy === 'me') return false;
  return u.privacy === 'everyone' || w.friendIds.has(userId);
}
/**
 * Someone who can see all but one or two ratings could work out the hidden ones from the average.
 * So hidden ratings only count when there are enough of them to blur together.
 */
function anonymous(w: World, rows: Rating[]) {
  const hidden = rows.filter((r) => !canSee(w, r.userId));
  return hidden.length >= RATINGS.minPrivateGroup ? rows : rows.filter((r) => canSee(w, r.userId));
}
export function rowsFor(w: World, place: Place, c: ViewChoice): Rating[] {
  const rows = w.ratings(place.id).filter((r) => !w.blockedIds.has(r.userId));
  switch (c.view) {
    case 'everyone': return anonymous(w, rows);
    case 'locals': return anonymous(w, rows.filter((r) => { const u = w.user(r.userId); return !!u && w.isLocal(u, place.hoodId); }));
    case 'friends': return rows.filter((r) => w.friendIds.has(r.userId) && canSee(w, r.userId) && (!c.friendsInCity || w.user(r.userId)!.cityId === place.cityId));
    case 'person': return rows.filter((r) => r.userId === c.personId && w.friendIds.has(r.userId) && canSee(w, r.userId));
  }
}
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
const WIDER: Partial<Record<View, View>> = { person: 'friends', friends: 'locals', locals: 'everyone' };
function crowdScore(w: World, place: Place, view: 'locals' | 'everyone'): ViewScore {
  const others = w.crowd!(place.id)?.[view] ?? { avg: 0, count: 0 }, me = w.user(w.viewerId);
  const mine = view === 'everyone' || (me && w.isLocal(me, place.hoodId)) ? w.ratings(place.id).find((r) => r.userId === w.viewerId) : undefined;
  const count = others.count + (mine ? 1 : 0);
  if (count < RATINGS.minCount[view]) return { score: null, count, wider: WIDER[view] };
  return { score: Math.round(((others.avg * others.count + (mine?.score ?? 0)) / count) * 10) / 10, count };
}
export function viewScore(w: World, place: Place, c: ViewChoice): ViewScore {
  if (w.crowd && (c.view === 'locals' || c.view === 'everyone')) return crowdScore(w, place, c.view);
  const rows = rowsFor(w, place, c);
  if (rows.length < RATINGS.minCount[c.view]) return { score: null, count: rows.length, wider: WIDER[c.view] };
  return { score: Math.round(mean(rows.map((r) => r.score)) * 10) / 10, count: rows.length };
}
/** Pull small samples toward the middle so one 10.0 can't win. */
export const steady = (avg: number, n: number) => (avg * n + RATINGS.priorScore * RATINGS.priorCount) / (n + RATINGS.priorCount);
export function rank(w: World, places: Place[], c: ViewChoice) {
  return places.map((place) => ({ place, ...viewScore(w, place, c) })).sort((a, b) =>
    (b.score === null ? -1 : steady(b.score, b.count)) - (a.score === null ? -1 : steady(a.score, a.count)) || a.place.name.localeCompare(b.place.name));
}
export function categoryAverage(w: World, places: Place[], category: Category, c: ViewChoice) {
  const s = places.filter((p) => p.category === category).map((p) => viewScore(w, p, c)).filter((s) => s.score !== null);
  return s.length ? { score: Math.round(mean(s.map((x) => x.score!)) * 10) / 10, places: s.length } : null;
}
/** Null when there is too little overlap to be fair. */
export function tasteMatch(w: World, friendId: string, placeOf: (id: string) => Place | undefined, category?: Category): number | null {
  if (!canSee(w, friendId)) return null;
  const diffs: number[] = [];
  w.mine.forEach((id) => {
    const rows = w.ratings(id);
    if (category && placeOf(id)?.category !== category) return;
    const a = rows.find((r) => r.userId === w.viewerId), b = rows.find((r) => r.userId === friendId);
    if (a && b) diffs.push(Math.abs(a.score - b.score));
  });
  if (diffs.length < (category ? MATCH.minCategoryOverlap : MATCH.minOverlap)) return null;
  return Math.round(Math.max(0, 100 - mean(diffs) * 14));
}
