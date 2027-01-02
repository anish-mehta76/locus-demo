/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cityData, hoodsOf, loadCity } from '@/data';
import { byVenue, canShow, eventWord, gameId, matchShows, priorityGames, type Game } from '@/logic/games';
import { planDay, type DayOptions } from '@/logic/itinerary';
import { summary } from '@/logic/describe';
import { gameCard, gamesAhead } from '@/logic/options';
import { dailyLimit, geohash, listed, readAsk, toShow, type Deps, type Show } from '../supabase/functions/events/events';

const BOS = 'boston-ma', DAY = '2027-01-16', NOW = Date.parse('2027-01-01T12:00Z'), MUSIC = 'KZFzniwnSyZfZ7v7nJ', ARTS = 'KZFzniwnSyZfZ7v7na';
/** The shape in Ticketmaster's own documentation. The names are made up. */
const event = (name: string, venue: string, more: { time?: string; code?: string; segment?: string; start?: object; at?: [number, number] } = {}) => ({
  name, type: 'event', id: 'x', test: false, url: 'https://www.ticketmaster.com/event/x', images: [{ url: 'https://s1.ticketm.net/x.jpg' }],
  dates: { start: { localDate: DAY, localTime: more.time ?? '19:30:00', dateTime: '2027-01-17T00:30:00Z', dateTBD: false, dateTBA: false, timeTBA: false, noSpecificTime: false, ...more.start }, timezone: 'America/New_York', status: { code: more.code ?? 'onsale' } },
  classifications: [{ primary: true, segment: { id: more.segment ?? MUSIC, name: 'Music' } }],
  _embedded: { venues: [{ name: venue, city: { name: 'Boston' }, state: { name: 'Massachusetts', stateCode: 'MA' }, location: { longitude: String(more.at?.[1] ?? -71.0621), latitude: String(more.at?.[0] ?? 42.3662) } }] },
});
beforeAll(async () => { vi.spyOn(Date, 'now').mockReturnValue(NOW); await loadCity(BOS); });

describe('asking Ticketmaster', () => {
  const setup = (reply: () => Response, start: object = { lat: 42.36, lng: -71.06, km: 9 }) => {
    const asked: URL[] = [], kept: Show[][] = [];
    const deps: Deps = { key: 'secret-key', start: async () => start as never, remember: async (_, __, s) => { kept.push(s); }, fetch: (async (u: string) => { asked.push(new URL(u)); return reply(); }) as typeof fetch };
    return { deps, asked, kept };
  };
  it('sends the city’s middle and the date, and nothing else about anyone', async () => {
    const { deps, asked, kept } = setup(() => Response.json({ _embedded: { events: [event('The Examples', 'TD Garden')] } }));
    const got = await listed(BOS, DAY, deps);
    expect(got).toEqual({ status: 'ok', shows: [{ name: 'The Examples', date: DAY, time: '19:30', kind: 'concert', venue: 'TD Garden', city: 'Boston', state: 'MA', lat: 42.3662, lng: -71.0621, url: 'https://www.ticketmaster.com/event/x' }] });
    expect(asked).toHaveLength(1);
    expect([...asked[0].searchParams.keys()].sort()).toEqual(['apikey', 'geoPoint', 'localStartDateTime', 'locale', 'radius', 'segmentId', 'size', 'sort', 'unit']);
    expect(asked[0].searchParams.get('localStartDateTime')).toBe(`${DAY}T00:00:00,${DAY}T23:59:59`);
    expect(kept).toHaveLength(1);
  });
  it('asks nothing without a key, past the limit, or with a recent answer', async () => {
    const reply = () => Response.json({}), off = setup(reply), full = setup(reply, { skip: 'limit' }), had = setup(reply, { shows: [] });
    expect(await listed(BOS, DAY, { ...off.deps, key: '' })).toEqual({ status: 'off' });
    expect(await listed(BOS, DAY, full.deps)).toEqual({ status: 'limit' });
    expect(await listed(BOS, DAY, had.deps)).toEqual({ status: 'ok', shows: [] });
    expect([...off.asked, ...full.asked, ...had.asked]).toEqual([]);
    expect(await listed(BOS, DAY, setup(() => new Response('', { status: 429 })).deps)).toEqual({ status: 'limit' });
    await expect(listed(BOS, DAY, setup(() => new Response('', { status: 401 })).deps)).rejects.toThrow(/^Ticketmaster said 401$/); // the key never reaches a log
    expect(await listed(BOS, DAY, setup(reply).deps)).toEqual({ status: 'ok', shows: [] }); // how it says there's nothing on
  });
  it('leaves out anything uncertain, and what isn’t a concert or a show', () => {
    expect(toShow(event('A', 'B', { segment: ARTS }))).toMatchObject({ kind: 'show' });
    for (const bad of [event('A', 'B', { code: 'canceled' }), event('A', 'B', { code: 'postponed' }), event('A', 'B', { code: 'offsale' }), event('A', 'B', { start: { timeTBA: true } }), event('A', 'B', { start: { dateTBD: true } }), event('A', 'B', { start: { localTime: undefined } }), event('A', 'B', { segment: 'KZFzniwnSyZfZ7v7nE' }), event('Garage Parking: The Examples', 'B'), { ...event('A', 'B'), test: true }, {}]) expect(toShow(bad)).toBeNull();
  });
  it('reads a request strictly, and places a city', () => {
    expect(readAsk({ city: BOS, day: DAY, user: 'x' })).toEqual({ city: BOS, day: DAY });
    for (const bad of [null, {}, { city: BOS }, { city: 'Bos ton', day: DAY }, { city: BOS, day: '2027-02-30' }, { city: BOS, day: '2027-13-01' }, { city: 7, day: DAY }]) expect(readAsk(bad)).toBeNull();
    expect(geohash(57.64911, 10.40744, 11)).toBe('u4pruydqqvj'); // the standard example
    expect([undefined, '', 'lots', '0', '50'].map(dailyLimit)).toEqual([1000, 1000, 1000, 0, 50]);
  });
});

