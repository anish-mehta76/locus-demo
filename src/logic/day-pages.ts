import { PRICE_USD } from '@/config/rules';
import type { Place, TravelMode } from '@/types';
import { runsLate } from './games';
import { checkNote } from './hours';
import { clock, problems, type DayOptions, type Plan, type Stop } from './itinerary';

/** The page a sideways scroll is resting on, or closest to. */
export const pageAt = (x: number, step: number, count: number) => (step > 0 ? Math.max(0, Math.min(count - 1, Math.round(x / step))) : 0);

/**
 * What the pager shows when the list behind it changes. New days only join at the end while they're being worked out, and
 * the day on screen stays as it was read until someone turns the page, even if it was worked out again or left the list.
 */
export function mergeDays<D extends { id: string }>(shown: D[], next: D[], done: boolean, current?: string): D[] {
  const at = shown.findIndex((d) => d.id === current), here = shown[at];
  let out: D[];
  if (!done) out = [...shown, ...next.filter((d) => !shown.some((x) => x.id === d.id))];
  else {
    out = next.map((d) => (d.id === current && here ? here : d));
    if (here && !next.some((d) => d.id === current)) out.splice(Math.min(at, out.length), 0, here);
  }
  return out.length === shown.length && out.every((d, i) => d === shown[i]) ? shown : out;
}

/** A day's cost. The planner counts a flat amount for a game's venue, which is not the price of a ticket, so that part is left out and the ticket is named instead. */
export function dayCost(plan: Plan, placeOf: (id: string) => Place | undefined) {
  const events = plan.stops.filter((s) => s.game);
  return { usd: plan.spend - events.reduce((n, s) => n + PRICE_USD[placeOf(s.placeId)?.price ?? 0], 0), ticket: events.length > 0 };
}
export const BY: Record<TravelMode, string> = { walk: 'on foot', transit: 'by foot or transit', car: 'by car' };
export const span = (n: number) => `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ''}${n % 60 || n < 60 ? `${n % 60} min` : ''}`.trim();
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "10 am", "6:30 pm" */
export const hour = (m: number) => clock(m).replace(':00', '');
const short = (o: DayOptions) => (o.date ? new Date(`${o.date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][o.weekday]);
export const when = (o: DayOptions) => ({ day: short(o), hours: `${hour(o.start)} to ${hour(o.end)}` });
/** "5:00 to 6:15 pm" */
export function times(s: Pick<Stop, 'arrive' | 'leave' | 'game'>) {
  const a = clock(s.arrive), b = clock(s.leave), about = s.game && !s.game.tour ? 'about ' : '';
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${about}${b}`;
}
/** A game may finish after the time someone chose. That's worth knowing, but nothing is wrong with the day. */
export const lateNote = (s: Pick<Stop, 'game' | 'leave'>, o: Pick<DayOptions, 'end'>) => (s.game && runsLate(s.game, o) ? `Ends around ${clock(s.leave)}, after your ${clock(o.end)} finish` : undefined);
/** What's wrong with a stop: everything to know about it, less a game's late finish. */
export const wrongWith = (s: Stop, p: Place, o: DayOptions) => problems(s, p, o).filter((x) => x !== lateNote(s, o));
/** Time left over before the next stop, once the travel is taken out. */
export const wander = (s: Stop, next?: Stop) => (next ? next.arrive - s.leave - next.travelFromPrev - (s.resume ? s.resume.remaining + s.resume.back : 0) : 0);

/** For a day we built that stops well before the time asked for. Small towns shut early, and a small budget runs out. */
export function earlyNote(plan: Plan, o: Pick<DayOptions, 'end' | 'budget'>): string | undefined {
  const last = plan.stops[plan.stops.length - 1], done = last && last.leave + (last.resume ? last.resume.remaining + last.resume.back : 0) + plan.travelToEnd;
  return last && o.end - done > 90 ? `Done by ${hour(done)}${o.budget === 'low' ? ', to stay in budget' : ', so your evening’s free'}.` : undefined;
}
/** With more than this to check, the day says it once instead of on every stop. */
export const FEW_TO_CHECK = 2;
/** One line for a whole day about the stops whose hours we only guess at. A game or a booked tour has its own fixed time. */
export function checkLine(plan: Pick<Plan, 'stops'>, placeOf: (id: string) => Place | undefined): string | undefined {
  const n = plan.stops.filter((s) => { const p = placeOf(s.placeId); return !s.game && p && checkNote(p); }).length;
  return !n ? undefined : n > FEW_TO_CHECK ? 'Check hours before you go.' : `Check hours for ${count(n, 'stop')}.`;
}

type Spot = { x: number; y: number };
/** Pushes numbered pins apart until none overlap, inside the picture and clear of the button in its corner and the credit along its foot. */
export function spread(pins: Spot[], w: number, h: number, r: number, corner = 0, foot = 0): Spot[] {
  const q = pins.map((p) => ({ ...p })), gap = r * 2 + 3, edge = r + 4;
  const keep = () => q.forEach((p) => {
    p.x = Math.max(edge, Math.min(w - edge, p.x)); p.y = Math.max(edge, Math.min(h - edge - foot, p.y));
    if (corner && p.x > w - corner - r && p.y > h - corner - r) p.x = w - corner - r;
  });
  keep();
  for (let n = 0; n < 120; n++) {
    let hit = false;
    for (let i = 0; i < q.length; i++) for (let j = 0; j < i; j++) {
      const dx = q[i].x - q[j].x || 0.1 * (i - j), dy = q[i].y - q[j].y || 0.1, d = Math.hypot(dx, dy);
      if (d >= gap - 0.01) continue;
      const k = (gap - d) / 2 / d; hit = true;
      q[i].x += dx * k; q[i].y += dy * k; q[j].x -= dx * k; q[j].y -= dy * k;
    }
    keep();
    if (!hit) break;
  }
  return q;
}
