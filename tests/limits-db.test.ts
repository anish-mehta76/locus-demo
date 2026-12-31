import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Synced } from '@/logic/merge';
import type { Entry } from '@/types';
import { database, uid } from './db';

const NEWER = ['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows'], TOO_BIG = /violates check constraint/, TOO_MANY = /too many rows/;
const range = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
/** Text that doesn't shrink when it's stored. */
const noise = (n: number) => { let x = 1, s = ''; while (s.length < n) { x = (x * 48271) % 2147483647; s += x.toString(36); } return s.slice(0, n); };
const place = (i: number) => `new-york-ny~q${i}`, hoods = range(260, (i) => `new-york-ny:a-long-neighborhood-name-${i}`), now = 1798000000000;

const trip = (i: number, more = {}): Synced['trips'][number] => ({
  id: `trip-${i}`, title: `Saturday ${i}`, cityId: 'c', hoodIds: hoods, mode: 'mix', options: { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'walk', scope: 'city', startPoint: { lat: 1.5, lng: 2.5 } }, startName: 'My hotel',
  swipes: Object.fromEntries(range(200, (k) => [place(k), 'like'])), must: range(7, place), later: range(100, place), guide: 'public',
  plan: { stops: range(7, (k) => ({ placeId: place(k), arrive: 600 + k * 90, leave: 660 + k * 90, travelFromPrev: 10 })), areas: hoods, travelTotal: 60, travelToEnd: 0, spend: 40 }, ...more,
});
/** Someone who has used every part of the app for years: thousands of places, and everything they can type filled right up. */
const heavy = (): Synced => {
  const been = range(3000, place), note = noise(1000), line = noise(140);
  return {
    name: 'N'.repeat(40), homeHood: 'c:h', favorites: range(3, place), least: [place(3)], swipes: Object.fromEntries(range(5000, (i) => [place(i), 'like'])), overrides: { food: 80 }, checkins: been, wants: range(2000, (i) => place(i + 3000)),
    ranking: { great: been.slice(0, 1500), fine: been.slice(1500, 2500), no: been.slice(2500) }, tips: Object.fromEntries(been.slice(0, 500).map((id) => [id, line])), privacy: 'friends', trips: range(60, (i) => trip(i)),
    when: Object.fromEntries(range(8000, (i) => [place(i), now + i])), visits: Object.fromEntries(been.map((id) => [id, range(5, (k) => now + k)])), duels: range(5000, (i) => ({ win: place(i), lose: place(i + 1), at: now + i })), overrideAt: { food: now },
    journal: Object.fromEntries(range(1500, (i): [string, Entry] => [`e${i}`, { id: `e${i}`, placeId: place(i), at: now, note, best: range(8, () => 'x'.repeat(40)), people: range(12, () => 'x'.repeat(40)), photos: range(6, () => 'x'.repeat(24)), shared: true }])),
    lists: range(20, (i) => ({ id: `l${i}`, title: 'T'.repeat(60), note: noise(280), placeIds: range(200, place), ranked: true, notes: Object.fromEntries(range(200, (k) => [place(k), line])), at: now })),
    challenges: {}, activity: true, bio: 'Good benches', photo: '', ring: 'lime', banner: 'hills', mostFriends: 6,
  };
};

