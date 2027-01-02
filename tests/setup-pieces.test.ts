import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityData, hood, loadCity, place } from '@/data';
import { sampleRatings, sampleUser } from '@/data/people';
import { dateName, hoursFor, HOURS, moveHour, shortClock } from '@/logic/day-hours';
import { isArena, knowsTaste, mustIdeas, openFor, placeIdeas, type Day } from '@/logic/day-ideas';
import { addMonths, asks, collegeWeek, daysIn, forgetMonths, monthGames, SEASON, todayIn, weekdayOf } from '@/logic/game-months';
import { canHost, leagues } from '@/logic/games';
import { findAddress, readAddress, searchPlaces, searchPoints, streetKey } from '@/logic/place-search';
import type { World } from '@/logic/ratings';
import type { ScoreInput } from '@/logic/score';
import { CATEGORIES, type Taste } from '@/types';

const NY = 'new-york-ny', BOS = 'boston-ma';
beforeAll(async () => { await Promise.all([NY, BOS, 'honolulu-hi', 'bozeman-mt', 'shanghai'].map(loadCity)); });
const world: World = { viewerId: 'me', user: sampleUser, mine: [], ratings: (id) => sampleRatings(place(id)!), friendIds: new Set(), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h };
const neutral = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
const fresh: ScoreInput = { world, taste: neutral, trust: {}, swipes: {}, mode: 'mix', kinds: {} };
const reader: ScoreInput = { ...fresh, taste: { ...neutral, shopping: 75, food: 60 }, kinds: { books: 0.7, coffee: 0.6 } };
const day: Day = { weekday: 6, start: 600, end: 1380, travel: 'transit' };

describe('the calendar', () => {
  it('knows its months', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', 12)).toBe('2027-12');
    expect([daysIn('2027-02'), daysIn('2028-02'), daysIn('2026-12')]).toEqual([28, 29, 31]);
    expect(weekdayOf('2027-01-30')).toBe(6);
    expect([dateName('2027-01-30'), dateName('2027-01-30', true), shortClock(1140), shortClock(1170)]).toEqual(['Saturday, January 30', 'Sat, Jan 30', '7 pm', '7:30 pm']);
  });
  it('takes today from the city', () => {
    const at = Date.parse('2027-01-01T06:30:00Z'); // 1:30 am in Boston, still New Year's Eve in Honolulu
    expect([todayIn(BOS, at), todayIn('honolulu-hi', at), todayIn('shanghai', at)]).toEqual(['2027-01-01', '2026-12-31', '2027-01-01']);
  });
  it('keeps the hours inside the limits', () => {
    const h = { start: 600, end: 1320 };
    expect(moveHour(h, 'start', 0).start).toBe(HOURS.first);
    expect(moveHour(h, 'start', 2000).start).toBe(1320 - HOURS.least);
    expect(moveHour(h, 'end', 0).end).toBe(600 + HOURS.least);
    expect(moveHour(h, 'end', 5000).end).toBe(HOURS.last);
    expect(moveHour(h, 'end', 1244).end).toBe(1230);
  });
  it('changes the hours only when a game needs it', () => {
    expect(hoursFor({ start: 600, end: 1320 }, { start: 1140, minutes: 180 })).toEqual({ start: 600, end: 1320 });
    expect(hoursFor({ start: 600, end: 1080 }, { start: 1140, minutes: 180 })).toEqual({ start: 600, end: 1320 });
    expect(hoursFor({ start: 840, end: 1320 }, { start: 815, minutes: 180 })).toEqual({ start: 810, end: 1320 });
    expect(hoursFor({ start: 600, end: 1080 }, { start: 1350, minutes: 180 }).end).toBe(HOURS.last);
  });
});

