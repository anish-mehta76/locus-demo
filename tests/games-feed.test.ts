import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cityData, hoodsOf, loadCity } from '@/data';
import { canHost, likedGames, matchGames, schedule, byVenue, type Game } from '@/logic/games';
import { layOut, planDay, problems, type DayOptions } from '@/logic/itinerary';
import { choiceMakers, gameCard, gameNotes, gamesAhead, type Choice } from '@/logic/options';
import { summary } from '@/logic/describe';
import type { Scope } from '@/logic/itinerary';

/** Venue shapes copied from ESPN's public scoreboards on 31 December 2026, where each league writes its addresses differently. The Boston and New York games in January are real; later ones are made up around a real venue. */
const row = (name: string, date: string, venue: object | undefined, detail = 'Scheduled') => ({ name, competitions: [{ date, timeValid: true, venue, status: { type: { name: 'STATUS_SCHEDULED', detail } } }] });
const garden = { fullName: 'TD Garden', address: { city: 'Boston', state: 'MA' } }, msg = { fullName: 'Madison Square Garden', address: { city: 'New York', state: 'NY', country: 'USA' } };
const celtics = row('Brooklyn Nets at Boston Celtics', '2027-01-17T00:00Z', garden, 'Sat, January 16th at 7:00 PM EST');
const bruins = row('Tampa Bay Lightning at Boston Bruins', '2027-01-18T18:30Z', { ...garden, address: { ...garden.address, country: 'USA' } }, 'Mon, January 18th at 1:30 PM EST');
const rockets = row('Houston Rockets at Boston Celtics', '2027-01-12T00:30Z', garden, 'Mon, January 11th at 7:30 PM EST');
const rangers = row('Boston Bruins at New York Rangers', '2027-01-16T17:00Z', msg), knicks = row('Dallas Mavericks at New York Knicks', '2027-01-17T00:30Z', msg);

const now = Date.parse('2026-12-31T20:00Z');
const venues = (id: string) => cityData(id)!.places.filter(canHost);
const day = (date: string, more: Partial<DayOptions> = {}): DayOptions => ({ date, weekday: new Date(date + 'T12:00Z').getUTCDay(), start: 600, end: 1320, travel: 'transit', budget: 'medium', scope: 'city', ...more });
const find = (id: string, state: string, league: Parameters<typeof matchGames>[1], date: string, ...rows: Parameters<typeof matchGames>[0]) => matchGames(rows, league, venues(id), state, date, now);
const CITIES = ['boston-ma', 'cambridge-ma', 'new-york-ny', 'atlanta-ga', 'houston-tx', 'san-jose-ca', 'columbia-sc', 'frisco-tx', 'saint-paul-mn'];
beforeAll(async () => { vi.spyOn(Date, 'now').mockReturnValue(now); await Promise.all(CITIES.map(loadCity)); });

