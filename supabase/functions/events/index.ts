// Runs in Supabase, so the Ticketmaster key never reaches the app. Deploy: npx supabase functions deploy events --use-api
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { dailyLimit, listed, readAsk } from './events.ts';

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
    // Members only, so strangers can't use up the day's requests. Who it is goes no further than this line.
    const { data } = await db.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (!data.user) return reply(401, { status: 'signed-out' });
    const ask = readAsk(await req.json().catch(() => null));
    if (!ask) return reply(400, { status: 'bad-request' });
    return reply(200, await listed(ask.city, ask.day, {
      key: Deno.env.get('TICKETMASTER_KEY'), fetch,
      start: (city, day) => run('events_start', { city, on_day: day, max_per_day: dailyLimit(Deno.env.get('EVENTS_DAILY_LIMIT')) }),
      remember: (city, day, shows) => run('events_remember', { city, on_day: day, found: shows }),
    }));
  } catch (e) {
    console.error(e); // for the function's log; the app only hears that it didn't work
    return reply(502, { status: 'failed' });
  }
});