describe('a month of games', () => {
  const NOW = Date.parse('2026-12-31T18:00:00Z');
  const event = (name: string, date: string, fullName: string, city: string, state: string) => ({ name, links: 'x'.repeat(50), competitions: [{ date, timeValid: true, status: { type: { name: 'STATUS_SCHEDULED', detail: '' } }, venue: { fullName, address: { city, state } } }] });
  const bruins = event('Toronto Maple Leafs at Boston Bruins', '2027-01-31T00:00Z', 'TD Garden', 'Boston', 'MA');
  let asked: string[], most: number, open: number, answer: (url: string) => object[] | null;
  beforeEach(() => {
    forgetMonths(); asked = []; most = 0; open = 0; answer = (u) => (u.includes('nhl') ? [bruins] : []);
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url); most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 2));
      open--;
      const events = answer(url);
      if (!events) throw Error('offline');
      return { ok: true, json: async () => ({ events }) };
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const boston = () => cityData(BOS)!.places.filter(canHost);
  it('puts a late game on the evening it is played, not the next day', async () => {
    const got = await monthGames(boston(), 'MA', '2027-01', undefined, NOW);
    expect(got.failed).toBe(0);
    expect(got.games.map((g) => [g.date, g.start, place(g.venue)!.name])).toEqual([['2027-01-30', 1140, 'TD Garden']]);
  });
  it('asks for a month at a time, a few at once, only in season, and once', async () => {
    await monthGames(boston(), 'MA', '2027-01', undefined, NOW);
    expect(asked.every((u) => /dates=(202701&|2026&seasontype=3&)/.test(u))).toBe(true);
    expect(asked).toHaveLength(Object.values(SEASON).filter((m) => m.includes(1)).length);
    expect(asked.some((u) => /mlb|wnba|usa\.1/.test(u))).toBe(false);
    expect(most).toBeLessThanOrEqual(3);
    const before = asked.length;
    await monthGames(boston(), 'MA', '2027-01', undefined, NOW + 60000);
    expect(asked).toHaveLength(before);
  });
  it('asks nothing for a city with nowhere to play, a month gone by, or a place with no zone', async () => {
    await monthGames([], 'MA', '2027-01', undefined, NOW);
    await monthGames(boston(), 'MA', '2026-11', undefined, NOW);
    await monthGames(cityData('shanghai')!.places, 'China', '2027-01', undefined, NOW);
    expect(asked).toEqual([]);
  });
  it('counts a league that fails and shows the rest', async () => {
    answer = (u) => (u.includes('nba') ? null : u.includes('nhl') ? [bruins] : []);
    const got = await monthGames(boston(), 'MA', '2027-01', undefined, NOW);
    expect([got.failed, got.games.length]).toEqual([1, 1]);
  });
  const cfb = (month: string, today: string) => asks('football/college-football', month, today).map((x) => x.replace('&seasontype=2&week=', ' ').replace('&groups=90', ''));
  it('asks for college football by week, since a month gets the wrong games and a Saturday misses the rest', () => {
    expect(cfb('2026-11', '2026-08-01')).toEqual(['2026 10', '2026 11', '2026 12', '2026 13']);
    expect(cfb('2026-10', '2026-10-12')).toEqual(['2026 7', '2026 8', '2026 9']);
    expect(cfb('2026-12', '2026-10-01')).toEqual(['2026 14', '2026 15', '2026&seasontype=3']);
    expect(cfb('2027-01', '2026-12-31')).toEqual(['2026&seasontype=3']);
    for (const m of ['08', '09', '10', '11', '12']) expect(cfb(`2027-${m}`, '2027-01-01').length).toBeLessThanOrEqual(5);
  });
  it('counts weeks the way ESPN does', () => {
    // From its own calendars, which run Monday to Sunday after Labor Day.
    expect(['2024-08-24', '2025-09-01', '2026-09-07', '2026-09-08', '2026-11-03', '2025-11-04', '2024-11-04', '2023-11-07', '2026-12-12'].map(collegeWeek)).toEqual([1, 1, 1, 2, 10, 11, 11, 11, 15]);
  });
  it('puts a dot on a midweek college game', async () => {
    const maction = event('Central Michigan Chippewas at Boston College Eagles', '2026-11-05T00:30Z', 'Alumni Stadium (Chestnut Hill, MA)', 'Chestnut Hill', 'MA');
    answer = (u) => (u.includes('college-football') && u.includes('week=10&') ? [maction] : []);
    const got = await monthGames(cityData(BOS)!.places.filter(canHost), 'MA', '2026-11', undefined, Date.parse('2026-10-20T12:00Z'));
    expect(got.games.map((g) => g.date)).toEqual(['2026-11-04']); // a Wednesday
    expect(asked.every((u) => Number(new URL(u).searchParams.get('limit')) <= 500)).toBe(true); // over that it sends 25
    expect(asked.filter((u) => u.includes('college-football'))).toHaveLength(4);
  });
  it('covers every league', () => {
    expect(Object.keys(SEASON).sort()).toEqual(Object.keys(leagues).sort());
  });
});

