import { EVENING } from '@/config/arc';
import { MEALS } from '@/config/rules';
import type { Place } from '@/types';
import { inTheStreet } from './hours';
import type { DayOptions } from './itinerary';

/** When in a day a place makes sense. Opening hours are rules and live in the planner; this only says what's for the evening and what's for the day. */
type Night = 'show' | 'drinks' | 'sweet' | 'sight' | 'movie';
const NIGHT: Record<string, Night> = { music: 'show', theater: 'show', comedy: 'show', 'opera house': 'show', bar: 'drinks', 'wine bar': 'drinks', brewery: 'drinks', club: 'drinks', dessert: 'sweet', bridge: 'sight', landmark: 'sight', cinema: 'movie' };
const DAYTIME = new Set(['park', 'garden', 'trail', 'beach', 'walk', 'bike ride', 'zoo', 'coffee', 'bakery']);
/** Fine at noon, a letdown at seven. */
const QUICK = new Set(['sandwich', 'brunch']);

/** What an evening with this place would be, or undefined for somewhere that belongs in the day. */
export function nightOf(p: Place): Night | undefined {
  const k = NIGHT[p.kind];
  return k !== 'sight' || inTheStreet(p) ? k : undefined;
}
/** Whether a day runs late enough to have something after dinner. */
export const hasEvening = (o: Pick<DayOptions, 'end'>) => o.end >= EVENING.endsBy;
/** The earliest anyone would want dinner that day: later on a long evening, and early when there's a game to get to. */
export const dinnerFrom = (o: DayOptions) => (Object.values(o.games ?? {}).some((g) => !g.tour && g.start > MEALS.dinner.from) ? MEALS.dinner.from : hasEvening(o) ? Math.max(EVENING.from, Math.min(EVENING.dinner, o.end - EVENING.afterDinner)) : Math.max(MEALS.dinner.from, Math.min(EVENING.dinner - 30, o.end - 90)));
/** When to sit down for dinner if they're ready by `ready`. Waits a while for a normal dinner time, never longer than `wait`. */
export const dinnerAt = (ready: number, o: DayOptions, wait: number) => Math.max(MEALS.dinner.from, Math.min(dinnerFrom(o), Math.floor((ready + wait) / 5) * 5));
/** Points for how well a stop's time suits it, on the planner's scale, with a little extra for hours someone wrote down. */
export function timing(p: Place, arrive: number, o: DayOptions, dinner = false): number {
  const night = nightOf(p), sure = p.hoursKnown ? EVENING.listed : 0;
  if (dinner) return sure - (QUICK.has(p.kind) && o.budget !== 'low' ? EVENING.early : 0) + Math.min(0, arrive - dinnerFrom(o)) * EVENING.earlyDinner;
  // Nobody raises a curtain at six. Dinner first, then the show.
  if (night === 'show' && arrive >= EVENING.from && arrive < EVENING.shows) return sure - EVENING.odd / 2;
  if (arrive >= EVENING.from) return sure + (night ? EVENING.fit[night] : DAYTIME.has(p.kind) ? -EVENING.odd : 0);
  return sure - (night === 'show' || p.kind === 'club' ? EVENING.odd : (night === 'drinks' || night === 'movie') && hasEvening(o) ? EVENING.early : 0);
}
/** The most `timing` can add for a place, for the planner's shortcuts. */
export const bestTiming = (p: Place) => { const n = nightOf(p); return (p.hoursKnown ? EVENING.listed : 0) + (n ? EVENING.fit[n] : 0); };
