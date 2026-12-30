// Runs in Supabase, so the Google key never reaches the app. Not deployed or switched on yet. Two rules before it is:
//  - It uses the same key, approved list (GOOGLE_TESTERS) and daily limit as google-details. Keep it that way: the address is public.
//  - Google's terms don't allow its hours on a page with a map that isn't Google's, and our place pages have one. google-details has pages of its own for that reason.
// Deploy: npx supabase secrets set ALLOWED_ORIGINS=https://anish-mehta76.github.io, then npx supabase functions deploy place-hours --use-api
import { createClient } from 'npm:@supabase/supabase-js@2';
import { dailyLimit, mayAsk } from '../google-details/details.ts';
import { handle } from './hours.ts';

const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
const db = createClient(Deno.env.get('SUPABASE_URL')!, keys.default ?? Object.values(keys)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
Deno.serve((req) => handle(req, {
  key: Deno.env.get('GOOGLE_PLACES_KEY'),
  origins: (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  who: async (token) => {
    if (!token) return 'signed-out';
    const { data } = await db.auth.getUser(token);
    return !data.user ? 'signed-out' : mayAsk(Deno.env.get('GOOGLE_TESTERS'), data.user.id) ? 'ok' : 'not-listed';
  },
  start: async (place) => {
    const { data, error } = await db.rpc('google_start', { place, max_per_day: dailyLimit(Deno.env.get('GOOGLE_DAILY_LIMIT')) });
    if (error) throw new Error(error.message);
    return data;
  },
}));