describe('searching for somewhere to start', () => {
  it('reads addresses however they are written', () => {
    expect(streetKey('East 6th Street')).toBe(streetKey('E 6th St'));
    expect(streetKey('Fifth Avenue')).toBe(streetKey('5th Ave'));
    expect(readAddress('133-35 Roosevelt Ave')).toEqual({ number: 13335, street: 'roosevelt ave' });
    expect(readAddress('2725;2733 86th Street')).toEqual({ number: 2725, street: '86 st' });
    expect([readAddress('53rd Street'), readAddress('MoMA')]).toEqual([null, null]);
  });
  it('finds a known address, and never says it found one it did not', () => {
    expect(findAddress(BOS, '244 Newbury Street')![0].exact).toBe(true);
    const [near] = findAddress(BOS, '241 Newbury St')!;
    expect([near.exact, hood(near.p.hoodId).name]).toEqual([false, 'Back Bay']);
    const row = searchPoints(BOS, '241 Newbury St').list[0];
    expect(row.title).toMatch(/^Near \d+ Newbury St$/);
    expect(row.line).toMatch(/^The closest address we know/);
    expect(findAddress(NY, '12 Nowhere Lane')).toEqual([]);
    expect(searchPoints(NY, '99999 Broadway')).toEqual({ list: [], lost: true });
    expect(findAddress(NY, 'pizza')).toBeNull();
  });
  it('keeps the place and not the house number', () => {
    for (const q of ['244 Newbury Street', '241 Newbury St']) {
      const { point, place: p } = searchPoints(BOS, q).list[0];
      expect(point).toEqual({ id: `p:${p!.id}`, name: `near ${p!.name}`, lat: p!.lat, lng: p!.lng });
    }
  });
  it('offers neighborhoods, stations and places', () => {
    expect(searchPoints(BOS, 'back bay').list.slice(0, 2).map((x) => [x.icon, x.title])).toEqual([['area', 'Back Bay'], ['station', 'Back Bay Station']]);
    expect(searchPlaces(NY, 'museum of modern art').list[0].name).toMatch(/Museum of Modern Art/i);
    expect(searchPlaces(BOS, 'south sta').list.some((p) => /restaurant/i.test(p.name))).toBe(false); // "sta" starts a word, it isn't the middle of one
    const [first] = searchPlaces(BOS, 'aquarium').list;
    expect(first.name).toBe('New England Aquarium');
    expect(searchPlaces(BOS, 'aquarium', { skip: new Set([first.id]) }).list.map((p) => p.id)).not.toContain(first.id);
  });
  it('stays quick in New York', () => {
    searchPoints(NY, 'a'); searchPoints(NY, '1 a');
    const t = performance.now();
    for (const q of ['b', 'br', 'bro', 'coffee west village', '240 mulberry']) searchPoints(NY, q);
    expect(performance.now() - t).toBeLessThan(process.env.CI ? 3000 : 600); // GitHub's machines are slow and shared
  });
});

describe('good places to start and end', () => {
  it('claims nothing personal about someone new', () => {
    expect([knowsTaste(fresh), knowsTaste(reader)]).toEqual([false, true]);
    for (const c of [NY, BOS, 'bozeman-mt', 'shanghai']) for (const role of ['start', 'end'] as const) {
      const got = placeIdeas(c, role, fresh, day);
      expect(got.length).toBeGreaterThanOrEqual(3);
      expect(got.length).toBeLessThanOrEqual(5);
      expect(got.some((x) => x.personal || /\byou\b|you’d/i.test(x.line))).toBe(false);
    }
  });
  it('says what is close by that this person likes, and only if it is', () => {
    const got = placeIdeas(NY, 'start', reader, day);
    expect(got.some((x) => x.personal)).toBe(true);
    for (const x of got.filter((x) => /coffee/.test(x.line))) expect(cityData(NY)!.places.filter((p) => p.kind === 'coffee' && Math.hypot((p.lat - x.point.lat) * 111, (p.lng - x.point.lng) * 84) <= 0.75).length).toBeGreaterThanOrEqual(2);
  });
  it('stays inside the chosen neighborhoods', () => {
    expect(placeIdeas(BOS, 'start', reader, day, { hoodIds: [`${BOS}:back-bay`] }).filter((x) => x.icon === 'area').map((x) => x.title)).toEqual(['Back Bay']);
  });
});

describe('must-see ideas', () => {
  it('are open that day, varied, and never an arena without a game', () => {
    for (const who of [fresh, reader]) for (const c of [NY, BOS]) {
      const got = mustIdeas(c, who, { day });
      expect(got.length).toBeGreaterThanOrEqual(8);
      for (const x of got) expect(openFor(x.place, day) && !isArena(x.place)).toBe(true);
      const four = got.slice(0, 4);
      expect(new Set(four.map((x) => x.place.kind)).size).toBeGreaterThanOrEqual(3);
      expect(new Set(four.map((x) => x.place.hoodId)).size).toBeGreaterThanOrEqual(3);
      expect(four.every((x) => x.line.length > 5)).toBe(true);
    }
    expect(isArena(cityData(BOS)!.places.find((p) => p.name === 'TD Garden')!)).toBe(true);
  });
  it('leave out what they are told to, and what is shut', () => {
    const [first] = mustIdeas(BOS, fresh, { day }), monday: Day = { ...day, weekday: 1 };
    expect(mustIdeas(BOS, fresh, { day, skip: new Set([first.place.id]) }).map((x) => x.place.id)).not.toContain(first.place.id);
    expect(mustIdeas(BOS, fresh, { day: monday }).some((x) => x.place.closedDays.includes(1))).toBe(false);
    expect(mustIdeas(BOS, { ...fresh, swipes: { [first.place.id]: 'dislike' } }, { day }).map((x) => x.place.id)).not.toContain(first.place.id);
  });
  it('lean toward what this person likes', () => {
    expect(mustIdeas(BOS, reader, { day }).slice(0, 4).some((x) => ['books', 'coffee'].includes(x.place.kind))).toBe(true);
  });
});
