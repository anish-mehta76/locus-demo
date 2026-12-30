import { TAG, tagOf } from '@/config/tags';
import { CATEGORIES, CATEGORY_LABEL, type Category, type Place, type Taste } from '@/types';

/**
 * Someone's taste drawn like a hill on a map: one direction per category, reaching further where they like it more, with the
 * peak leaning the same way. The same taste always draws the same shape.
 */
export type Spot = { x: number; y: number };
export type MarkShape = { /** Outermost first, on a sheet from -100 to 100. */ rings: string[]; labels: (Spot & { c: Category; score: number; top: boolean })[] };
export const RINGS = 11;
const FLOOR = 26, CEILING = 74;
const angle = (i: number) => (i / CATEGORIES.length) * Math.PI * 2 - Math.PI / 2;
const at = (a: number, r: number): Spot => ({ x: r * Math.cos(a), y: r * Math.sin(a) });
const reach = (score: number) => FLOOR + ((CEILING - FLOOR) * Math.max(0, Math.min(100, score))) / 100;
/** One smooth closed line through every point. */
export function smooth(p: Spot[]) {
  const n = p.length, f = (x: number) => x.toFixed(1);
  return `M${f(p[0].x)} ${f(p[0].y)}${p.map((b, i) => {
    const a = p[(i + n - 1) % n], c = p[(i + 1) % n], d = p[(i + 2) % n], k = 6;
    return `C${f(b.x + (c.x - a.x) / k)} ${f(b.y + (c.y - a.y) / k)} ${f(c.x - (d.x - b.x) / k)} ${f(c.y - (d.y - b.y) / k)} ${f(c.x)} ${f(c.y)}`;
  }).join('')}Z`;
}
export function markShape(taste: Taste): MarkShape {
  const best = Math.max(...CATEGORIES.map((c) => taste[c])), foot = CATEGORIES.map((c, i) => at(angle(i), reach(taste[c])));
  // The middle of the shape is off to the side of what they like, and the peak goes a little further that way.
  const mean = (k: 'x' | 'y') => foot.reduce((n, p) => n + p[k], 0) / foot.length, peak = { x: mean('x') * 1.5, y: mean('y') * 1.5 };
  const rings = Array.from({ length: RINGS }, (_, k) => {
    const share = 1 - k / RINGS, round = reach(50) * 0.8;
    // Higher lines are rounder, the way a hilltop is.
    return smooth(foot.map((p, i) => { const r = at(angle(i), round), w = 0.45 * (1 - share); return { x: peak.x + ((p.x - peak.x) * (1 - w) + r.x * w) * share, y: peak.y + ((p.y - peak.y) * (1 - w) + r.y * w) * share }; }));
  });
  return { rings, labels: CATEGORIES.map((c, i) => ({ ...at(angle(i), CEILING + 14), c, score: taste[c], top: taste[c] === best && best > 50 })) };
}
/** The same picture in words. */
export function markLabel(taste: Taste) {
  const order = [...CATEGORIES].sort((a, b) => taste[b] - taste[a]), hi = order[0], lo = order[order.length - 1], say = (c: Category) => `${CATEGORY_LABEL[c].toLowerCase()}, ${taste[c]} out of 100`;
  return `Your taste drawn as a hill. ${taste[hi] === taste[lo] ? 'It’s even all the way round so far' : `Highest for ${say(hi)}. Lowest for ${say(lo)}`}.`;
}
/** What's behind one direction of the hill. */
export function tally(c: Category, been: Place[], loved: Place[]) {
  const best = new Set(loved.map((p) => p.id)), here = been.filter((p) => p.category === c), n = here.length, m = here.filter((p) => best.has(p.id)).length;
  if (!n) return 'No places yet';
  return `${n} ${n === 1 ? 'place' : 'places'}${m ? `, ${m === n ? (n === 1 ? 'and you loved it' : 'and you loved them all') : `${m} you loved`}` : ''}`;
}
/** Only what can be counted. A most-loved kind needs two loved places and a clear lead. */
export function discoveries(been: Place[], loved: Place[]) {
  const n = new Map<string, number>();
  for (const p of new Set(loved)) { const k = TAG[tagOf(p)].many; n.set(k, (n.get(k) ?? 0) + 1); }
  const [a, b] = [...n].sort((x, y) => y[1] - x[1]);
  return { places: been.length, hoods: new Set(been.map((p) => p.hoodId)).size, cities: new Set(been.map((p) => p.cityId)).size, kind: a && a[1] >= 2 && a[1] > (b?.[1] ?? 0) ? a[0] : null };
}
