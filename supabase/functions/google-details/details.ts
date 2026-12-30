/**
 * Asks Google about one place. Runs in Supabase (index.ts), on your computer (scripts/local-supabase.mjs) and in tests,
 * so everything from outside comes in through `Deps`. One tap is always one request to Google, and nothing it says is stored except its id.
 */
export type Live =
  | { status: 'ok'; name: string; rating?: number; ratings?: number; openNow?: boolean; closed?: 'for now' | 'for good'; today?: string; week: string[]; url?: string }
  | { status: 'missing' | 'limit' | 'off' };
type Start = { skip: 'missing' | 'limit' } | { skip?: undefined; name: string; address: string | null; city: string; state: string; lat: number; lng: number; googleId: string | null };
export type Deps = {
  key?: string; fetch: typeof fetch; now?: () => number;
  start(placeId: string): Promise<Start>;
  remember(placeId: string, googleId: string | null): Promise<void>;
};
type GooglePlace = {
  id: string; displayName?: { text: string }; location?: { latitude: number; longitude: number }; rating?: number; userRatingCount?: number; businessStatus?: string; googleMapsUri?: string; utcOffsetMinutes?: number;
  currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] }; regularOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
};
// Asking for reviews or photos would cost more, and the free key doesn't include them.
const FIELDS = ['id', 'displayName', 'location', 'rating', 'userRatingCount', 'businessStatus', 'googleMapsUri', 'utcOffsetMinutes', 'currentOpeningHours', 'regularOpeningHours'];
const API = 'https://places.googleapis.com/v1/places';

const PLAIN = new Set(['the', 'and', 'of', 'at', 'in', 'restaurant', 'cafe', 'bar', 'park', 'shop', 'store', 'museum', 'nyc', 'new', 'york']);
// "No.1" and "No. 1" are the same
const words = (s: string) => s.replace(/\.(?=\d)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f’'.]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** The same place, not just something nearby: close enough, with a name that agrees. */
export function matches(ours: { name: string; lat: number; lng: number }, g: GooglePlace) {
  if (!g.location || !g.displayName) return false;
  const x = (g.location.longitude - ours.lng) * Math.cos((ours.lat * Math.PI) / 180), meters = Math.hypot(g.location.latitude - ours.lat, x) * 111_320;
  const a = words(ours.name), b = words(g.displayName.text), telling = a.filter((w) => !PLAIN.has(w)), [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length && short.some((w) => !PLAIN.has(w)) && short.every((w) => long.includes(w))) return meters < 600;
  if (a.join('') === b.join('')) return meters < 600;
  return telling.length > 0 && telling.filter((w) => b.includes(w)).length / telling.length > 0.5 && meters < 200;
}
export function toLive(g: GooglePlace, now: number): Live {
  const week = g.currentOpeningHours?.weekdayDescriptions ?? g.regularOpeningHours?.weekdayDescriptions ?? [];
  const day = g.utcOffsetMinutes === undefined ? null : (new Date(now + g.utcOffsetMinutes * 60_000).getUTCDay() + 6) % 7; // Google's week starts on Monday
  return {
    status: 'ok', name: g.displayName?.text ?? '', rating: g.rating, ratings: g.userRatingCount, url: g.googleMapsUri, week,
    openNow: g.currentOpeningHours?.openNow ?? g.regularOpeningHours?.openNow, today: day === null ? undefined : week[day],
    closed: g.businessStatus === 'CLOSED_PERMANENTLY' ? 'for good' : g.businessStatus === 'CLOSED_TEMPORARILY' ? 'for now' : undefined,
  };
}
export async function details(placeId: string, d: Deps): Promise<Live> {
  if (!d.key) return { status: 'off' };
  const p = await d.start(placeId), now = d.now ?? Date.now;
  if (p.skip) return { status: p.skip };
  const headers = (mask: string) => ({ 'content-type': 'application/json', 'x-goog-api-key': d.key!, 'x-goog-fieldmask': mask });
  const r = p.googleId
    ? await d.fetch(`${API}/${encodeURIComponent(p.googleId)}`, { headers: headers(FIELDS.join()) })
    : await d.fetch(`${API}:searchText`, {
      method: 'POST', headers: headers(FIELDS.map((f) => `places.${f}`).join()),
      body: JSON.stringify({ textQuery: [p.name, p.address, p.city, p.state].filter(Boolean).join(', '), pageSize: 3, locationBias: { circle: { center: { latitude: p.lat, longitude: p.lng }, radius: 500 } } }),
    });
  if (r.status === 429) return { status: 'limit' };
  if (r.status === 404 && p.googleId) { await d.remember(placeId, null); return { status: 'missing' }; }
  if (!r.ok) throw new Error(`Google said ${r.status}: ${(await r.text()).slice(0, 300)}`);
  if (p.googleId) return toLive(await r.json(), now());
  const found = ((await r.json()).places as GooglePlace[] | undefined)?.find((g) => matches(p, g));
  await d.remember(placeId, found?.id ?? null);
  return found ? toLive(found, now()) : { status: 'missing' };
}
/** 30 a day stays under the 1,000 a month Google gives free on a regular key too. The free Demo Key stops at 100 a day by itself. */
export const dailyLimit = (set?: string) => { const n = Number(set ?? ''); return set?.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 30; };
/** GOOGLE_TESTERS lists the user ids allowed to use the look-ups, separated by commas. */
export const mayAsk = (list: string | undefined, userId: string) => !!userId && (list ?? '').split(',').some((x) => x.trim() === userId);
