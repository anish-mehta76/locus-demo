import type { Trip } from '@/store';
import type { Place } from '@/types';
import { addDays } from './plan-start';
import { BY, span } from './day-pages';
import { localTime, zoneFor } from './games';
import { clock, type Plan } from './itinerary';

const zoneOf = (cityId: string) => zoneFor(cityId) ?? (cityId === 'shanghai' ? 'Asia/Shanghai' : undefined);
/** Minutes since the day's own midnight, where the city is. Negative before it and past 1440 after, since a night can run on. Nothing for a day without a date. */
export function minuteOf(trip: Pick<Trip, 'cityId' | 'options'>, now = Date.now()): number | undefined {
  const zone = zoneOf(trip.cityId), date = trip.options.date;
  if (!zone || !date) return undefined;
  const at = localTime(now, zone);
  return Math.round((Date.parse(at.date) - Date.parse(date)) / 60000) + at.start;
}
/** The moment a clock in the city shows this many minutes past that day's midnight, whatever daylight saving does in between. */
export function momentOf(cityId: string, date: string, minute: number): number | undefined {
  const zone = zoneOf(cityId);
  if (!zone) return undefined;
  const wall = Date.parse(date) + minute * 60000, off = (t: number) => { const l = localTime(t, zone); return Date.parse(l.date) + l.start * 60000 - t; };
  const first = wall - off(wall);
  return wall - off(first);
}
export type Phase = 'ahead' | 'today' | 'over';
const ends = (plan: Plan) => plan.stops[plan.stops.length - 1].leave;
/** Under way counts from two hours before the first stop until the last is done. */
export function phaseOf(trip: Pick<Trip, 'cityId' | 'options' | 'plan'>, now = Date.now()): Phase | undefined {
  const m = minuteOf(trip, now);
  if (m === undefined || !trip.plan.stops.length) return undefined;
  return m >= ends(trip.plan) ? 'over' : m >= trip.plan.stops[0].arrive - 120 ? 'today' : 'ahead';
}
/** When to set off for a stop: nothing for the first of a day that doesn't say where it starts. */
export const leaveFor = (plan: Plan, i: number): number | undefined => { const s = plan.stops[i]; return s && (i || s.travelFromPrev) ? s.arrive - s.travelFromPrev : undefined; };
/** Where they should be now, and what's next. */
export function rightNow(plan: Plan, minute: number): { at?: number; next?: number; leave?: number } {
  const next = plan.stops.findIndex((s) => s.arrive > minute), last = next < 0 ? plan.stops.length - 1 : next - 1, at = last >= 0 && minute < plan.stops[last].leave ? last : undefined;
  return { at, ...(next >= 0 && { next, leave: leaveFor(plan, next) }) };
}
/** The latest day that's over and still worth asking about: within a week, with a stop nobody has answered for. */
export function toReview(trips: Trip[], now = Date.now()): Trip | undefined {
  return trips.filter((t) => !t.guide && phaseOf(t, now) === 'over' && minuteOf(t, now)! < 8 * 1440 && !t.reviewed && t.plan.stops.some((s) => !t.after?.[s.placeId])).sort((a, b) => (a.options.date! < b.options.date! ? 1 : -1))[0];
}

export type Reminder = { key: string; at: number; title: string; body: string };
/** What to nudge someone about: when to leave for each stop, and an hour's warning before anything with a fixed start. Nothing that's already past. */
export function remindersFor(trip: Trip, placeOf: (id: string) => Place | undefined, now = Date.now()): Reminder[] {
  const { plan, cityId, options: o } = trip, out: Reminder[] = [];
  if (!o.date) return out;
  plan.stops.forEach((s, i) => {
    const p = placeOf(s.placeId), leave = leaveFor(plan, i), name = s.game?.name ?? p?.name;
    if (!p || !name) return;
    const add = (key: string, minute: number, title: string, body: string) => { const at = momentOf(cityId, o.date!, minute); if (at && at > now) out.push({ key: `${trip.id}:${i}:${key}`, at, title, body }); };
    const how = s.travelFromPrev ? ` It’s ${span(s.travelFromPrev)} ${BY[o.travel]}.` : '';
    if (s.game) add('event', (leave ?? s.arrive) - 60, `${name} at ${clock(s.game.start)}`, `Set off${leave === undefined ? ' in time' : ` by ${clock(leave)}`} for ${p.name}.`);
    if (leave !== undefined) add('leave', leave - 10, `Time to head to ${p.name}`, `Leave by ${clock(leave)} to be there at ${clock(s.arrive)}.${how}`);
    else if (!s.game) add('start', s.arrive - 30, `Your day starts at ${p.name}`, `You’re due there at ${clock(s.arrive)}.`);
  });
  return out.sort((a, b) => a.at - b.at);
}

const fold = (line: string) => { const out: string[] = []; let now = ''; for (const c of line) { if (new TextEncoder().encode(now + c).length > 73) { out.push(now); now = ' '; } now += c; } return [...out, now].join('\r\n'); };
const safe = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const utc = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
/** The day as a calendar file, each stop with a nudge before it's time to go. For browsers, which can't remind anyone once they're closed. */
export function calendarFile(trip: Trip, placeOf: (id: string) => Place | undefined, now = Date.now()): string | null {
  const { plan, cityId, options: o } = trip;
  if (!o.date) return null;
  const events = plan.stops.flatMap((s, i) => {
    const p = placeOf(s.placeId), from = momentOf(cityId, o.date!, s.arrive), to = momentOf(cityId, o.date!, s.leave);
    if (!p || !from || !to) return [];
    return ['BEGIN:VEVENT', `UID:${trip.id}-${i}@locus`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(from)}`, `DTEND:${utc(to)}`, `SUMMARY:${safe(s.game?.name ?? p.name)}`, `LOCATION:${safe([p.name, p.address].filter(Boolean).join(', '))}`, `GEO:${p.lat.toFixed(5)};${p.lng.toFixed(5)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(`Time to head to ${p.name}`)}`, `TRIGGER:-PT${(leaveFor(plan, i) === undefined ? 30 : s.travelFromPrev + 10)}M`, 'END:VALARM', 'END:VEVENT'];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Locus//Day//EN', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
/** "Saturday", for a day in the last week. */
export const dayNameOf = (date: string, today: string) => (date === today ? 'today' : date === addDays(today, -1) ? 'yesterday' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }));