describe('putting a show in a day', () => {
  const all = () => cityData(BOS)!.places, garden = () => all().find((p) => p.name === 'TD Garden')!;
  const show = (name: string, venue: string, more: Partial<Show> = {}): Show => ({ name, date: DAY, time: '19:30', kind: 'concert', venue, city: 'Boston', state: 'MA', lat: garden().lat, lng: garden().lng, ...more });
  const match = (...rows: Show[]) => matchShows(rows, all(), DAY, NOW);
  it('finds our venue by name and position', () => {
    expect(match(show('The Examples', 'TD Garden'))).toMatchObject([{ show: 'concert', venue: garden().id, start: 1170, instant: Date.parse('2027-01-17T00:30Z'), minutes: 150 }]);
    expect(match(show('The Examples', 'TD Garden presented by a Bank'))).toHaveLength(1);
    expect(match(show('The Examples', 'TD Garden', { lat: 41.8, lng: -71.4 }))).toEqual([]); // another town
    expect(match(show('The Examples', 'Somebody’s Garden'))).toEqual([]);
    expect(match(show('The Examples', 'TD Garden', { lat: undefined, lng: undefined }))).toHaveLength(1);
    expect(match(show('The Examples', 'TD Garden', { date: '2027-01-17' }), show('Too late', 'TD Garden', { time: '' }))).toEqual([]);
  });
  it('lists the same night once', () => expect(match(show('The Examples', 'TD Garden'), show('The Examples (Reserved)', 'TD Garden'))).toHaveLength(1));
  it('plans the day around it, and calls it what it is', () => {
    const [g] = match(show('The Examples', 'TD Garden')), o: DayOptions = { date: DAY, weekday: 6, start: 600, end: 1320, travel: 'transit', budget: 'medium', scope: 'city', games: byVenue([g]) };
    const plan = planDay({ places: all(), hoods: hoodsOf(BOS), scoreOf: (p) => 50 + p.fame * 6, options: o })!;
    expect(plan.stops.find((s) => s.game)).toMatchObject({ placeId: garden().id, arrive: 1170, leave: 1320, game: { show: 'concert' } });
    const card = gameCard(g, garden(), o);
    expect(card).toMatchObject({ id: gameId(g), name: 'The Examples', category: 'stage', kind: 'music' });
    expect(summary(card, hoodsOf(BOS)[0])).toBe('7:30 pm at TD Garden, Sat, Jan 16. Ends around 10:00 pm.');
    expect([eventWord(g), eventWord({ ...g, show: undefined })]).toEqual(['concert', 'game']);
    expect(gamesAhead([g, g], false)).toContain('2 shows are on');
    expect(gamesAhead([g, { ...g, show: undefined }], false)).toContain('2 games and shows are on');
    expect([gamesAhead([], true), gamesAhead([], true, true)]).toEqual(['Some game schedules didn’t load, so a game could be missing.', 'Some schedules didn’t load, so a game or show could be missing.']);
  });
  it('shares the three cards with games, and passes on one at a time', () => {
    const at = (venue: string, n: number, more: Partial<Game> = {}): Game => ({ name: `${venue}${n}`, venue, date: DAY, start: 1140 + n, minutes: 150, instant: n, ...more }), s = { show: 'show' as const };
    const games = [at('a', 1), at('b', 2), at('c', 3), at('d', 4)], shows = [at('e', 5, s), at('f', 6, s), at('e', 7, s)];
    expect(priorityGames([...shows, ...games], [], {}).map((g) => g.name)).toEqual(['a1', 'e5', 'b2']);
    expect(priorityGames(games, [], {}).map((g) => g.name)).toEqual(['a1', 'b2', 'c3']);
    expect(priorityGames([...shows, games[0]], [], {}).map((g) => g.name)).toEqual(['a1', 'e5', 'f6']);
    expect(priorityGames([...shows, ...games], [], {}, -0.5).map((g) => g.name)).toEqual(['e5', 'f6']);
    expect(priorityGames(shows, [], {}, 0, new Set([gameId(shows[0])])).map((g) => g.name)).toEqual(['f6', 'e7']);
  });
  it('knows more venues for shows than for games', () => { expect(all().filter(canShow).some((p) => p.kind === 'theater')).toBe(true); });
});

