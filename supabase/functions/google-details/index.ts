// Runs in Supabase, so the Google key never reaches the app. Deploy: npx supabase functions deploy google-details
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { dailyLimit, details, mayAsk } from './details.ts';

const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
const db = createClient(Deno.env.get('SUPABASE_URL')!, keys.default ?? Object.values(keys)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'content-type': 'application/json', 'cache-control': 'no-store' } });
async function run(fn: string, args: object) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    // Members only, so strangers can't use up the day's requests. The key the app carries isn't enough on its own.
    const { data } = await db.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (!data.user) return reply(401, { status: 'signed-out' });
    // Only the people listed, and nobody when the list is empty: the website is public and the free look-ups aren't.
    if (!mayAsk(Deno.env.get('GOOGLE_TESTERS'), data.user.id)) return reply(200, { status: 'off' });
    const { placeId } = await req.json().catch(() => ({}));
    if (typeof placeId !== 'string' || placeId.length > 200) return reply(400, { status: 'bad-request' });
    const max = dailyLimit(Deno.env.get('GOOGLE_DAILY_LIMIT'));
    return reply(200, await details(placeId, {
      key: Deno.env.get('GOOGLE_PLACES_KEY'), fetch,
      start: (place) => run('google_start', { place, max_per_day: max }), remember: (place, found) => run('google_remember', { place, found }),
    }));
  } catch (e) {
    console.error(e); // for the function's log; the app only hears that it didn't work
    return reply(502, { status: 'failed' });
  }
});