describe('matching the schedule to our venues', () => {
  it('finds TD Garden from Boston and from Cambridge, though our map calls it a music venue', () => {
    for (const id of ['boston-ma', 'cambridge-ma']) {
      const [game] = find(id, 'MA', 'basketball/nba', '2027-01-16', celtics);
      expect(game, id).toMatchObject({ name: 'Brooklyn Nets at Boston Celtics', start: 19 * 60, league: 'basketball/nba' });
      expect(cityData(id)!.places.find(p => p.id === game.venue)?.name).toBe('TD Garden');
    }
    expect(find('boston-ma', 'MA', 'hockey/nhl', '2027-01-18', bruins)[0].start).toBe(13 * 60 + 30);
  });
  it('reads states written in full, as baseball does', () => {
    const redSox = row('Tampa Bay Rays at Boston Red Sox', '2027-04-12T22:45Z', { fullName: 'Fenway Park', address: { city: 'Boston', state: 'Massachusetts' } });
    expect(find('boston-ma', 'MA', 'baseball/mlb', '2027-04-12', redSox)).toMatchObject([{ start: 18 * 60 + 45 }]);
    const yankees = row('Boston Red Sox at New York Yankees', '2027-04-12T23:05Z', { fullName: 'Yankee Stadium', address: { city: 'Bronx', state: 'New York' } });
    expect(find('new-york-ny', 'NY', 'baseball/mlb', '2027-04-12', yankees)).toHaveLength(1);
  });
  it('reads states written after the city, as soccer does, and leaves out games with no venue yet', () => {
    const at = (fullName: string, city: string) => row('A at B', '2027-04-10T23:30Z', { fullName, address: { city, country: 'USA' } });
    expect(find('atlanta-ga', 'GA', 'soccer/usa.1', '2027-04-10', at('Mercedes-Benz Stadium', 'Atlanta, Georgia'))).toHaveLength(1);
    expect(find('saint-paul-mn', 'MN', 'soccer/usa.1', '2027-04-10', at('Allianz Field', 'Saint Paul, Minnesota'))).toHaveLength(1);
    expect(find('frisco-tx', 'TX', 'soccer/usa.1', '2027-04-10', at('Toyota Stadium', 'Toyota Stadium'))).toHaveLength(1);
    expect(find('atlanta-ga', 'GA', 'soccer/usa.1', '2027-04-10', row('Toronto FC at Atlanta United FC', '2027-04-10T23:30Z', undefined))).toEqual([]);
  });
  it('knows venues by the names our map uses', () => {
    const at = (fullName: string, city: string, state: string) => row('A at B', '2027-01-15T03:00Z', { fullName, address: { city, state } });
    expect(find('houston-tx', 'TX', 'basketball/nba', '2027-01-14', at('Toyota Center (Houston)', 'Houston', 'TX'))).toHaveLength(1);
    expect(find('san-jose-ca', 'CA', 'hockey/nhl', '2027-01-14', at('SAP Center at San Jose', 'San Jose', 'CA'))).toHaveLength(1);
  });
  it('does not send anyone to another town’s Memorial Stadium', () => {
    const clemson = row('A at Clemson Tigers', '2027-01-15T20:00Z', { fullName: 'Memorial Stadium (Clemson, SC)', address: { city: 'Clemson', state: 'SC', country: 'USA' } });
    expect(venues('columbia-sc').some(p => p.name === 'Memorial Stadium')).toBe(true);
    expect(find('columbia-sc', 'SC', 'football/college-football', '2027-01-15', clemson)).toEqual([]);
  });
  it('says how many leagues did not answer, and keeps the games from those that did', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/nba/')) return { ok: true, json: async () => ({ events: [celtics] }) };
      if (url.includes('/mlb/')) return { ok: true, json: async () => ({}) };
      if (url.includes('/nhl/')) return { ok: false };
      throw Error('offline');
    }));
    try {
      const got = await schedule(venues('boston-ma'), 'MA', '2027-01-16', new AbortController().signal);
      expect(got.games).toHaveLength(1);
      expect(got.failed).toBe(6);
    } finally { vi.unstubAllGlobals(); }
  });
  it('gives up on a feed that hangs, without losing the rest', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string, { signal }: { signal: AbortSignal }) => url.includes('/nba/') ? Promise.resolve({ ok: true, json: async () => ({ events: [celtics] }) })
      : new Promise((_, no) => signal.addEventListener('abort', () => no(Error('stopped'))))));
    try {
      const stop = new AbortController();
      setTimeout(() => stop.abort(), 20);
      expect(await schedule(venues('boston-ma'), 'MA', '2027-01-16', stop.signal)).toMatchObject({ games: [{ start: 1140 }], failed: 7 });
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('a day with a game in it', () => {
  const choices = (id: string, o: DayOptions, picked: string[] = [], must: string[] = []) => {
    const all = hoodsOf(id), inside = picked.length ? all.filter(h => picked.includes(h.id)) : all, ids = new Set(inside.map(h => h.id));
    return choiceMakers({ places: cityData(id)!.places.filter(p => ids.has(p.hoodId)), hoods: inside, scoreOf: p => 50 + p.fame * 6, options: o, picked, must })
      .reduce<Choice[]>((out, make) => { const c = make(out); return c ? [...out, c] : out; }, []);
  };
  const stop = (c: Choice, g: Game) => c.plan.stops.find(s => s.game?.instant === g.instant);

  it.each(['city', 'near', 'one'] as Scope[])('puts a liked 7:30 game in every plan, past a 10 pm finish, with scope %s', (scope) => {
    const [game] = find('boston-ma', 'MA', 'basketball/nba', '2027-01-11', rockets), o = day('2027-01-11', { scope, games: byVenue([game]) });
    const days = choices('boston-ma', o);
    expect(days.length).toBeGreaterThan(1);
    for (const c of days) {
      expect(stop(c, game), c.title).toMatchObject({ arrive: 19 * 60 + 30, leave: 22 * 60 + 15 });
      expect(c.plan.stops[c.plan.stops.length - 1].game, 'nothing comes after a game that ends past the finish').toBeTruthy();
      expect(c.plan.stops.length).toBeGreaterThan(1);
    }
    expect(gameNotes([game], days.map(c => c.plan), true, o)).toEqual(['Houston Rockets at Boston Celtics ends around 10:15 pm, past your 10:00 pm finish.']);
  });
  it.each(['city', 'near', 'one'] as Scope[])('eats dinner before an evening game and doesn’t leave the afternoon empty, with scope %s', (scope) => {
    const [game] = find('new-york-ny', 'NY', 'basketball/nba', '2027-01-16', knicks), days = choices('new-york-ny', day('2027-01-16', { scope, games: byVenue([game]) }));
    expect(days.length).toBeGreaterThan(1);
    for (const c of days) {
      const i = c.plan.stops.findIndex(s => s.game);
      expect(c.plan.stops.some(s => s.meal === 'dinner'), c.title).toBe(true);
      expect(game.start - c.plan.stops[i - 1].leave, c.title).toBeLessThan(120);
    }
  });
  it('fits an afternoon game with things on both sides', () => {
    const [game] = find('boston-ma', 'MA', 'hockey/nhl', '2027-01-18', bruins), o = day('2027-01-18', { games: byVenue([game]) });
    for (const c of choices('boston-ma', o)) {
      const i = c.plan.stops.findIndex(s => s.game);
      expect(c.plan.stops[i]).toMatchObject({ arrive: 810, leave: 990 });
      if (i) expect(c.plan.stops[i - 1].leave + c.plan.stops[i].travelFromPrev).toBeLessThanOrEqual(810);
    }
    expect(gameNotes([game], choices('boston-ma', o).map(c => c.plan), true, o)).toEqual([]);
  });
  it('keeps two games at one arena apart', () => {
    const both = [...find('new-york-ny', 'NY', 'hockey/nhl', '2027-01-16', rangers), ...find('new-york-ny', 'NY', 'basketball/nba', '2027-01-16', knicks)];
    expect(both.map(g => g.start)).toEqual([12 * 60, 19 * 60 + 30]);
    expect(both[0].venue).toBe(both[1].venue);
    const cards = both.map(g => gameCard(g, cityData('new-york-ny')!.places.find(p => p.id === g.venue)!, day('2027-01-16')));
    expect(new Set(cards.map(c => c.id)).size).toBe(2);
    const late = likedGames({ a: { game: both[0], swipe: 'dislike' }, b: { game: both[1], swipe: 'like' } }, both);
    expect(late).toEqual([both[1]]);
    const plan = planDay({ places: cityData('new-york-ny')!.places, hoods: hoodsOf('new-york-ny'), scoreOf: p => 50 + p.fame * 6, options: day('2027-01-16', { games: byVenue(late) }) });
    expect(plan!.stops.find(s => s.game)).toMatchObject({ arrive: 1170, game: { name: 'Dallas Mavericks at New York Knicks' } });
  });
  it('still offers a day, and says so, when the game can’t be done', () => {
    const [game] = find('boston-ma', 'MA', 'basketball/nba', '2027-01-11', rockets), venue = venues('boston-ma').find(p => p.id === game.venue)!;
    // Another liked game at the same hour, somewhere else.
    const other = venues('boston-ma').find(p => p.kind === 'stadium' && p.hoodId !== venue.hoodId)!, clash = { ...game, venue: other.id, instant: game.instant + 1, name: 'Another game' };
    const o = day('2027-01-11', { games: byVenue([game, clash]) }), days = choices('boston-ma', o);
    expect(days.length).toBeGreaterThan(0);
    for (const c of days) expect(c.plan.stops.filter(s => s.game)).toHaveLength(1);
    expect(gameNotes([game, clash], days.map(c => c.plan), true, o).join()).toContain('We couldn’t fit');
  });
  it('the card says when and where, and when it ends past the finish', () => {
    const [game] = find('boston-ma', 'MA', 'basketball/nba', '2027-01-11', rockets), venue = venues('boston-ma').find(p => p.id === game.venue)!;
    const card = gameCard(game, venue, day('2027-01-11'));
    expect(card).toMatchObject({ name: 'Houston Rockets at Boston Celtics', kind: 'stadium' });
    expect(summary(card, hoodsOf('boston-ma')[0])).toBe('7:30 pm at TD Garden, Mon, Jan 11. Ends around 10:15 pm, past your 10:00 pm finish.');
    expect(summary(gameCard(game, { ...venue, name: 'U.S. Bank Stadium' }, day('2027-01-11', { end: 1380 })), hoodsOf('boston-ma')[0])).toBe('7:30 pm at US Bank Stadium, Mon, Jan 11. Ends around 10:15 pm.');
    expect(gamesAhead([game], false)).toContain('at 7:30 pm');
    expect(gamesAhead([], true)).toContain('didn’t load');
    expect(gamesAhead([], false)).toBe('');
  });
  it('survives being rearranged by hand, and says what is wrong', () => {
    const [game] = find('boston-ma', 'MA', 'basketball/nba', '2027-01-11', rockets), venue = venues('boston-ma').find(p => p.id === game.venue)!;
    const o = day('2027-01-11', { games: byVenue([game]) }), museum = cityData('boston-ma')!.places.find(p => p.category === 'museums')!;
    const after = layOut([museum, venue], o).stops[1];
    expect(after).toMatchObject({ arrive: 1170, game: { name: 'Houston Rockets at Boston Celtics' } });
    expect(problems(after, venue, o)).toEqual(['Ends around 10:15 pm, after your 10:00 pm finish']);
    const late = layOut([museum, venue], { ...o, start: 1160 }).stops[1];
    expect(problems(late, venue, { ...o, start: 1160 })[0]).toContain('It starts at 7:30 pm');
  });
});
