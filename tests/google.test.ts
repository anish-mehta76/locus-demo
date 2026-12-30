/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { onDay } from '../src/logic/google';
import { dailyLimit, details, matches, mayAsk, toLive, type Deps } from '../supabase/functions/google-details/details';

const ours = { name: 'Joe’s Pizza', address: '7 Carmine St', city: 'New York', state: 'NY', lat: 40.7305, lng: -74.0021 };
const at = (text: string, latitude = 40.7305, longitude = -74.0021) => ({ id: 'g1', displayName: { text }, location: { latitude, longitude } });
const WEEK = ['Monday: Closed', 'Tuesday: 9:00 AM – 5:00 PM', 'Wednesday: 1', 'Thursday: 1', 'Friday: 1', 'Saturday: 1', 'Sunday: 1'];

/** A pretend Google that writes down what it was asked. */
function setup(reply: () => Response, start: object = { ...ours, googleId: null }) {
  const asked: { url: string; init: RequestInit }[] = [], kept: (string | null)[] = [];
  const deps: Deps = { key: 'secret-key', now: () => Date.UTC(2026, 11, 29, 3), start: async () => start as never, remember: async (_, id) => { kept.push(id); }, fetch: (async (url: string, init: RequestInit) => { asked.push({ url, init }); return reply(); }) as typeof fetch };
  return { deps, asked, kept };
}
describe('asking Google', () => {
  it('finds a place in one request, with no reviews or photos, and keeps only the id', async () => {
    const { deps, asked, kept } = setup(() => Response.json({ places: [at('Some Other Diner'), { ...at("Joe's Pizza"), rating: 4.5, userRatingCount: 10, utcOffsetMinutes: -300, currentOpeningHours: { openNow: false, weekdayDescriptions: WEEK } }] }));
    expect(await details('p', deps)).toMatchObject({ status: 'ok', name: "Joe's Pizza", rating: 4.5, openNow: false, today: 'Monday: Closed' }); // 10 PM Monday in New York
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe('https://places.googleapis.com/v1/places:searchText');
    const mask = (asked[0].init.headers as Record<string, string>)['x-goog-fieldmask'];
    expect(mask).toContain('places.currentOpeningHours'); expect(mask).not.toMatch(/review|photo|\s|\*/i);
    expect(kept).toEqual(['g1']);
  });
  it('goes straight to a place it already knows', async () => {
    const { deps, asked, kept } = setup(() => Response.json(at('Renamed')), { ...ours, googleId: 'g/1' });
    expect(await details('p', deps)).toMatchObject({ status: 'ok', name: 'Renamed' });
    expect(asked[0].url).toBe('https://places.googleapis.com/v1/places/g%2F1');
    expect(kept).toEqual([]);
  });
  it('doesn’t guess, and forgets an id that Google has dropped', async () => {
    const a = setup(() => Response.json({ places: [at('Some Other Diner')] })), b = setup(() => new Response('', { status: 404 }), { ...ours, googleId: 'old' }), c = setup(() => Response.json({}));
    for (const x of [a, b, c]) { expect(await details('p', x.deps)).toEqual({ status: 'missing' }); expect(x.kept).toEqual([null]); }
  });
  it('sends nothing without a key or once the day is used up', async () => {
    const off = setup(() => Response.json({})), full = setup(() => Response.json({}), { skip: 'limit' });
    expect(await details('p', { ...off.deps, key: undefined })).toEqual({ status: 'off' });
    expect(await details('p', full.deps)).toEqual({ status: 'limit' });
    expect([...off.asked, ...full.asked]).toEqual([]);
    expect(await details('p', setup(() => new Response('', { status: 429 })).deps)).toEqual({ status: 'limit' });
    await expect(details('p', setup(() => new Response('denied', { status: 403 })).deps)).rejects.toThrow('Google said 403');
  });
  it('tells the same place from a neighbor', () => {
    expect(matches(ours, at('Joe’s Pizza of Carmine'))).toBe(true);
    expect(matches(ours, at('Joes Pizza', 40.7334))).toBe(true); // 320 m
    expect(matches(ours, at('Joe’s Pizza', 40.75))).toBe(false); // another branch
    expect(matches(ours, at('Pizza'))).toBe(true);
    expect(matches({ ...ours, name: 'Los Tacos No. 1' }, at('LOS TACOS No.1'))).toBe(true); // as Google really writes it
    expect(matches({ ...ours, name: 'Bar Pitti' }, at('BarPitti'))).toBe(true);
    expect(matches({ ...ours, name: 'The Park' }, at('Washington Square Park'))).toBe(false);
    expect(matches({ ...ours, name: '鼎泰豐' }, at('鼎泰豐'))).toBe(true);
  });
  it('says when somewhere has closed, and keeps the limit safe if it’s mistyped', () => {
    expect(toLive({ ...at('X'), businessStatus: 'CLOSED_PERMANENTLY' }, 0)).toMatchObject({ closed: 'for good', week: [] });
    expect([undefined, '', 'lots', '-5', '0', '90', '12.7'].map(dailyLimit)).toEqual([30, 30, 30, 30, 0, 90, 12]);
  });
});
it('reads the right day from Google’s Monday-first week', () => {
  const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  expect([0, 1, 6].map((d) => onDay(week, d))).toEqual(['Sun', 'Mon', 'Sat']);
  expect(onDay([], 0)).toBeUndefined();
});
it('never reaches our scores, our planner or a page with our map', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  for (const f of ['logic/score.ts', 'logic/ratings.ts', 'logic/itinerary.ts', 'logic/options.ts', 'store/index.ts', 'store/sync.ts', 'app/trip/[id].tsx', 'app/place/[id].tsx', 'app/plan.tsx']) expect(src(f), f).not.toMatch(/data\/live|liveDetails|features\/google/);
  for (const f of ['app/today/[id].tsx', 'app/check/[id].tsx', 'features/google.tsx']) expect(src(f), f).not.toMatch(/city-map|CityMap/);
});
describe('who may ask Google', () => {
  it('is only the people listed, and nobody when the list is empty', () => {
    for (const list of [undefined, '', ' , ']) expect(mayAsk(list, 'a')).toBe(false);
    expect(mayAsk('a, b', 'b')).toBe(true); expect(mayAsk('ab', 'a')).toBe(false); expect(mayAsk('', '')).toBe(false);
  });
});
describe('the daily count', () => {
  let db: PGlite;
  const file = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const as = async <T>(role: string, sql: string) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<{ out: T }>(sql)).rows[0]?.out; });
  const start = (id: string, max = 3) => as<Record<string, unknown>>('service_role', `select google_start('${id}', ${max}) as out`);
  beforeAll(async () => {
    db = await PGlite.create();
    const script = file('supabase/privacy_test.sql').replace(/^\\i (.*)$/gm, (_: string, f: string) => file(f)).replace(/^\\.*$/gm, '');
    await db.exec(script.slice(0, script.indexOf('create function u(')));
    await db.exec(`grant usage on schema public to service_role; insert into cities values ('c', 'New York', 'NY', 1, 0, 0); insert into neighborhoods values ('c:h', 'c', 'H', null, 0, 0);
      insert into places select 'p' || n, 'c:h', 'P' || n, 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 1, 2, n = 9 from generate_series(1, 9) n;`);
  });
  it('stops at the limit, even when requests arrive together', async () => {
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => start(`p${i + 1}`)));
    expect(all.filter((x) => x!.name)).toHaveLength(3);
    expect(all.filter((x) => x!.skip === 'limit')).toHaveLength(5);
    expect((await db.query('select used from google_usage')).rows).toEqual([{ used: 3 }]);
    await db.exec(`update google_usage set day = day - 1`); // the next day
    expect(await start('p1')).toMatchObject({ name: 'P1', city: 'New York', googleId: null });
    expect(await start('p1', 0)).toEqual({ skip: 'limit' });
  });
  it('doesn’t spend a request on demo places, unknown ones, or ones Google didn’t have', async () => {
    const used = async () => (await db.query<{ n: number }>('select sum(used)::int n from google_usage')).rows[0].n, before = await used();
    await as('service_role', `select google_remember('p2', null) as out`);
    for (const id of ['p9', 'nowhere', 'p2']) expect(await start(id, 99)).toEqual({ skip: 'missing' });
    expect(await used()).toBe(before);
    await as('service_role', `select google_remember('p1', 'g1') as out`);
    expect(await start('p1', 99)).toMatchObject({ googleId: 'g1' });
  });
  it('is closed to the app', async () => {
    for (const role of ['anon', 'authenticated']) for (const sql of [`select google_start('p1', 999) as out`, `select google_remember('p1', 'x') as out`, 'select 1 as out from google_ids', 'select 1 as out from google_usage']) await expect(as(role, sql)).rejects.toMatchObject({ code: '42501' });
  });
});
