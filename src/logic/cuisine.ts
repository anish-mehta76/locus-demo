import type { Place } from '@/types';

export const cuisinesOf = (p: Place) => p.category === 'food' ? p.more?.cuisine ?? [] : [];
export const cuisineKey = (label: string) => 'cuisine:' + label.trim().toLowerCase();
export type FoodPreference = { cuisines?: string[]; kinds?: Record<string, number> };
/** How sure we have to be that someone likes a cuisine before saying so or dealing it more often. */
const LIKES = .4;

export function cuisineWeight(p: Place, input: FoodPreference) {
  const labels = cuisinesOf(p);
  if (!labels.length) return 0;
  if (labels.some(c => input.cuisines?.includes(c))) return 1;
  return labels.reduce((sum, label) => sum + (input.kinds?.[cuisineKey(label)] ?? 0), 0) / labels.length;
}

const DISHES: Record<string, string> = { Burger: 'burgers', Taco: 'tacos', 'Hot Dog': 'hot dogs', Diner: 'diners', Steakhouse: 'steakhouses', Buffet: 'buffets', Dumpling: 'dumplings', Empanada: 'empanadas', Waffle: 'waffles', Cheesesteak: 'cheesesteaks', 'Bar and Grill': 'bar and grills' };
const DISH = /^(pizza|sushi|ramen|seafood|barbecue|poke|soup|falafel|fondue|bagels|donuts|tapas|ice cream|bubble tea|hot pot|chicken|chicken wings|doner kebab|fish and chips|breakfast and brunch|.* food)$/i;
/** How a cuisine reads in the middle of a sentence: "pizza", "tacos", "Thai". */
export const foodWord = (c: string) => DISHES[c] ?? (DISH.test(c) ? c.toLowerCase() : c);
/** "Italian food", "burgers", "fast food": the cuisines here someone has shown they like. Null when it isn't clear enough. */
export function likedFood(p: Place, input: FoodPreference) {
  if (cuisineWeight(p, input) < LIKES) return null;
  const liked = cuisinesOf(p).filter(c => (input.kinds?.[cuisineKey(c)] ?? 0) >= LIKES);
  return liked.map(c => DISHES[c] ?? (DISH.test(c) ? c.toLowerCase() : c + ' food')).join(' and ') || null;
}

// Keep room for discovery and other activities. A preference never hides a restaurant.
export function mixMeals(deck: Place[], pool: Place[], input: FoodPreference, rate: (p: Place) => number) {
  const matching = (p: Place) => cuisineWeight(p, input) >= LIKES, asked = (p: Place) => cuisinesOf(p).filter(c => input.cuisines?.includes(c));
  const matches = pool.filter(matching)
    .sort((a, b) => rate(b) - rate(a));
  const names = new Set(deck.filter(matching).map(p => p.name.toLowerCase()));
  // Someone who asks for Thai and Ethiopian should see both, not the two best Thai places.
  const waiting = new Set((input.cuisines ?? []).filter(c => matches.some(p => asked(p).includes(c))).slice(0, 4));
  deck.filter(matching).flatMap(asked).forEach(c => waiting.delete(c));
  const result = [...deck];
  while (waiting.size || names.size < 2) {
    const fresh = matches.filter(p => !names.has(p.name.toLowerCase()));
    const p = waiting.size ? fresh.find(x => asked(x).some(c => waiting.has(c))) : fresh[0];
    if (!p) { if (!waiting.size) break; waiting.clear(); continue; }
    const at = result.findIndex(x => x.category === 'food' && !matching(x));
    const spare = at >= 0 ? at : result.findIndex((x, i) => i > 0 && !x.path && !['stadium','zoo','aquarium'].includes(x.kind) && !matching(x));
    if (spare < 0) break;
    result[spare] = p;
    names.add(p.name.toLowerCase());
    asked(p).forEach(c => waiting.delete(c));
  }
  return result;
}

/** Labels the map data uses that nobody would say they're in the mood for. */
const ODD = new Set(['Diy Foods', 'Molecular Gastronomy', 'Gluten Free', 'European', 'International Fusion']);
/** Every cuisine a city has, the most common first. */
export function cityCuisines(places: Place[]): string[] {
  const counts = new Map<string, number>();
  for (const p of places) for (const c of cuisinesOf(p)) if (!ODD.has(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
}
/**
 * What to offer before anyone types: what they've shown they like that this city has, strongest first, then what it has most of.
 * `mine` is empty until there's enough to say so. Anything they've shown they don't like isn't put forward, but can still be searched for.
 */
export function suggestCuisines(all: string[], kinds: Record<string, number> = {}, most = 8): { mine: string[]; popular: string[] } {
  const lean = (c: string) => kinds[cuisineKey(c)] ?? 0;
  const mine = all.filter((c) => lean(c) >= LIKES).sort((a, b) => lean(b) - lean(a)).slice(0, 4);
  return { mine, popular: all.filter((c) => !mine.includes(c) && lean(c) > -LIKES).slice(0, most - mine.length) };
}
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** What people type, and what the map calls it. */
const ALSO: Record<string, string> = { bbq: 'barbecue', boba: 'bubble tea', brunch: 'breakfast and brunch', hotpot: 'hot pot', gelato: 'ice cream', donut: 'donuts', doughnut: 'donuts', wings: 'chicken wings', kebab: 'doner kebab', hamburger: 'burger' };
/** Cuisines by name, the ones that start with what was typed first. */
export function searchCuisines(all: string[], q: string): string[] {
  const typed = plain(q);
  if (!typed) return [];
  const also = Object.entries(ALSO).filter(([k]) => typed.length > 2 && k.startsWith(typed) || typed === k + 's').map(([, v]) => v), one = typed.replace(/s$/, '');
  const at = (c: string) => { const n = plain(c); return n.startsWith(typed) || (one.length > 2 && n.startsWith(one)) ? 0 : also.some((a) => n === a) ? 1 : n.includes(` ${typed}`) ? 2 : typed.length > 2 && n.includes(typed) ? 3 : 9; };
  return all.map((c) => ({ c, n: at(c) })).filter((x) => x.n < 9).sort((a, b) => a.n - b.n).map((x) => x.c);
}
