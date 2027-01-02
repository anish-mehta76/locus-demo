import { expect, it, vi } from 'vitest';
import { answerGame, bookedTour, byVenue, passedIn, passedOn, gameId, gameSlots, likedGames, priorityGames, venueSwipe, fits, matchGames, schedule, todayInCity, tourUrl } from '@/logic/games';
import { bestOrder, planDay, type DayOptions } from '@/logic/itinerary';
import { mixMeals } from '@/logic/cuisine';
import { loadCity } from '@/data';
import type { Place } from '@/types';

const park = { kind: 'stadium', category: 'landmarks', cityId: 'philadelphia-pa', name: 'Citizens Bank Park', id: 'park', hoodId: 'hood', closedDays: [], price: 1, open: 600, close: 1320, minutes: 60 } as unknown as Place;
const date = '2099-06-12';
const day: DayOptions = { date, weekday: new Date(date).getUTCDay(), start: 1080, end: 1410, travel: 'walk', budget: 'medium' };
const competition = { date: '2099-06-13T00:07:00Z', timeValid: true, venue: { fullName: park.name, address: { state: 'PA' } }, status: { type: { name: 'STATUS_SCHEDULED' } } };
const matches = (c = competition, d = date) => matchGames([{ name: 'Mets at Phillies', competitions: [c] }], 'baseball/mlb', [park], 'PA', d);

it('uses stadium local time across UTC midnight and schedules the exact first pitch', () => {
  const [game] = matches();
  expect(game.start).toBe(1207);
  expect(fits(game, day)).toBe(true);
  expect(bestOrder([park], { ...day, games: { park: game } })?.stops[0]).toMatchObject({ arrive: 1207, leave: 1402 });
  for (const change of [{ start: 1208 }, { end: 1200 }, { date: '2099-06-19' }, { weekday: (day.weekday+1)%7 }]) {
    expect(bestOrder([park], { ...day, ...change, games: { park: game } })).toBeNull();
  }
  // It may run past the finish, but it has to begin before it.
  expect(bestOrder([park], { ...day, end: 1320, games: { park: game } })?.stops[0].leave).toBe(1402);
  expect(tourUrl(park)).toContain('/phillies/ballpark/tours');
});
it('drops absent, unknown, past, postponed and wrong-day games', async () => {
  expect(matches(competition, '2099-06-13')).toEqual([]);
  expect(matches({ ...competition, timeValid: false })).toEqual([]);
  expect(matches({ ...competition, date: '2001-06-13T00:07:00Z' }, '2001-06-12')).toEqual([]);
  expect(matches({ ...competition, status: { type: { name: 'STATUS_POSTPONED' } } })).toEqual([]);
  expect(matches({ ...competition, venue: { ...competition.venue, fullName: 'Other Park' } })).toEqual([]);
  expect(planDay({ places: [park], hoods: [{ id: 'hood' } as any], scoreOf: () => 100, options: day })).toBeNull();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  try { expect(await schedule([park], 'PA', date, new AbortController().signal)).toEqual({ games: [], failed: 8 }); }
  finally { vi.unstubAllGlobals(); }
});
it('keeps multiple cuisines searchable and adds relevant meals to a mixed deck', async () => {
  const { places } = await loadCity('philadelphia-pa');
  expect(places.find(p => p.name === 'The Dandelion')?.more?.cuisine).toContain('British');
  const chinese = places.filter(p => p.more?.cuisine?.includes('Chinese'));
  expect(chinese.length).toBeGreaterThan(100);
  const other = places.filter(p => p.category === 'food' && !chinese.includes(p)).slice(0,4);
  const cards = mixMeals(other, chinese, { cuisines: ['Chinese'] }, () => 1);
  expect(cards.filter(p => chinese.includes(p))).toHaveLength(2);
  expect(cards.filter(p => other.includes(p))).toHaveLength(2);
});

it('accepts a booked tour independently of game availability', () => {
  const tour = bookedTour(park, day, 1200, 90)!;
  expect(new Date(tour.instant).toISOString()).toBe('2099-06-13T00:00:00.000Z');
  expect(bookedTour(park, day, 1380, 90)).toBeUndefined();
  expect(bestOrder([park], { ...day, games: { park: tour } })?.stops[0].leave).toBe(1290);
});

