/**
 * Today's opening hours for one place, from Google Places API (New). The key stays on the server: see index.ts.
 * Nothing Google sends is stored or logged, here or in the app: it is passed straight through, and only what the app shows.
 */
type Ask = { name: string; lat: number; lng: number };
type Found = { displayName?: { text?: string }; location?: { latitude?: number; longitude?: number }; businessStatus?: string; utcOffsetMinutes?: number; googleMapsUri?: string; currentOpeningHours?: { periods?: unknown[] }; regularOpeningHours?: { periods?: unknown[] } };
const FIELDS = ['displayName', 'location', 'businessStatus', 'utcOffsetMinutes', 'googleMapsUri', 'currentOpeningHours.periods', 'regularOpeningHours.periods'].map((f) => `places.${f}`).join();
const NEAR_METERS = 250;

/** The app says which of our places it means. Name and position come from our own list, so nobody can search for anything else. */
export function readAsk(x: unknown): string | null {
  const { placeId } = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  return typeof placeId === 'string' && placeId.trim() && placeId.length <= 200 ? placeId : null;
}
export type Env = {
  key?: string; origins: string[];
  /** Whether whoever sent this may use the look-ups. */ who(token: string): Promise<'ok' | 'signed-out' | 'not-listed'>;
  /** Counts the request against the day's shared limit first, then says what to ask for. */ start(placeId: string): Promise<{ skip: 'missing' | 'limit' } | (Ask & { skip?: undefined })>;
};
const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['the', 'of', 'and', 'at', 'a'].includes(w));
const meters = (a: Ask, lat: number, lng: number) => Math.hypot((lat - a.lat) * 111320, (lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
/** Wrong hours are worse than none, so the answer has to be close by and share most of the name. */
export function sameplace(ask: Ask, list: Found[]) {
  const mine = words(ask.name);
  return list.find((p) => {
    const lat = p.location?.latitude, lng = p.location?.longitude, theirs = words(p.displayName?.text ?? '');
    if (lat === undefined || lng === undefined || meters(ask, lat, lng) > NEAR_METERS || !theirs.length || !mine.length) return false;
    return mine.filter((w) => theirs.includes(w)).length / Math.min(mine.length, theirs.length) >= 0.6;
  });
}
export function trim(p: Found) {
  const now = p.currentOpeningHours?.periods;
  return { periods: now ?? p.regularOpeningHours?.periods ?? null, thisWeek: !!now, businessStatus: p.businessStatus ?? null, utcOffsetMinutes: p.utcOffsetMinutes ?? null, url: p.googleMapsUri ?? '' };
}

const recent = new Map<string, number[]>();
function tooMany(who: string, now = Date.now()) {
  const mine = (recent.get(who) ?? []).filter((t) => now - t < 60_000);
  if (recent.size > 5000) recent.clear();
  recent.set(who, [...mine, now]);
  return mine.length >= 30;
}
export async function handle(req: Request, env: Env, call: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('origin') ?? '', ok = !origin || env.origins.includes(origin);
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(origin && ok && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST' }) };
  const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (!ok) return say(403, { error: 'origin' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return say(405, { error: 'method' });
  if (!env.key) return say(503, { error: 'not set up' });
  try {
    const who = await env.who((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (who !== 'ok') return say(who === 'signed-out' ? 401 : 403, { error: who });
  } catch { return say(502, { error: 'sign-in check' }); }
  if (tooMany(req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown')) return say(429, { error: 'slow down' });
  const text = await req.text();
  let placeId: string | null = null;
  try { placeId = text.length <= 1000 ? readAsk(JSON.parse(text)) : null; } catch { /* not JSON */ }
  if (!placeId) return say(400, { error: 'placeId is needed' });
  try {
    const ask = await env.start(placeId);
    if (ask.skip) return ask.skip === 'limit' ? say(429, { error: 'limit' }) : say(404, { error: 'no match' });
    const r = await call('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.key, 'X-Goog-FieldMask': FIELDS }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ textQuery: ask.name, pageSize: 3, locationBias: { circle: { center: { latitude: ask.lat, longitude: ask.lng }, radius: NEAR_METERS } } }),
    });
    if (!r.ok) return say(502, { error: 'google' });
    const found = sameplace(ask, ((await r.json()) as { places?: Found[] }).places ?? []);
    return found ? say(200, trim(found)) : say(404, { error: 'no match' });
  } catch { return say(502, { error: 'google' }); }
}
