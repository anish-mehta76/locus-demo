/**
 * Today's opening hours for one place, from Google Places API (New). The key stays on this server.
 * Nothing Google sends is stored or logged, here or in the app: it is passed straight through, and only what the app shows.
 *
 *   npx supabase secrets set GOOGLE_PLACES_KEY=... ALLOWED_ORIGINS=https://anish-mehta76.github.io
 *   npx supabase functions deploy place-hours --no-verify-jwt
 *
 * Every call costs money past Google's free amount, and the address is public. The limit below is per running copy, so
 * also set a daily quota for the Places API in Google Cloud.
 */
declare const Deno: { env: { get(k: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void } | undefined;

type Ask = { name: string; lat: number; lng: number };
type Found = { displayName?: { text?: string }; location?: { latitude?: number; longitude?: number }; businessStatus?: string; utcOffsetMinutes?: number; googleMapsUri?: string; currentOpeningHours?: { periods?: unknown[] }; regularOpeningHours?: { periods?: unknown[] } };
const FIELDS = ['displayName', 'location', 'businessStatus', 'utcOffsetMinutes', 'googleMapsUri', 'currentOpeningHours.periods', 'regularOpeningHours.periods'].map((f) => `places.${f}`).join();
const NEAR_METERS = 250;

export function readAsk(x: unknown): Ask | null {
  const { name, lat, lng } = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim() || name.length > 120) return null;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  return { name: name.trim(), lat, lng };
}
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
export async function handle(req: Request, env: { key?: string; origins: string[] }, call: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('origin') ?? '', ok = !origin || env.origins.includes(origin);
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(origin && ok && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST' }) };
  const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (!ok) return say(403, { error: 'origin' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return say(405, { error: 'method' });
  if (!env.key) return say(503, { error: 'not set up' });
  if (tooMany(req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown')) return say(429, { error: 'slow down' });
  const text = await req.text();
  let ask: Ask | null = null;
  try { ask = text.length <= 1000 ? readAsk(JSON.parse(text)) : null; } catch { /* not JSON */ }
  if (!ask) return say(400, { error: 'name, lat and lng are needed' });
  try {
    const r = await call('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.key, 'X-Goog-FieldMask': FIELDS }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ textQuery: ask.name, pageSize: 3, locationBias: { circle: { center: { latitude: ask.lat, longitude: ask.lng }, radius: NEAR_METERS } } }),
    });
    if (!r.ok) return say(502, { error: 'google' });
    const found = sameplace(ask, ((await r.json()) as { places?: Found[] }).places ?? []);
    return found ? say(200, trim(found)) : say(404, { error: 'no match' });
  } catch { return say(502, { error: 'google' }); }
}
if (typeof Deno !== 'undefined') {
  const env = Deno.env;
  Deno.serve((r) => handle(r, { key: env.get('GOOGLE_PLACES_KEY'), origins: (env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean) }));
}
