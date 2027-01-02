/**
 * Concerts and shows near one city on one date, from Ticketmaster's Discovery API. Runs in Supabase (index.ts), on your computer
 * (scripts/local-supabase.mjs) and in tests, so everything from outside comes in through `Deps`. Ticketmaster is told the middle of
 * the city and the date, never who is asking or where they are.
 */
export type Show = { name: string; /** In the venue's own time: "2027-01-16". */ date: string; /** "19:30" */ time: string; kind: 'concert' | 'show'; venue: string; city: string; state?: string; lat?: number; lng?: number; /** Its page on Ticketmaster. */ url?: string };
export type Listed = { status: 'ok'; shows: Show[] } | { status: 'missing' | 'limit' | 'off' };
type Start = { skip: 'missing' | 'limit' } | { skip?: undefined; shows: Show[] } | { skip?: undefined; shows?: undefined; lat: number; lng: number; /** From the middle to the furthest neighborhood. */ km: number };
export type Deps = {
  key?: string; fetch: typeof fetch;
  /** A recent answer if there is one. If not, counts the request against the day's shared limit, then says where to ask about. */ start(city: string, day: string): Promise<Start>;
  /** Keeps an answer for a few hours, so a busy city is one request and not one for each person. */ remember(city: string, day: string, shows: Show[]): Promise<void>;
};
type Event = {
  name?: string; url?: string; test?: boolean; classifications?: { primary?: boolean; segment?: { id?: string } }[];
  dates?: { start?: { localDate?: string; localTime?: string; dateTBA?: boolean; dateTBD?: boolean; timeTBA?: boolean; noSpecificTime?: boolean }; status?: { code?: string } };
  _embedded?: { venues?: { name?: string; city?: { name?: string }; state?: { stateCode?: string }; location?: { latitude?: string; longitude?: string } }[] };
};
const API = 'https://app.ticketmaster.com/discovery/v2/events.json';
const MUSIC = 'KZFzniwnSyZfZ7v7nJ', ARTS = 'KZFzniwnSyZfZ7v7na';
/** Listed beside the real thing, but not something to go and see. */
const EXTRA = /\bparking\b|\bvip (package|upgrade|experience)|\bpremium seat|\bsuite (rental|reservation)|\badd-?ons?\b|\bshuttle\b|\bgift card|\bnot a concert ticket/i;

export function readAsk(x: unknown): { city: string; day: string } | null {
  const { city, day } = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  if (typeof city !== 'string' || !/^[a-z0-9-]{2,60}$/.test(city) || typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const at = Date.parse(`${day}T00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === day ? { city, day } : null;
}
/** Ticketmaster takes a place on the map as a geohash. Six letters is within about a kilometer, plenty for a city. */
export function geohash(lat: number, lng: number, size = 6) {
  const box = [[-180, 180], [-90, 90]], at = [lng, lat];
  let out = '', n = 0;
  for (let i = 0; i < size * 5; i++) {
    const b = box[i % 2], mid = (b[0] + b[1]) / 2, up = at[i % 2] >= mid;
    b[up ? 0 : 1] = mid; n = n * 2 + Number(up);
    if (i % 5 === 4) { out += '0123456789bcdefghjkmnpqrstuvwxyz'[n]; n = 0; }
  }
  return out;
}
export function toShow(e: Event): Show | null {
  const s = e.dates?.start, v = e._embedded?.venues?.[0], code = e.dates?.status?.code, lat = Number(v?.location?.latitude ?? NaN), lng = Number(v?.location?.longitude ?? NaN);
  const segment = (e.classifications?.find((c) => c.primary) ?? e.classifications?.[0])?.segment?.id;
  // Only what's certain: a real date and start time, tickets on sale, and a concert or a show.
  if (!e.name || e.test || EXTRA.test(e.name) || !v?.name || !s?.localDate || !/^\d\d:\d\d/.test(s.localTime ?? '') || s.dateTBA || s.dateTBD || s.timeTBA || s.noSpecificTime || (code !== 'onsale' && code !== 'rescheduled') || (segment !== MUSIC && segment !== ARTS)) return null;
  return {
    name: e.name.replace(/\s+/g, ' ').trim().slice(0, 120), date: s.localDate, time: s.localTime!.slice(0, 5), kind: segment === MUSIC ? 'concert' : 'show', venue: v.name.slice(0, 120), city: v.city?.name ?? '', state: v.state?.stateCode,
    ...(Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat, lng } : {}), ...(/^https:\/\//.test(e.url ?? '') && { url: e.url }),
  };
}
export async function listed(city: string, day: string, d: Deps): Promise<Listed> {
  if (!d.key) return { status: 'off' };
  const at = await d.start(city, day);
  if (at.skip) return { status: at.skip };
  if (at.shows) return { status: 'ok', shows: at.shows };
  // One request, best known first. 200 is the most it gives at once, so the biggest nights in New York lose only the smallest shows.
  const ask = new URLSearchParams({
    apikey: d.key, geoPoint: geohash(at.lat, at.lng), radius: String(Math.ceil(Math.min(90, Math.max(10, at.km + 4)))), unit: 'km', segmentId: `${MUSIC},${ARTS}`,
    localStartDateTime: `${day}T00:00:00,${day}T23:59:59`, size: '200', sort: 'relevance,desc', locale: '*',
  });
  const r = await d.fetch(`${API}?${ask}`, { signal: AbortSignal.timeout(6000) });
  if (r.status === 429) return { status: 'limit' };
  if (!r.ok) throw new Error(`Ticketmaster said ${r.status}`); // never the address: the key is in it
  const shows = (((await r.json()) as { _embedded?: { events?: Event[] } })._embedded?.events ?? []).flatMap((e) => toShow(e) ?? []).filter((s) => s.date === day);
  await d.remember(city, day, shows);
  return { status: 'ok', shows };
}
/** Ticketmaster gives a free key 5,000 requests a day. This stays well under it. */
export const dailyLimit = (set?: string) => { const n = Number(set ?? ''); return set?.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 1000; };
