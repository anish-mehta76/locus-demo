import { PRICE_USD, BUDGETS, SWAP } from '@/config/rules';
import type { Place } from '@/types';
import { cuisinesOf } from './cuisine';
import { wrongWith } from './day-pages';
import { km } from './geo';
import { isMeal, layOut, type DayOptions, type Plan } from './itinerary';
import { timing } from './timing';

export type Swap = { place: Place; plan: Plan };
const OPEN_AIR = ['beach', 'garden', 'park', 'trail', 'zoo'];
/** Somewhere rain would spoil. A game or show goes ahead, or its own organizers say. */
export const isOutside = (p: Place) => p.category === 'parks' || p.category === 'walks' || OPEN_AIR.includes(p.kind);

/**
 * Places to go instead of one stop, close to it and of the same sort, with every other stop left where it is. Only the clock is worked out again,
 * and nothing that would break another stop's opening hours is offered.
 */
export function nearbySwaps({ stops, at, places, scoreOf, options: o, stays = {}, indoors = false, limit = SWAP.show }: { stops: Place[]; at: number; places: Place[]; scoreOf: (p: Place) => number; options: DayOptions; stays?: Record<string, number>; /** Out of the rain. */ indoors?: boolean; limit?: number }): Swap[] {
  const out = stops[at], wrong = (plan: Plan, list: Place[]) => plan.stops.map((s, i) => wrongWith(s, list[i], o).length), now = wrong(layOut(stops, o, stays), stops);
  const spend = stops.reduce((n, p, i) => n + (i === at ? 0 : PRICE_USD[p.price]), 0), here = new Set(stops.map((p) => p.id)), names = new Set(stops.map((p) => p.name.toLowerCase())), asked = isMeal(out) && o.cuisines?.length ? new Set(o.cuisines) : null;
  const ranked = places.flatMap((p) => {
    const far = km(out, p);
    if (far > SWAP.km || here.has(p.id) || names.has(p.name.toLowerCase()) || p.kind === 'stadium' || isMeal(p) !== isMeal(out) || p.closedDays.includes(o.weekday) || (indoors && isOutside(p))) return [];
    if (PRICE_USD[p.price] > PRICE_USD[out.price] && spend + PRICE_USD[p.price] > BUDGETS[o.budget]) return [];
    if (asked && cuisinesOf(out).some((c) => asked.has(c)) && !cuisinesOf(p).some((c) => asked.has(c))) return [];
    return [{ p, v: scoreOf(p) + (p.category === out.category ? SWAP.alike : 0) - far * SWAP.perKm - SWAP.repeat * stops.filter((x, i) => i !== at && (x.kind === p.kind || (x.category === 'food' && p.category === 'food' && !isMeal(x) && !isMeal(p)))).length }];
  }).sort((a, b) => b.v - a.v);
  const found: Swap[] = [];
  for (const { p } of ranked.slice(0, SWAP.look)) {
    const list = stops.map((x, i) => (i === at ? p : x)), plan = layOut(list, o, stays), bad = wrong(plan, list), when = plan.stops[at].arrive;
    // No park at nine at night, unless it's already an odd hour for what's there.
    if (!isMeal(p) && timing(p, when, o) < Math.min(0, timing(out, when, o))) continue;
    if (!bad[at] && bad.every((n, i) => n <= now[i])) found.push({ place: p, plan });
    if (found.length === limit) break;
  }
  return found;
}
