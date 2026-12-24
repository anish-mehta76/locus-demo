import { CATEGORIES, type Category, type Place, type Swipe, type Taste } from '@/types';
export type TasteInput = { favorites: Place[]; least: Place[]; swipes: { place: Place; swipe: Swipe }[] };
/** 50 is neutral. "Haven't been" adds nothing. */
export function tasteFrom({ favorites, least, swipes }: TasteInput, overrides: Partial<Taste> = {}): Taste {
  const sum = new Map<Category, [number, number]>();
  const add = (c: Category, w: number) => {
    const [s, n] = sum.get(c) ?? [0, 0];
    sum.set(c, [s + w, n + Math.abs(w)]);
  };
  favorites.forEach((p) => add(p.category, 2));
  least.forEach((p) => add(p.category, -2));
  swipes.forEach(({ place, swipe }) => swipe !== 'unseen' && add(place.category, swipe === 'like' ? 1 : -1));
  return Object.fromEntries(CATEGORIES.map((c) => {
    const [s, n] = sum.get(c) ?? [0, 0];
    return [c, overrides[c] ?? Math.round(50 + (50 * s) / (n + 1))];
  })) as Taste;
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