it('builds a Philadelphia day around tipoff', async () => {
  const { places, hoods } = await loadCity('philadelphia-pa');
  const arena = places.find(p => p.name === 'Xfinity Mobile Arena')!;
  const options = { ...day, start: 600, end: 1320, weekday: 1, date: '2027-01-04' };
  const event = { name: 'Atlanta Hawks at Philadelphia 76ers', competitions: [{ ...competition,
    date: '2027-01-05T00:00Z', venue: { ...competition.venue, fullName: arena.name } }] };
  const now = Date.parse('2026-12-31T20:00Z');
  const [game] = matchGames([event], 'basketball/nba', [arena], 'PA', options.date, now);
  const time = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const plan = planDay({ places, hoods, options: { ...options, games: { [arena.id]: game } },
      mustInclude: [arena.id], scoreOf: p => 50 + p.fame });
    expect(plan?.stops.find(s => s.game)).toMatchObject({ placeId: arena.id, arrive: 1140, leave: 1305 });
  } finally { time.mockRestore(); }
});

it('defaults to the current weekday at the destination across midnight', () => {
  const now = Date.parse('2027-01-04T06:00Z');
  expect(todayInCity('philadelphia-pa', now)).toBe(1);
  expect(todayInCity('los-angeles-ca', now)).toBe(0);
  expect(todayInCity('shanghai', Date.parse('2027-01-04T19:00Z'))).toBe(2);
});

it('only includes a game liked in this deck, even when another game uses the same venue', () => {
  const [game] = matches(), other = { ...game, instant: game.instant + 86400000 };
  const answers = (swipe: 'like' | 'dislike' | 'unseen') => ({ [gameId(game)]: { game, swipe } });
  expect(likedGames({}, [game])).toEqual([]);
  for (const swipe of ['dislike', 'unseen'] as const) expect(likedGames(answers(swipe), [game])).toEqual([]);
  expect(likedGames(answers('like'), [other])).toEqual([]);
  expect(byVenue(likedGames(answers('like'), [other, game]))).toEqual({ park: game });
});

it('passes on one game and not on the venue, or on what else is played there', () => {
  const [game] = matches(), next = { ...game, instant: game.instant + 86400000 }, none = { games: {}, swipes: {} };
  const passed = answerGame(none, [game, next], gameId(game), 'dislike')!;
  expect(passed.swipes).toEqual({});
  expect(priorityGames([game, next], [], passed.swipes, 0, new Set(Object.keys(passedOn(passed.games))))).toEqual([next]);
  // A later plan reads it back from the day it was said on. Days saved before this have only places in them.
  const days = [{ swipes: { ...passed.swipes, ...passedOn(passed.games) } }, { swipes: { park: 'dislike' as const } }, {}];
  expect([...passedIn(days)]).toEqual([gameId(game)]);
  expect(answerGame(none, [], 'somewhere', 'dislike')).toBeNull();
});
it('leaves an ordinary answer about the venue alone', () => {
  const [game] = matches(), a = { games: {}, swipes: { park: 'dislike' as const } };
  expect(answerGame(a, [game], gameId(game), 'dislike')!.swipes).toEqual({ park: 'dislike' });
  const yes = answerGame({ games: {}, swipes: {} }, [game], gameId(game), 'like')!;
  expect(yes.swipes).toEqual({ park: 'like' });
  expect(answerGame(yes, [game], gameId(game))).toEqual({ games: {}, swipes: {} });
  // Passing on the venue itself still hides its games, as do swipes saved by older versions.
  expect(priorityGames([game], [], { park: 'dislike' })).toEqual([]);
});

it('remembers a venue as liked if either of its games was, and forgets an undone answer', () => {
  const [game] = matches(), other = { ...game, instant: game.instant + 1 };
  const answers = { [gameId(game)]: { game, swipe: 'like' as const }, [gameId(other)]: { game: other, swipe: 'dislike' as const } };
  expect(venueSwipe(answers, 'park')).toBe('like');
  const { [gameId(game)]: _, ...undone } = answers;
  expect(venueSwipe(undone, 'park')).toBeUndefined();
  expect(venueSwipe({}, 'park')).toBeUndefined();
});

it('prioritizes games unless the person dislikes sports or rejected that venue', () => {
  const [park] = matches();
  const arena = { ...park, venue: 'arena', start: park.start - 60 }, campus = { ...park, venue: 'campus', start: 600, league: 'football/college-football' };
  const games = [park, arena];
  expect(priorityGames(games, [], {})).toEqual([arena, park]);
  expect(priorityGames(games, [], { park: 'like' })).toEqual([park, arena]);
  expect(priorityGames(games, [], {}, -.4)).toEqual([]);
  expect(priorityGames(games, [], { park: 'dislike' })).toEqual([arena]);
  expect(priorityGames(games, ['arena'], { park: 'dislike' })).toEqual([]);
  // Three college games in the morning shouldn't crowd out the big leagues.
  expect(priorityGames([campus, campus, campus, park], [], {})[0]).toEqual(park);
});

it('varies early game placement and spaces out additional games', () => {
  expect(gameSlots(() => 0)).toEqual([0, 3, 11]);
  expect(gameSlots(() => .99)).toEqual([4, 8, 11]);
});
