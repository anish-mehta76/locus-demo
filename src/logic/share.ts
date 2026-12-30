import { BUDGETS, ROUTE, SCOPES } from '@/config/rules';
import { COMPANIES, type Company, type Place } from '@/types';
import { layOut, type DayOptions, type Plan, type Scope, type Stop } from './itinerary';
import { passingStop } from './walks';

/**
 * A whole plan packed into a link, so sharing needs no account and no server. It goes after the # in the address, which
 * browsers keep to themselves. In it: the day's name, city, settings, stops and times, and a first name if someone
 * chooses to add one. Not in it: where the day starts and ends, tastes, swipes, friends or who picked what.
 *
 * Anyone can type anything after a #, so reading one trusts nothing.
 */
export type Shared = { title: string; cityId: string; options: DayOptions; stops: { id: string; arrive: number; leave: number; travel: number; /** Minutes of the walk left after this stop. */ left?: number; meal?: Stop['meal'] }[]; by?: string };
type Sharable = { title: string; cityId: string; options: DayOptions; plan: Plan };

export const MAX_LINK = 3000;
const VERSION = 1, TITLE = 60, NAME = 24, MOST_STOPS = Math.max(20, ROUTE.maxStops);
const BUDGET = Object.keys(BUDGETS) as DayOptions['budget'][], TRAVEL = ['walk', 'transit', 'car'] as const, SCOPE = Object.keys(SCOPES) as Scope[];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// Hermes, browsers and Node don't agree on base64 helpers, so this carries its own.
const pack = (s: string) => {
  const bytes = encodeURIComponent(s).match(/%..|./g)?.map((c) => (c.length > 1 ? parseInt(c.slice(1), 16) : c.charCodeAt(0))) ?? [];
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) { const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0); for (let k = 0; k < Math.min(4, bytes.length - i + 1); k++) out += LETTERS[(n >> (18 - 6 * k)) & 63]; }
  return out;
};
const unpack = (s: string) => {
  let out = '';
  for (let i = 0; i < s.length; i += 4) {
    const part = s.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) n = (n << 6) | (k < part.length ? LETTERS.indexOf(part[k]) : 0);
    for (let k = 0; k < part.length - 1; k++) out += `%${((n >> (16 - 8 * k)) & 255).toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(out);
};
/** One plain line: no control characters, and nothing that can flip or hide text around it. */
export const plain = (s: string, max: number) => [...s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();

export function encodePlan(t: Sharable, by = ''): string {
  const o = t.options, name = plain(by, NAME);
  return pack(JSON.stringify([VERSION, t.cityId, plain(t.title, TITLE), [o.start, o.end, o.weekday, BUDGET.indexOf(o.budget), TRAVEL.indexOf(o.travel), SCOPE.indexOf(o.scope ?? 'near'), o.company ? COMPANIES.indexOf(o.company) : -1, ...(o.surprise ? [1] : [])],
    t.plan.stops.map((s, i) => [s.placeId.split('~')[1], s.arrive, s.leave, i ? s.travelFromPrev : 0, s.meal === 'lunch' ? 1 : s.meal === 'dinner' ? 2 : 0, ...(s.resume ? [s.resume.remaining] : [])]), ...(name ? [name] : [])]));
}
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
/** Null unless every last piece is what it should be. */
export function decodePlan(text: string, knownCity: (id: string) => boolean): Shared | null {
  if (typeof text !== 'string' || !text || text.length > MAX_LINK || !/^[\w-]+$/.test(text)) return null;
  let x: unknown;
  try { x = JSON.parse(unpack(text)); } catch { return null; }
  if (!Array.isArray(x) || x[0] !== VERSION || x.length > 6) return null;
  const [, cityId, title, o, list, by] = x as unknown[];
  if (typeof cityId !== 'string' || !/^[a-z0-9-]{2,60}$/.test(cityId) || !knownCity(cityId) || typeof title !== 'string') return null;
  if (!Array.isArray(o) || o.length < 7 || o.length > 8 || (o.length === 8 && o[7] !== 1) || !int(o[0], 0, 1440) || !int(o[1], o[0] + 60, 2880) || !int(o[2], 0, 6) || !int(o[3], 0, BUDGET.length - 1) || !int(o[4], 0, TRAVEL.length - 1) || !int(o[5], 0, SCOPE.length - 1) || !int(o[6], -1, COMPANIES.length - 1)) return null;
  if (!Array.isArray(list) || !list.length || list.length > MOST_STOPS || (by !== undefined && typeof by !== 'string')) return null;
  const stops: Shared['stops'] = [];
  for (const s of list as unknown[]) {
    if (!Array.isArray(s) || s.length < 5 || s.length > 6) return null;
    const [id, arrive, leave, travel, meal, left] = s as unknown[], before = stops[stops.length - 1];
    if (typeof id !== 'string' || !/^[a-z0-9]{1,8}$/.test(id) || !int(arrive, before?.arrive ?? 0, 2880) || !int(leave, arrive, arrive + 1440) || !int(travel, 0, 1440) || !int(meal, 0, 2) || (left !== undefined && !int(left, 0, 1440))) return null;
    const full = `${cityId}~${id}`;
    if (stops.some((y) => y.id === full)) return null;
    stops.push({ id: full, arrive, leave, travel, left, meal: meal === 1 ? 'lunch' : meal === 2 ? 'dinner' : undefined });
  }
  const from = plain((by as string | undefined) ?? '', NAME);
  return {
    title: plain(title, TITLE) || 'A shared day', cityId, stops, by: from || undefined,
    options: { start: o[0], end: o[1], weekday: o[2], budget: BUDGET[o[3]], travel: TRAVEL[o[4]], scope: SCOPE[o[5]], ...(o[6] >= 0 && { company: COMPANIES[o[6]] as Company }), ...(o[7] === 1 && { surprise: true }) },
  };
}
/** The plan, once its city has loaded. Places that have left the map are dropped, and the times worked out again without them. */
export function rebuild(s: Shared, place: (id: string) => Place | undefined): { plan: Plan | null; missing: number } {
  const found = s.stops.map((x) => ({ x, p: place(x.id) })), here = found.flatMap(({ x, p }) => (p ? [{ x, p }] : []));
  const missing = found.length - here.length, list = here.map((h) => h.p);
  if (!list.length || new Set(list).size !== list.length) return { plan: null, missing };
  const base = layOut(list, s.options);
  if (missing) return { plan: base, missing };
  const stops = here.map(({ x, p }, i): Stop => {
    const pause = x.left !== undefined && i ? passingStop(list[i - 1], p) : null;
    return { placeId: p.id, arrive: x.arrive, leave: x.leave, travelFromPrev: x.travel, meal: x.meal, ...(pause && { resume: { ...pause, remaining: x.left! } }) };
  });
  return { plan: { ...base, stops, travelToEnd: 0, travelTotal: stops.reduce((n, x) => n + x.travelFromPrev + (x.resume?.back ?? 0), 0) }, missing };
}
