import type { Place } from '@/types';

/**
 * How much we really know about when a place is open. Everything on screen that mentions hours goes through here,
 * so a guess can never read like a fact.
 *  live     Google Maps told us just now
 *  listed   someone wrote them down on OpenStreetMap; they may be out of date
 *  typical  a guess from the kind of place
 *  unknown  no guess is worth making: it depends on the show, the game or the season
 */
export type HoursSource = 'live' | 'listed' | 'typical' | 'unknown';
/** Minutes since midnight on a weekday, in the place's own time. */
export type Moment = { weekday: number; minutes: number };
/** Open stretches in minutes from Sunday midnight. One that runs past Saturday ends after 10080. */
export type LiveHours = { spans: [number, number][]; always: boolean; /** Covers holidays this week, not only the usual pattern. */ thisWeek: boolean; offset: number | null; closedFor: 'now' | 'good' | null; url: string };
export type OpenState = 'open' | 'closed' | 'likely open' | 'likely closed' | 'unknown';

const DAY = 1440, WEEK = DAY * 7;
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** What's on decides when these open, so a typical time would mislead. */
const VARIES = ['music', 'theater', 'comedy', 'opera house', 'cinema', 'stadium', 'club', 'cultural center', 'amusement park'];

export function hoursSource(p: Place, live?: LiveHours | null): HoursSource {
  if (live) return 'live';
  if (p.demo) return 'unknown';
  if (p.hoursKnown) return 'listed';
  return VARIES.includes(p.kind) ? 'unknown' : 'typical';
}
export const SOURCE_LABEL: Record<HoursSource, string> = { live: 'Live hours', listed: 'Listed hours', typical: 'Typical hours', unknown: 'Hours unknown' };
export function sourceNote(p: Place, live?: LiveHours | null) {
  switch (hoursSource(p, live)) {
    case 'live': return live!.thisWeek ? 'From Google Maps just now, holidays included.' : 'From Google Maps just now. These are the usual hours, so check on holidays.';
    case 'listed': return 'Listed on OpenStreetMap. They may be out of date, and some days may differ.';
    case 'typical': return 'A guess from the kind of place, not confirmed.';
    default: return p.demo ? 'This is a made-up place.' : VARIES.includes(p.kind) ? 'It depends on what’s on. Check before you go.' : 'Check before you go.';
  }
}
/** Out in the street, so there's no door to find locked. Most landmarks are buildings. */
const OPEN_AIR = /\b(square|plaza|circle|bridge|promenade|riverwalk|boardwalk|esplanade)\b/i, INDOORS = /\b(museum|building|tower|hall|center|church|library|house)\b/i, SHOWS = ['music', 'theater', 'comedy', 'opera house', 'cinema'];
export const inTheStreet = (p: Place) => !!p.path || p.kind === 'bridge' || (p.kind === 'landmark' && p.fame > 0 && OPEN_AIR.test(p.name) && !INDOORS.test(p.name));
/** The short note on a stop whose hours nobody has written down. Nothing when they're listed or live, or there's nothing to open. */
export function checkNote(p: Place, live?: LiveHours | null): string | undefined {
  const source = hoursSource(p, live);
  return source === 'live' || source === 'listed' || inTheStreet(p) ? undefined : SHOWS.includes(p.kind) ? 'Check what’s on' : 'Check hours';
}
const time = (m: number) => { const x = ((m % DAY) + DAY) % DAY, h = Math.floor(x / 60); return `${h % 12 || 12}${x % 60 ? `:${String(x % 60).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
const allDay = (p: Place) => p.open === 0 && p.close >= DAY;

/** The stretches that matter on one weekday. A stretch from the night before belongs to the night before. */
export function spansOn(live: LiveHours, weekday: number): [number, number][] {
  if (live.always) return [[0, DAY]];
  const from = weekday * DAY;
  return live.spans.flatMap(([a, b]): [number, number][] => {
    for (const shift of [0, WEEK]) {
      const x = a - shift, y = b - shift;
      if (x >= from && x < from + DAY) return [[x - from, y - from]];
      if (x < from && y >= from + DAY) return [[0, DAY]]; // open straight through
    }
    return [];
  }).sort((x, y) => x[0] - y[0]);
}
export function dayLine(live: LiveHours, weekday: number) {
  if (live.closedFor) return 'Closed';
  const s = spansOn(live, weekday);
  return !s.length ? 'Closed' : s.map(([a, b]) => (b - a >= DAY ? 'Open 24 hours' : `${time(a)} to ${time(b)}`)).join(', ');
}
/** One line that says no more than we know. */
export function hoursLine(p: Place, live?: LiveHours | null, weekday?: number) {
  const source = hoursSource(p, live);
  if (live) {
    if (live.closedFor === 'good') return 'Permanently closed';
    if (live.closedFor === 'now') return 'Temporarily closed';
    if (live.always) return 'Open 24 hours';
    return weekday === undefined ? 'Hours for each day below' : dayLine(live, weekday);
  }
  if (source === 'unknown') return 'We don’t know the hours';
  if (p.path) return 'Best in daylight';
  const shut = weekday !== undefined && p.closedDays.includes(weekday), sure = source === 'listed';
  if (shut) return sure ? `Listed as closed on ${DAY_NAMES[weekday]}s` : `Often closed on ${DAY_NAMES[weekday]}s`;
  if (allDay(p)) return sure ? 'Listed as always open' : 'Usually always open';
  return `${sure ? 'Listed as' : 'Usually'} ${time(p.open)} to ${time(p.close)}`;
}
function inside(p: Place, at: Moment) {
  // Past midnight still counts as the evening before.
  const before = (at.weekday + 6) % 7;
  return (!p.closedDays.includes(at.weekday) && at.minutes >= p.open && at.minutes < p.close) || (!p.closedDays.includes(before) && at.minutes + DAY < p.close);
}
export const tidy = (at: Moment): Moment => { const over = Math.floor(at.minutes / DAY); return { weekday: (((at.weekday + over) % 7) + 7) % 7, minutes: at.minutes - over * DAY }; };
export function openState(p: Place, when: Moment, live?: LiveHours | null): OpenState {
  const at = tidy(when), source = hoursSource(p, live);
  if (live) {
    if (live.closedFor) return 'closed';
    const m = at.weekday * DAY + at.minutes;
    return live.always || live.spans.some(([a, b]) => (m >= a && m < b) || m + WEEK < b) ? 'open' : 'closed';
  }
  if (source === 'unknown') return 'unknown';
  // Listed hours can be stale, so even those are only likely.
  return inside(p, at) ? 'likely open' : 'likely closed';
}
/** The moment on this device's clock. Only right for places in the same time zone. */
export const deviceNow = (d = new Date()): Moment => ({ weekday: d.getDay(), minutes: d.getHours() * 60 + d.getMinutes() });
/** The moment at a place, from Google's offset. */
export function nowAt(offset: number, d = new Date()): Moment { const x = new Date(d.getTime() + offset * 60000); return { weekday: x.getUTCDay(), minutes: x.getUTCHours() * 60 + x.getUTCMinutes() }; }

const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const point = (v: unknown): number | null => {
  const x = v as { day?: unknown; hour?: unknown; minute?: unknown } | null;
  // Google leaves out a zero hour or minute.
  const h = x?.hour ?? 0, m = x?.minute ?? 0, d = x?.day ?? 0;
  return x && typeof x === 'object' && whole(d, 0, 6) && whole(h, 0, 24) && whole(m, 0, 59) ? d * DAY + h * 60 + m : null;
};
/** Reads what the server function sends back. Anything odd means no live hours, never wrong ones. */
export function parseLive(raw: unknown): LiveHours | null {
  const r = raw as { periods?: unknown; thisWeek?: unknown; utcOffsetMinutes?: unknown; businessStatus?: unknown; url?: unknown } | null;
  if (!r || typeof r !== 'object') return null;
  const status = r.businessStatus, closedFor = status === 'CLOSED_PERMANENTLY' ? 'good' : status === 'CLOSED_TEMPORARILY' ? 'now' : null;
  const base = { thisWeek: r.thisWeek === true, offset: whole(r.utcOffsetMinutes, -900, 900) ? r.utcOffsetMinutes : null, closedFor, url: typeof r.url === 'string' && /^https:\/\/(maps|www)\.google\.com\//.test(r.url) ? r.url : '' } as const;
  if (closedFor) return { ...base, spans: [], always: false };
  if (!Array.isArray(r.periods) || !r.periods.length || r.periods.length > 60) return null;
  const spans: [number, number][] = [];
  for (const p of r.periods as { open?: unknown; close?: unknown }[]) {
    const a = point(p?.open);
    if (a === null) return null;
    if (p.close === undefined || p.close === null) return { ...base, spans: [], always: true }; // Google's way of saying it never shuts
    let b = point(p.close);
    if (b === null) return null;
    if (b <= a) b += WEEK;
    if (b - a >= WEEK - 1) return { ...base, spans: [], always: true };
    spans.push([a, b]);
  }
  return { ...base, spans: spans.sort((x, y) => x[0] - y[0]), always: false };
}
