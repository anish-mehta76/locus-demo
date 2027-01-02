import { RAIN } from '@/config/rules';
import type { Place } from '@/types';
import type { DayOptions, Plan } from './itinerary';
import { isOutside, nearbySwaps } from './swaps';

/** The chance of rain for each hour of a day, from midnight. Past 24 is the next morning. */
export type Chances = number[];
/** Outdoor stops that are likely to be rained on, by position, with the worst chance while they're there. */
export function wetStops(plan: Plan, placeOf: (id: string) => Place | undefined, chances: Chances): { at: number; chance: number }[] {
  return plan.stops.flatMap((s, at) => {
    const p = placeOf(s.placeId);
    if (!p || s.game || !isOutside(p)) return [];
    const chance = Math.max(0, ...chances.slice(Math.floor(s.arrive / 60), Math.ceil(s.leave / 60)));
    return chance >= RAIN.likely ? [{ at, chance }] : [];
  });
}
/** The same day with each wet stop swapped for somewhere dry close by. Must-sees stay, and so does anything with nowhere dry near it. */
export function dryDay(stops: Place[], wet: number[], input: { places: Place[]; scoreOf: (p: Place) => number; options: DayOptions; stays?: Record<string, number>; must: string[] }) {
  let list = stops, plan: Plan | null = null;
  const swaps: { from: Place; to: Place }[] = [], kept: Place[] = [];
  for (const at of wet) {
    const [best] = input.must.includes(list[at].id) ? [] : nearbySwaps({ ...input, stops: list, at, indoors: true, limit: 1 });
    if (!best) { kept.push(list[at]); continue; }
    swaps.push({ from: list[at], to: best.place }); plan = best.plan; list = list.map((p, i) => (i === at ? best.place : p));
  }
  return { swaps, kept, plan };
}
