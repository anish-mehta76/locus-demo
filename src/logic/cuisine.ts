import type { Place } from '@/types';

export const cuisinesOf = (p: Place) => p.category === 'food' ? p.more?.cuisine ?? [] : [];
export const cuisineKey = (label: string) => 'cuisine:' + label.trim().toLowerCase();
export type FoodPreference = { cuisines?: string[]; kinds?: Record<string, number> };

export function cuisineWeight(p: Place, input: FoodPreference) {
  const labels = cuisinesOf(p);
  if (!labels.length) return 0;
  if (labels.some(c => input.cuisines?.includes(c))) return 1;
  return labels.reduce((sum, label) => sum + (input.kinds?.[cuisineKey(label)] ?? 0), 0) / labels.length;
}

// Keep room for discovery and other activities. A preference never hides a restaurant.
export function mixMeals(deck: Place[], pool: Place[], input: FoodPreference, rate: (p: Place) => number) {
  const matches = pool.filter(p => cuisineWeight(p, input) >= .4)
    .sort((a, b) => rate(b) - rate(a));
  const names = new Set(deck.filter(p => cuisineWeight(p, input) >= .4).map(p => p.name.toLowerCase()));
  const result = [...deck];
  for (const p of matches) {
    if (names.size >= 2) break;
    if (names.has(p.name.toLowerCase())) continue;
    const at = result.findIndex(x => x.category === 'food' && cuisineWeight(x, input) < .4);
    const spare = at >= 0 ? at : result.findIndex((x, i) => i > 0 && !x.path && !['stadium','zoo','aquarium'].includes(x.kind) && cuisineWeight(x, input) < .4);
    if (spare < 0) break;
    result[spare] = p;
    names.add(p.name.toLowerCase());
  }
  return result;
}
