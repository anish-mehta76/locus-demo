// A small stand-in for Supabase, for trying accounts on this computer with nothing to sign up for or pay for.
// It runs the real migrations in a real Postgres (PGlite) and answers the few requests the app makes.
//   npm run demo         database + app at http://localhost:8082
//   npm run demo:reset   the same, starting with an empty database
// LOCAL_DB_PORT, APP_PORT and LOCAL_DB_DIR (the database's folder) let two run side by side.
// For testing only: it listens on this computer alone and doesn't check email addresses.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseEnv } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { dailyLimit as eventsLimit, listed, readAsk } from '../supabase/functions/events/events.ts';
import { dailyLimit, details } from '../supabase/functions/google-details/details.ts';

const root = new URL('..', import.meta.url).pathname, dir = process.env.LOCAL_DB_DIR ?? `${root}.local-db`, PORT = Number(process.env.LOCAL_DB_PORT ?? 54321), APP_PORT = process.env.APP_PORT ?? '8082';
if (process.argv.includes('--reset')) rmSync(dir, { recursive: true, force: true });

const db = await PGlite.create(process.argv.includes('--memory') ? undefined : dir);
const has = async (t) => (await db.query('select to_regclass($1) as t', [t])).rows[0].t !== null;
if (!(await has('auth.secret'))) {
  console.log('Setting up the local database. This happens once.');
  await db.exec(`
    create role anon; create role authenticated; create schema auth; grant usage on schema public, auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text unique not null, password text not null);
    create table auth.secret (key text not null);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;`);
  await db.query('insert into auth.secret values ($1)', [randomBytes(32).toString('hex')]);
}
if (!(await db.query(`select 1 from pg_roles where rolname = 'service_role'`)).rows.length) await db.exec('create role service_role; grant usage on schema public to service_role');
// Like Supabase, run only the migrations this database hasn't had. Load places again when the map data changes.
if (!(await has('auth.applied'))) {
  await db.exec('create table auth.applied (name text primary key)');
  if (await has('public.users')) await db.exec(`insert into auth.applied values ('0001_init.sql'), ('0002_accounts.sql')`); // made before this list was kept
}
const applied = new Set((await db.query('select name from auth.applied')).rows.map((r) => r.name));
for (const f of readdirSync(`${root}supabase/migrations`).sort()) if (!applied.has(f)) await db.transaction(async (tx) => { await tx.exec(readFileSync(`${root}supabase/migrations/${f}`, 'utf8')); await tx.query('insert into auth.applied values ($1)', [f]); });
const data = createHash('sha256');
for (const f of readdirSync(`${root}public/data`).sort()) if (f === 'index.json' || /^[A-Z]{2}\.json$/.test(f)) data.update(readFileSync(`${root}public/data/${f}`));
const version = `places ${data.digest('hex')}`;
if (!applied.has(version)) {
  console.log('Loading places. This takes a few seconds.');
  execFileSync('node', [`${root}scripts/make-seed.mjs`], { stdio: 'inherit' });
  await db.exec(readFileSync(`${root}supabase/seed.sql`, 'utf8'));
  await db.query('insert into auth.applied values ($1)', [version]);
}
const secret = (await db.query('select key from auth.secret')).rows[0].key;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (s) => createHmac('sha256', secret).update(s).digest('base64url');
const token = (sub, kind, seconds) => { const s = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, kind, role: 'authenticated', jti: randomUUID(), exp: Math.floor(Date.now() / 1000) + seconds })}`; return `${s}.${sign(s)}`; };
function read(t = '', kind) {
  const [h, p, s] = t.split('.');
  if (!s || s !== sign(`${h}.${p}`)) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url'));
  return c.kind === kind && c.exp > Date.now() / 1000 ? c.sub : null;
}
const hash = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
const matches = (pw, saved) => timingSafeEqual(Buffer.from(hash(pw, saved.split(':')[0])), Buffer.from(saved));
const userJson = (u) => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
const session = (u) => ({ access_token: token(u.id, 'access', 3600), refresh_token: token(u.id, 'refresh', 60 * 86400), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: userJson(u) });
const byId = async (id) => (id ? (await db.query('select * from auth.users where id = $1', [id])).rows[0] : undefined);
const fail = (status, code, msg) => Object.assign(new Error(msg), { status, code });

// Live Google details. With a key in supabase/functions/.env this asks Google for real, under the same daily limit. Without one it makes something up and says so.
const env = existsSync(`${root}supabase/functions/.env`) ? parseEnv(readFileSync(`${root}supabase/functions/.env`, 'utf8')) : {};
const asServer = (sql, args) => db.transaction(async (tx) => { await tx.exec('set local role service_role'); return (await tx.query(sql, args)).rows[0]?.out; });
let asking;
const pretend = async (url, init) => {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], week = days.map((d, i) => `${d}: ${i === 0 ? 'Closed' : '11:00 AM – 10:00 PM'}`);
  const g = { id: `made-up-${asking.id}`, displayName: { text: asking.p.name }, location: { latitude: asking.p.lat, longitude: asking.p.lng }, rating: 4.4, userRatingCount: 1234, utcOffsetMinutes: -300, currentOpeningHours: { openNow: true, weekdayDescriptions: week } };
  return Response.json(init.method === 'POST' ? { places: [g] } : g);
};
async function google(placeId) {
  const max = dailyLimit(env.GOOGLE_DAILY_LIMIT), real = env.GOOGLE_PLACES_KEY;
  const answer = await details(placeId, {
    key: real || 'made-up', fetch: real ? fetch : pretend,
    start: async (id) => { const p = await asServer('select google_start($1, $2) as out', [id, max]); asking = { id, p }; if (p.googleId?.startsWith('made-up-') && real) p.googleId = null; return p; },
    remember: async (id, found) => { await asServer('select google_remember($1, $2) as out', [id, found]); },
  });
  return real ? answer : { ...answer, sample: true };
}

// Concerts and shows. With a Ticketmaster key in supabase/functions/.env this asks for real. Without one it makes a few up at real venues, and every name says so.
const ACTS = [['Sample concert: The Paper Lanterns', 'KZFzniwnSyZfZ7v7nJ', '20:00:00'], ['Sample show: A Night at the Lighthouse', 'KZFzniwnSyZfZ7v7na', '19:30:00'], ['Sample concert: Juniper and the Tides', 'KZFzniwnSyZfZ7v7nJ', '19:00:00'], ['Sample show: The Late Laughs', 'KZFzniwnSyZfZ7v7na', '21:00:00'], ['Sample concert: Cello at Lunchtime', 'KZFzniwnSyZfZ7v7nJ', '13:00:00']];
async function events({ city, day }) {
  const real = env.TICKETMASTER_KEY, max = eventsLimit(env.EVENTS_DAILY_LIMIT);
  const madeUp = async () => {
    const { rows } = await db.query(`select p.name, p.kind, p.lat, p.lng, c.name as city, c.state from places p join neighborhoods h on h.id = p.neighborhood_id join cities c on c.id = h.city_id where c.id = $1 and p.kind in ('music', 'theater', 'comedy') order by md5(p.id || $2)`, [city, day]), music = rows.filter((x) => x.kind === 'music'), stage = rows.filter((x) => x.kind !== 'music');
    return Response.json({ _embedded: { events: ACTS.flatMap(([name, segment, localTime]) => {
      const v = (name.includes('concert') ? music : stage).shift();
      return v ? [{ name, dates: { start: { localDate: day, localTime }, status: { code: 'onsale' } }, classifications: [{ primary: true, segment: { id: segment } }], _embedded: { venues: [{ name: v.name, city: { name: v.city }, state: { stateCode: v.state }, location: { latitude: String(v.lat), longitude: String(v.lng) } }] } }] : [];
    }) } });
  };
  const answer = await listed(city, day, {
    key: real || 'made-up', fetch: real ? fetch : madeUp, start: (c, d) => asServer('select events_start($1, $2, $3) as out', [c, d, max]),
    remember: async (c, d, shows) => { if (real) await asServer('select events_remember($1, $2, $3) as out', [c, d, JSON.stringify(shows)]); }, // made-up ones are never kept, so adding a key shows real ones at once
  });
  return real ? answer : { ...answer, sample: true };
}

// What the app may call and with which arguments, read from the database itself. Row and function rules still decide the rest.
const RPC = Object.fromEntries((await db.query(`select p.proname, p.proretset as many, coalesce(p.proargnames[1:p.pronargs], '{}') as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')`)).rows.map((r) => [r.proname, r]));
async function route(req, url, body) {
  const bearer = (req.headers.authorization ?? '').replace('Bearer ', ''), path = url.pathname;
  if (path === '/auth/v1/signup') {
    if ((body.password ?? '').length < 6) throw fail(422, 'weak_password', 'Password should be at least 6 characters.');
    const u = { id: randomUUID(), email: body.email.trim().toLowerCase() };
    const made = await db.query('insert into auth.users values ($1, $2, $3) on conflict (email) do nothing returning id', [u.id, u.email, hash(body.password)]);
    if (!made.rows.length) throw fail(422, 'user_already_exists', 'User already registered');
    return session(u);
  }
  if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
    const u = (await db.query('select * from auth.users where email = $1', [body.email.trim().toLowerCase()])).rows[0];
    if (!u || !matches(body.password, u.password)) throw fail(400, 'invalid_credentials', 'Invalid login credentials');
    return session(u);
  }
  if (path === '/auth/v1/token') { const u = await byId(read(body.refresh_token, 'refresh')); if (!u) throw fail(400, 'refresh_token_not_found', 'Invalid Refresh Token'); return session(u); }
  if (path === '/auth/v1/recover') { // no email here: the link is printed instead
    const u = (await db.query('select * from auth.users where email = $1', [body.email.trim().toLowerCase()])).rows[0];
    if (u) { const s = session(u); console.log(`Reset link for ${u.email}: ${url.searchParams.get('redirect_to')}#access_token=${s.access_token}&expires_in=3600&refresh_token=${s.refresh_token}&token_type=bearer&type=recovery`); }
    return {};
  }
  if (path === '/auth/v1/logout') return null;
  const uid = read(bearer, 'access'), u = await byId(uid); // like Supabase, a sign-in outlives a deleted account until it expires
  if (path === '/auth/v1/user') { if (!u && uid) throw fail(403, 'user_not_found', 'User from sub claim in JWT does not exist'); if (!u) throw fail(401, 'bad_jwt', 'Not signed in');
    if (req.method === 'PUT' && body.password) {
      if (body.password.length < 6) throw fail(422, 'weak_password', 'Password should be at least 6 characters.');
      if (matches(body.password, u.password)) throw fail(422, 'same_password', 'New password should be different from the old password.');
      await db.query('update auth.users set password = $2 where id = $1', [u.id, hash(body.password)]);
    }
    return userJson(u);
  }
  if (path === '/functions/v1/google-details') {
    if (!u) throw fail(401, 'signed-out', 'Not signed in');
    if (typeof body.placeId !== 'string') throw fail(400, 'bad-request', 'Which place?');
    return google(body.placeId).catch((e) => { console.error(e.message); throw fail(502, 'failed', 'Google did not answer'); });
  }
  if (path === '/functions/v1/events') {
    if (!u) throw fail(401, 'signed-out', 'Not signed in');
    const ask = readAsk(body);
    if (!ask) throw fail(400, 'bad-request', 'Which city and date?');
    return events(ask).catch((e) => { console.error(e.message); throw fail(502, 'failed', 'Ticketmaster did not answer'); });
  }
  const fn = path.replace('/rest/v1/rpc/', '');
  if (!Object.hasOwn(RPC, fn)) throw fail(404, 'PGRST202', `No function ${fn}`);
  const { args, many } = RPC[fn];
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    const r = await tx.query(`select to_jsonb(x) as out from ${fn}(${args.map((a, i) => `${a} => $${i + 1}`).join(', ')}) x`, args.map((a) => body[a]));
    return many ? r.rows.map((x) => x.out) : r.rows[0]?.out ?? null; // a list for functions that return rows, as Supabase does
  });
}
createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', `http://localhost:${APP_PORT}`);
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const send = (status, o) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    send(200, await route(req, new URL(req.url, 'http://x'), raw ? JSON.parse(raw) : {}));
  } catch (e) {
    const status = e.status ?? (e.code === 'PT409' ? 409 : e.code === '42501' ? 401 : 400);
    send(status, { code: e.code, error_code: e.code, message: e.message, msg: e.message });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Local database ready at http://localhost:${PORT}`));

if (process.argv.includes('--app')) {
  const app = spawn('npx', ['expo', 'start', '--web', '--port', APP_PORT], { cwd: root, stdio: 'inherit', env: { EXPO_PUBLIC_EVENTS: 'on', ...process.env, EXPO_PUBLIC_SUPABASE_URL: `http://localhost:${PORT}`, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-demo' } });
  const stop = async () => { app.kill(); await db.close(); process.exit(); };
  app.on('exit', stop); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
