import type { Trip } from '@/store';
import { HOURS, type Hours } from './day-hours';
import { todayIn, weekdayOf } from './game-months';
import { localTime, zoneFor } from './games';

/** What a day looks like before anyone says anything: ten to ten. */
const USUAL: Hours = { start: 600, end: 1320 };
/** Less than this left and there isn't a day to plan. */
const ENOUGH = 240;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** The usual hours, or for today, what's left of them where the city is. */
export function hoursOn(cityId: string, date: string, now = Date.now()): Hours {
  if (date !== todayIn(cityId, now)) return USUAL;
  const zone = zoneFor(cityId) ?? (cityId === 'shanghai' ? 'Asia/Shanghai' : undefined), at = zone ? localTime(now, zone).start : new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const start = Math.max(USUAL.start, Math.ceil((at + 30) / HOURS.step) * HOURS.step);
  return { start: Math.min(start, HOURS.last - HOURS.least), end: Math.min(HOURS.last, Math.max(USUAL.end, start + HOURS.least)) };
}
export const restOfToday = (cityId: string, now = Date.now()) => USUAL.end - hoursOn(cityId, todayIn(cityId, now), now).start >= ENOUGH;
/** Today, or tomorrow once too little of today is left. */
export function defaultDay(cityId: string, now = Date.now()): Hours & { date: string; weekday: number } {
  const today = todayIn(cityId, now), date = restOfToday(cityId, now) ? today : addDays(today, 1);
  return { date, weekday: weekdayOf(date), ...hoursOn(cityId, date, now) };
}
/** Days to tap without opening the calendar: today if there's time, tomorrow, and the next weekend day after those. */
export function quickDays(cityId: string, now = Date.now()): string[] {
  const today = todayIn(cityId, now), near = [...(restOfToday(cityId, now) ? [today] : []), addDays(today, 1)];
  const weekend = [2, 3, 4, 5, 6, 7, 8].map((n) => addDays(today, n)).find((d) => weekdayOf(d) === 6 || (weekdayOf(d) === 0 && weekdayOf(near[near.length - 1]) === 6));
  return [...near, ...(weekend ? [weekend] : [])];
}

export type Last = { company?: Trip['options']['company']; party: string[]; cuisines: string[]; budget: Trip['options']['budget'] };
/** Who, what food and how much, from the last day they made themselves. Null for someone who hasn't made one. */
export function lastTime(trips: Trip[], known: (friend: string) => boolean): Last | null {
  const t = trips.find((x) => !x.guide && !x.from && !x.sharedBy);
  if (!t) return null;
  const party = (t.party ?? []).filter(known), { company, cuisines = [], budget } = t.options;
  // Without the friends it was for, "a group" is a leftover.
  return { party, company: company === 'group' && t.party?.length && !party.length ? undefined : company, cuisines, budget };
}

/** A game has to be somewhere the day goes. Areas someone picked grow to take it in, and one neighborhood becomes several. */
export function widen<S extends string>(areas: string[] | null, scope: S, gameHoods: string[], hoodCount: number): { areas: string[] | null; scope: S | 'city' | 'near' } {
  const out = areas?.length ? gameHoods.filter((h) => !areas.includes(h)) : [];
  if (!areas?.length || !out.length) return { areas, scope };
  return { areas: [...new Set([...areas, ...out])], scope: hoodCount > 3 ? 'city' : 'near' };
}
