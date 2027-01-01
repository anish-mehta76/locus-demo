import { weekdayOf } from './game-months';
import { clock } from './itinerary';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** "Saturday, January 30", or "Sat, Jan 30" when short. */
export function dateName(date: string, short = false) {
  const m = MONTHS[Number(date.slice(5, 7)) - 1], d = DAYS[weekdayOf(date)];
  return `${short ? d.slice(0, 3) : d}, ${short ? m.slice(0, 3) : m} ${Number(date.slice(8, 10))}`;
}
/** "7 pm", "7:30 pm" */
export const shortClock = (m: number) => clock(m).replace(':00', '');

/** The same limits as the buttons in day-details: 7 am at the earliest, 11:30 pm at the latest, and at least three hours. */
export const HOURS = { first: 420, last: 1410, step: 30, least: 180 };
export type Hours = { start: number; end: number };
/** Moves one end as far as the limits allow. */
export function moveHour(h: Hours, which: keyof Hours, to: number): Hours {
  const m = Math.round(to / HOURS.step) * HOURS.step;
  return which === 'start' ? { ...h, start: Math.max(HOURS.first, Math.min(h.end - HOURS.least, m)) } : { ...h, end: Math.min(HOURS.last, Math.max(h.start + HOURS.least, m)) };
}
/** The hours a day needs to take in a game. Only a day that's over before it starts, or that starts after it, has to change: a game may run past the finish. */
export function hoursFor(h: Hours, g: { start: number; minutes: number }): Hours {
  const start = Math.max(HOURS.first, Math.min(h.start, Math.floor(g.start / HOURS.step) * HOURS.step));
  return { start, end: h.end > g.start ? h.end : Math.min(HOURS.last, Math.ceil((g.start + g.minutes) / HOURS.step) * HOURS.step) };
}
