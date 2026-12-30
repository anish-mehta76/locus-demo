import { LEARN } from '@/config/rules';
import { CATEGORIES, type Category, type Place, type Swipe, type Taste } from '@/types';
import { learnTaste, type Signal } from './learn';
export type TasteInput = { favorites: Place[]; least: Place[]; swipes: { place: Place; swipe: Swipe }[] };
/** 50 is neutral. "Haven't been" adds nothing. Takes everything as fresh; `learnTaste` also knows when things happened. */
export function tasteFrom({ favorites, least, swipes }: TasteInput, overrides: Partial<Taste> = {}): Taste {
  const of = (p: Place, pull: number): Signal => ({ category: p.category, kind: p.kind, pull });
  return learnTaste([
    ...favorites.map((p) => of(p, LEARN.pull.favorite)), ...least.map((p) => of(p, -LEARN.pull.favorite)),
    ...swipes.flatMap(({ place, swipe }) => (swipe === 'unseen' ? [] : [of(place, swipe === 'like' ? LEARN.pull.swipe : -LEARN.pull.swipe)])),
  ], overrides);
}
const PLAN: Record<Category, string> = { food: 'food', drinks: 'a good bar', museums: 'museums', landmarks: 'the big sights', parks: 'being outside', walks: 'long walks', movies: 'a movie', stage: 'live shows', shopping: 'the shops' };
const SKIP: Record<Category, string> = { ...PLAN, drinks: 'the bars', movies: 'the movies', parks: 'the parks' };
export function tasteSummary(t: Taste) {
  const order = [...CATEGORIES].sort((a, b) => t[b] - t[a]);
  const top = order.filter((c) => t[c] >= 65), low = order.filter((c) => t[c] <= 35).reverse();
  if (!top.length && !low.length) return 'You’re up for most things. Swipe a few more and we’ll sharpen this.';
  const first = top.length ? `You plan your day around ${PLAN[top[0]]}${top[1] ? ` and ${PLAN[top[1]]}` : ''}` : 'You’re easy to please';
  return low.length ? `${first}${top.length > 1 ? ',' : ''} and skip ${SKIP[low[0]]}.` : `${first}.`;
}