describe('the server’s count and short memory', () => {
  let db: PGlite;
  const file = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const as = async <T>(role: string, sql: string) => db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); return (await tx.query<{ out: T }>(sql)).rows[0]?.out; });
  const start = (city: string, plus = 5, max = 3) => as<Record<string, unknown>>('service_role', `select events_start('${city}', current_date + ${plus}, ${max}) as out`);
  const used = async () => (await db.query<{ n: number }>('select coalesce(sum(used), 0)::int n from event_usage')).rows[0].n;
  beforeAll(async () => {
    db = await PGlite.create();
    await db.exec(`create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated, service_role; set timezone = 'UTC'; ${file('supabase/migrations/0001_init.sql').match(/create table (cities|neighborhoods) .*;/g)!.join('\n')}`);
    await db.exec(file('supabase/migrations/0021_events.sql'));
    await db.exec(`insert into cities values ('c', 'Here', 'NY', 1, 40, -74), ('abroad', 'There', 'China', 1, 31, 121); insert into neighborhoods values ('c:a', 'c', 'A', null, 40, -74), ('c:b', 'c', 'B', null, 40.1, -74);`);
  });
  it('asks once for a city and date, then answers from memory for three hours', async () => {
    const first = await start('c');
    expect(first).toMatchObject({ lat: 40, lng: -74 }); expect(first!.km).toBeCloseTo(11.12, 1);
    await as('service_role', `select events_remember('c', current_date + 5, '[{"name":"X"}]') as out`);
    expect(await start('c')).toEqual({ shows: [{ name: 'X' }] });
    expect(await used()).toBe(1);
    await db.exec(`update event_days set fetched_at = now() - interval '4 hours'`);
    expect(await start('c')).toHaveProperty('km');
    expect((await db.query('select 1 from event_days')).rows).toEqual([]);
  });
  it('spends nothing on cities or dates it can’t answer, and stops at the limit', async () => {
    const before = await used();
    for (const x of [await start('nowhere'), await start('abroad'), await start('c', -9), await start('c', 900)]) expect(x).toEqual({ skip: 'missing' });
    expect(await used()).toBe(before);
    const all = await Promise.all([11, 12, 13, 14].map((d) => start('c', d)));
    expect(all.filter((x) => x!.skip === 'limit')).toHaveLength(4 - (3 - before));
    expect(await used()).toBe(3);
  });
  it('is closed to the app', async () => {
    for (const role of ['anon', 'authenticated']) for (const sql of [`select events_start('c', current_date, 9) as out`, `select events_remember('c', current_date, '[]') as out`, 'select 1 as out from event_days', 'select 1 as out from event_usage']) await expect(as(role, sql)).rejects.toMatchObject({ code: '42501' });
  });
});