describe('how much one account can hold', () => {
  let t: Awaited<ReturnType<typeof database>>;
  const run = (sql: string, args: unknown[] = []) => t.as(1, sql, args);
  const count = async (table: string, who = 1) => Number((await t.db.query<{ n: number }>(`select count(*) n from ${table} where user_id = '${uid(who)}'`)).rows[0].n);
  const save = (d: Partial<Synced>, base: number, scores: object = { food: 90 }) => t.as<{ r: number }>(1, 'select save_my_data($1, $2, $3) r', [d, scores, base]).then((r) => r[0].r);
  const small = (): Synced => ({ ...heavy(), swipes: {}, checkins: [], wants: [], ranking: { great: [], fine: [], no: [] }, tips: {}, trips: [], when: {}, visits: {}, duels: [], journal: {}, lists: [] });
  const manyPlaces = (table: string, extra = '', n = 10001, from = 1) => run(`insert into ${table} select auth.uid(), 'new-york-ny~q' || n ${extra} from generate_series(${from}::int, ${from + n - 1}::int) n`);
  const manyTrips = (n: number, called = 'x') => run(`insert into itineraries (user_id, client_id, city_id, title, options) select auth.uid(), $1 || n, 'c', 'T', '{}' from generate_series(1, $2::int) n`, [called, n]);
  const manyTrust = (n: number) => run(`insert into trust_settings select auth.uid(), $1, 'c' || n, 'low' from generate_series(1, $2::int) n`, [uid(2), n]);

  beforeAll(async () => {
    // LIMITS_OFF=1 leaves the limits out, to show that these tests notice.
    t = await database([...NEWER, ...(process.env.LIMITS_OFF ? [] : ['0016_limits'])]);
    await t.db.exec(`insert into places select 'new-york-ny~q' || n, 'c:h', 'Q' || n, 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(0, 20100) n`);
  }, 60000);
  beforeEach(async () => { await t.db.exec(`truncate itineraries, checkins, wants, swipes, home_picks, trust_settings, taste_profiles, history, extras cascade; update users set rev = 0, resets = 0, name = 'A'`); });

  it('takes years of heavy use, again and again', async () => {
    const d = heavy();
    expect(await save(d, 0)).toBe(1); expect(await save(d, 1)).toBe(2);
    expect(await save({ ...d, trips: [trip(999), ...d.trips.slice(1)], checkins: [...d.checkins, place(9000)] }, 2)).toBe(3);
    expect([await count('itineraries'), await count('checkins'), await count('swipes')]).toEqual([60, 3001, 5000]);
  }, 60000);
  it('lets a full account save again, and swap one plan for another', async () => {
    const d = { ...small(), trips: range(500, (i) => trip(i, { hoodIds: [], swipes: {}, later: [] })) };
    await save(d, 0); await save(d, 1); await save({ ...d, trips: [trip(999), ...d.trips.slice(1)] }, 2); expect(await count('itineraries')).toBe(500);
    await expect(save({ ...d, trips: [...d.trips, trip(1000)] }, 3)).rejects.toThrow(TOO_MANY); expect(await count('itineraries')).toBe(500);
  }, 60000);
  it('refuses oversized pieces in a save, and keeps what was there', async () => {
    const d = small(); await save(d, 0);
    const bad: Partial<Synced>[] = [
      { name: 'N'.repeat(101) }, { overrides: { food: noise(9000) as unknown as number } }, { when: { [noise(4100000)]: 1 } }, { journal: { e: { id: 'e', placeId: place(1), at: 1, note: noise(6100000) } } },
      { trips: [trip(1, { title: 'T'.repeat(201) })] }, { trips: [trip(1, { id: 'i'.repeat(201) })] }, { trips: [trip(1, { hoodIds: [noise(49000)] })] }, { trips: [trip(1, { startName: noise(33000) })] },
      { trips: [trip(1, { plan: { ...trip(1).plan, stops: range(51, (k) => ({ placeId: place(k), arrive: 1, leave: 2, travelFromPrev: 0 })) } })] },
    ];
    for (const [i, x] of bad.entries()) await expect(save({ ...d, ...x }, 1), `piece ${i}`).rejects.toThrow(TOO_BIG);
    await expect(save(d, 1, { x: noise(9000) })).rejects.toThrow(TOO_BIG);
    expect(await save(d, 1)).toBe(2);
  }, 60000);
  it('refuses them straight to the table too', async () => {
    await expect(run(`update users set name = repeat('A', 1000000) where id = auth.uid()`)).rejects.toThrow(TOO_BIG);
    for (const [table, n] of [['extras', 6100000], ['history', 4100000]] as const) await expect(run(`insert into ${table} values (auth.uid(), jsonb_build_object('x', repeat('A', ${n})))`), table).rejects.toThrow(TOO_BIG); // it would squash small, and still doesn't get in
    await run(`insert into extras values (auth.uid(), '{}')`); await expect(run(`update extras set details = jsonb_build_object('x', repeat('A', 6100000)) where user_id = auth.uid()`)).rejects.toThrow(TOO_BIG);
    await expect(run(`insert into trust_settings values (auth.uid(), $1, repeat('c', 41), 'low')`, [uid(2)])).rejects.toThrow(TOO_BIG);
  }, 60000);
  it('counts rows, whether they come at once or bit by bit', async () => {
    await expect(manyTrips(501)).rejects.toThrow(TOO_MANY); await manyTrips(500); await expect(manyTrips(1, 'y')).rejects.toThrow(TOO_MANY);
    await expect(manyTrust(20001)).rejects.toThrow(TOO_MANY); await manyTrust(18000);
    for (const [table, extra] of [['checkins', ''], ['wants', ', n'], ['swipes', `, 'like'::swipe`]]) {
      await expect(manyPlaces(table, extra), table).rejects.toThrow(TOO_MANY); await manyPlaces(table, extra, 10000); await expect(manyPlaces(table, extra, 1, 10001), table).rejects.toThrow(TOO_MANY);
    }
    await expect(manyPlaces('home_picks', ', true, n', 101)).rejects.toThrow(TOO_MANY); await manyPlaces('home_picks', ', true, n', 100);
    // One person being full is nobody else's problem.
    await t.as(2, `insert into wants values (auth.uid(), 'c~p1', 1)`); expect(await count('wants', 2)).toBe(1);
  }, 60000);
  it('can still empty a full account', async () => { await manyTrips(500); await run('select reset_my_data()'); expect(await count('itineraries')).toBe(0); });
  it('keeps its helper to itself', async () => { for (const who of [1, null]) await expect(t.as(who, 'select cap_rows()')).rejects.toThrow(/permission denied/); });
});

it('goes in over rows that are already too big, and leaves them working', async () => {
  const { readFileSync } = await import('node:fs'), { db, as } = await database(NEWER);
  await db.exec(`update users set name = repeat('A', 5000) where username = 'user1'; insert into extras select id, jsonb_build_object('x', repeat('A', 6100000)) from users where username = 'user1';
    insert into itineraries (user_id, city_id, title, options) select '${uid(1)}', 'c', repeat('t', 300), '{}' from generate_series(1, 600)`);
  await db.exec(readFileSync(new URL('../supabase/migrations/0016_limits.sql', import.meta.url), 'utf8'));
  expect((await as<{ n: number }>(1, 'select length(name) n from users where id = auth.uid()'))[0].n).toBe(100);
  await as(1, `update users set privacy = 'me' where id = auth.uid()`); await as(1, 'select reset_my_data()');
  expect((await db.query('select 1 from itineraries')).rows).toEqual([]);
}, 60000);
