import { walkingRoutes, passingStop, routeParts } from '@/logic/walks';
import { beforeAll, describe, expect, it } from 'vitest';
import { LIKED_BONUS, MEALS, ROUTE } from '@/config/rules';
import { CITIES, city, cityData, hoodsOf, loadCity, place as P0, placesIn, searchCities, stateName } from '@/data';
import { FRIENDS, sampleRatings, sampleUser } from '@/data/people';
import { flightGeo, type LocalInput } from '@/features/flight-geo';
import { greatCircle, km } from '@/logic/geo';
import { alternatives, bestOrder, layOut, buildDeck, isMeal, mealsNeeded, planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { canSee, rowsFor, steady, tasteMatch, viewScore, type World } from '@/logic/ratings';
import { placeScore, reasonFor, type ScoreInput } from '@/logic/score';
import { statusFor } from '@/logic/status';
import { tasteFrom, tasteSummary } from '@/logic/taste';
import { CATEGORIES, type Place, type Rating, type Taste, type User } from '@/types';

const neutral = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
const me: User = { id: 'me', name: 'Me', username: 'me', homeHood: 'new-york-ny:forest-hills', cityId: 'new-york-ny', privacy: 'friends', taste: neutral, demo: false };
const NY = 'new-york-ny', CHI = 'chicago-il', FH = 'new-york-ny:forest-hills', PILSEN = 'chicago-il:pilsen';
beforeAll(async () => { await Promise.all([NY, CHI, 'bozeman-mt', 'shanghai'].map(loadCity)); });
function world(only?: Rating[], friends = ['u-bob', 'u-mei', 'u-priya', 'u-dante', 'u-ruth'], extra: User[] = [], mine: Rating[] = []): World {
  const own = new Map([me, ...extra].map((u) => [u.id, u]));
  return { viewerId: 'me', user: (id) => own.get(id) ?? sampleUser(id), mine: mine.map((r) => r.placeId), ratings: (id) => [...(only ? only.filter((r) => r.placeId === id) : sampleRatings(P(id))), ...mine.filter((r) => r.placeId === id)], friendIds: new Set(friends), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h };
}
const day: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit' };
const plan = (cityId: string, input: Partial<ScoreInput> = {}, options: Partial<DayOptions> = {}, must: string[] = []) => {
  const hoods = hoodsOf(cityId), places = placesIn(hoods.map((h) => h.id));
  const s: ScoreInput = { world: world(), taste: neutral, trust: {}, swipes: {}, mode: 'mix', ...input };
  const full = { places, hoods, scoreOf: (p: Place) => placeScore(s, p), options: { ...day, ...options }, mustInclude: must };
  return { plan: planDay(full), input: full };
};
const P = (id: string) => P0(id)!;
const first = (h: string, c: string) => placesIn([h]).find((p) => p.category === c)!;

function checkLegal(p: Plan, o: DayOptions) {
  let t = o.start;
  const areas: string[] = [];
  p.stops.forEach((s, i) => {
    const place = P(s.placeId);
    expect(place.closedDays).not.toContain(o.weekday);
    expect(s.arrive).toBeGreaterThanOrEqual(Math.max(place.open, t + s.travelFromPrev));
    expect(s.leave).toBeLessThanOrEqual(Math.min(place.close, o.end));
    if (i) expect(s.travelFromPrev).toBeLessThanOrEqual(ROUTE.maxLegMinutes);
    if (isMeal(place)) expect(s.arrive >= MEALS[s.meal!].from && s.arrive <= MEALS[s.meal!].to).toBe(true);
    if (areas[areas.length - 1] !== place.hoodId) { expect(areas).not.toContain(place.hoodId); areas.push(place.hoodId); }
    t = s.leave;
  });
  expect(p.travelTotal).toBeLessThanOrEqual((o.end - o.start) * ROUTE.maxTravelShare);
}

describe('taste', () => {
  it('ignores places the user has not been to', () => {
    const places = placesIn([FH]);
    expect(tasteFrom({ favorites: [], least: [], swipes: places.map((place) => ({ place, swipe: 'unseen' })) })).toEqual(neutral);
  });
  it('reads favorites and dislikes', () => {
    const f = first(FH, 'food'), m = first(FH, 'museums');
    const t = tasteFrom({ favorites: [f], least: [m], swipes: [] });
    expect(t.food).toBeGreaterThan(75);
    expect(t.museums).toBeLessThan(25);
    expect(tasteSummary(t)).toBe('You plan your day around food and skip museums.');
  });
});

describe('status', () => {
  it('uses the thresholds and counts the next step', () => {
    expect(statusFor(1, 16).id).toBe('novice');
    expect(statusFor(2, 16).id).toBe('explorer');
    expect(statusFor(9, 16).id).toBe('expert');
    expect(statusFor(14, 16).id).toBe('legend');
    expect(statusFor(5, 16)).toMatchObject({ next: 'Expert', need: 4 });
  });
});

describe('ratings and privacy', () => {
  let place: Place;
  beforeAll(() => { place = first(FH, 'food'); });
  it('never shows a private friend in Friends or Person', () => {
    const w = world();
    expect(canSee(w, 'u-ruth')).toBe(false);
    for (const p of placesIn(['new-york-ny:harlem'])) {
      expect(rowsFor(w, p, { view: 'friends' }).some((r) => r.userId === 'u-ruth')).toBe(false);
      expect(viewScore(w, p, { view: 'person', personId: 'u-ruth' }).score).toBeNull();
    }
    expect(tasteMatch(w, 'u-ruth', P0)).toBeNull();
  });
  it('leaves hidden ratings out when they could be worked out', () => {
    const mk = (id: string, privacy: User['privacy']): User => ({ ...me, id, privacy });
    const users = [mk('a', 'everyone'), mk('b', 'everyone'), mk('c', 'everyone'), mk('x', 'me'), mk('y', 'me'), mk('z', 'me')];
    const r = (userId: string, score: number) => ({ userId, placeId: place.id, score });
    const three = [r('a', 8), r('b', 8), r('c', 8)];
    expect(viewScore(world([...three, r('x', 2)], [], users), place, { view: 'everyone' })).toMatchObject({ score: 8, count: 3 });
    expect(viewScore(world([...three, r('x', 2), r('y', 2), r('z', 2)], [], users), place, { view: 'everyone' })).toMatchObject({ score: 5, count: 6 });
  });
  it('says so when there are too few, and offers a wider view', () => {
    expect(viewScore(world([]), place, { view: 'locals' })).toEqual({ score: null, count: 0, wider: 'everyone' });
  });
  it('does not let a single 10 beat many 9s', () => expect(steady(10, 1)).toBeLessThan(steady(9, 20)));
});

describe('trust', () => {
  it('moves food but never museums', () => {
    const base: ScoreInput = { world: world(), taste: neutral, trust: {}, swipes: {}, mode: 'mix' };
    const trusted = { ...base, trust: { 'u-bob': { food: 'high' as const } } };
    const places = placesIn(hoodsOf(CHI).map((h) => h.id));
    const moved = places.filter((p) => Math.abs(placeScore(base, p) - placeScore(trusted, p)) > 0.01);
    expect(moved.length).toBeGreaterThan(3);
    expect(moved.every((p) => p.category === 'food')).toBe(true);
    expect(moved.some((p) => /^Bob gave this/.test(reasonFor(trusted, p)))).toBe(true);
  });
  it('can change the restaurants in a plan', () => {
    const meals = (x: Plan | null) => x!.stops.filter((s) => s.meal).map((s) => s.placeId).join();
    const cities = [CHI, NY];
    expect(cities.some((c) => meals(plan(c).plan) !== meals(plan(c, { trust: { 'u-bob': { food: 'high' } } }).plan))).toBe(true);
  });
});

describe('the plan', () => {
  const days = [NY, CHI, 'bozeman-mt', 'shanghai'].flatMap(c => Array.from({ length: 7 }, (_, weekday) => ({ c, weekday })));
  it.each(days)('is legal in $c on weekday $weekday for every travel mode', ({ c, weekday }) => {
    const small = c === 'shanghai' || c === 'bozeman-mt';
    for (const travel of ['walk', 'transit', 'car'] as const) {
      const o = { ...day, weekday, travel, start: weekday % 2 ? 540 : 660, startPoint: cityData(c)!.starts[0] };
      const { plan: p } = plan(c, {}, o);
      expect(p, `${c} ${weekday} ${travel}`).not.toBeNull();
      checkLegal(p!, o);
      expect(p!.stops.length).toBeGreaterThanOrEqual(small ? 3 : 5);
      // Small places can't always reach a second kitchen in time; big cities always should.
      if (!small) expect(p!.stops.filter((s) => s.meal).length, `${c} ${weekday} ${travel} meals`).toBe(mealsNeeded(o).length);
    }
  });
  it('differs between modes', () => {
    const taste = { ...neutral, food: 90, museums: 95, stage: 85, drinks: 10, landmarks: 15, shopping: 10, parks: 20 };
    const shared = (x: string[], y: string[]) => x.filter((i) => y.includes(i)).length;
    const days = [CHI, NY].map((city) => { const ids = (m: ScoreInput['mode']) => plan(city, { mode: m, taste }).plan!.stops.map((s) => s.placeId); return { a: ids('taste'), b: ids('local'), c: ids('mix') }; });
    for (const { a, b, c } of days) { expect(shared(a, b)).toBeLessThanOrEqual(4); expect(c.join()).not.toBe(b.join()); }
    // A mix is half your own taste, so with strong tastes the two can agree on a city's best day. Not in every city, though.
    expect(days.some(({ a, c }) => c.join() !== a.join())).toBe(true);
  });
  it('builds around a place the user insists on', () => {
    for (const id of [first(PILSEN, 'parks').id, first('chicago-il:wicker-park', 'food').id]) expect(plan(CHI, {}, {}, [id]).plan!.stops.some((s) => s.placeId === id)).toBe(true);
  });
  it('offers swaps that stay legal, and re-plans after a removal', () => {
    const { plan: p, input } = plan(CHI);
    p!.stops.forEach((_, i) => alternatives(p!, i, input).forEach((a) => checkLegal(a.plan, day)));
    expect(alternatives(p!, 1, input).length).toBeGreaterThan(0);
    const rest = bestOrder(p!.stops.slice(1).map((s) => P(s.placeId)), day);
    if (rest) checkLegal(rest, day);
  });
  it('keeps the deck balanced across neighborhoods', () => {
    const deck = buildDeck(placesIn(hoodsOf(CHI).map((h) => h.id)), (p) => (p.hoodId === PILSEN ? 100 : 1), 12);
    expect(deck.filter((p) => p.hoodId === PILSEN).length).toBeLessThanOrEqual(1);
    expect(new Set(deck.map((p) => p.category)).size).toBeGreaterThan(5);
  });
});

describe('flight path', () => {
  it('crosses the Pacific side of the world without jumping', () => {
    const pts = greatCircle(city(NY), city('shanghai'));
    const steps = pts.slice(1).map((p, i) => km(pts[i], p));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
    expect(steps.reduce((a, b) => a + b, 0)).toBeGreaterThan(11000);
  });
  it('names the states between New York and Chicago, in order', () => {
    const g = flightGeo(city(NY), city(CHI), 390, 844), names = g.crossed.map((c) => c.name);
    expect(names[0]).toBe('New York');
    expect(names[names.length - 1]).toBe('Illinois');
    expect(names).toEqual(expect.arrayContaining(['Pennsylvania', 'Ohio']));
    expect(g.below[0].name).toBe('New York');
    expect(g.below[g.below.length - 1].name).toBe('Illinois');
    expect(flightGeo(city(NY), city('shanghai'), 390, 844).below.some((b) => !b.name)).toBe(true);
  });
  it('moves without jumps and keeps the plane on screen', () => {
    for (const to of [CHI, 'los-angeles-ca', 'anchorage-ak', 'honolulu-hi', 'shanghai', NY]) {
      const g = flightGeo(city(NY), city(to), 390, 844), f = Array.from({ length: 241 }, (_, i) => g.at(i / 240));
      f.forEach((v, i) => {
        expect(Math.abs((v.x - v.cx) * v.k), to).toBeLessThan(195);
        expect(Math.abs((v.y - v.cy) * v.k), to).toBeLessThan(422);
        if (!i) return;
        const u = f[i - 1];
        expect(v.p).toBeGreaterThanOrEqual(u.p);
        expect(Math.hypot(v.cx - u.cx, v.cy - u.cy) * v.k, `${to} ${i}`).toBeLessThan(30);
        expect(Math.abs(Math.log(v.k / u.k)), `${to} ${i}`).toBeLessThan(0.08);
      });
      expect(f[240].p).toBeCloseTo(1, 3);
    }
  });
});

describe('short trips', () => {
  const close = (to: string): LocalInput => ({ from: cityData(NY)!, to: cityData(to)!, homeHood: FH, outlines: null });
  const spot = { ...city(NY), lat: 40.72, lng: -73.845 }; // Forest Hills
  it('looks around town instead of filling the screen with the state', () => {
    const g = flightGeo(spot, spot, 390, 844, close(NY)), a = g.at(0), z = g.at(1);
    expect(g.crossed).toEqual([]);
    expect(g.local!.home).not.toBe('');
    expect(g.local!.spots.length).toBeGreaterThan(5);
    expect(a.k / z.k).toBeGreaterThan(1.2);
    // Every spot has appeared, and is on screen, by the end.
    for (const s of g.local!.spots) { expect(s.from).toBeLessThan(0.9); expect(Math.abs((s.x - z.cx) * z.k)).toBeLessThan(195); expect(Math.abs((s.y - z.cy) * z.k)).toBeLessThan(422); }
  });
  it('never fills a state the trip does not leave', async () => {
    await loadCity('westchester-ny');
    expect(flightGeo(spot, city('westchester-ny'), 390, 844, close('westchester-ny')).crossed).toEqual([]);
    expect(flightGeo(city(NY), city('buffalo-ny'), 390, 844).crossed.some((c) => c.role === 'start' || c.role === 'end')).toBe(false);
  });
});

describe('convenience', () => {
  it('keeps whole-city days compact', () => {
    const { plan: p } = plan(CHI, {}, { scope: 'city' });
    expect(Math.max(...p!.stops.slice(1).map((s) => s.travelFromPrev))).toBeLessThanOrEqual(25);
  });
  it('lets a like win nearby but not drag the day across town', () => {
    const o = { ...day, scope: 'city' as const }, hoods = hoodsOf(CHI), places = placesIn(hoods.map((h) => h.id));
    const run = (like?: string) => planDay({ places, hoods, options: o, scoreOf: (p) => 50 + p.fame * 4 + (p.id === like ? 10 + LIKED_BONUS : 0) })!;
    const base = run(), used = base.stops.map((s) => s.placeId), mid = P(used[0]);
    const open = places.filter((p) => !used.includes(p.id) && !p.path && !isMeal(p) && !p.fame && !p.closedDays.includes(6)).sort((a, b) => km(a, mid) - km(b, mid));
    const kept = (l: Place[]) => l.filter((p) => run(p.id).stops.some((s) => s.placeId === p.id)).length;
    expect(kept(open.slice(-6))).toBe(0);
    expect(kept(open.slice(0, 6))).toBeGreaterThan(0);
  }, 120000); // thirteen whole-city days
});

describe('walking experiences', () => {
  it('features selectable shopping and park walks as single NYC stops', () => {
    const featured = walkingRoutes(cityData(NY)!.places, Infinity, false).slice(0, 2);
    expect(featured.map(p => p.name)).toEqual([expect.stringContaining('Fifth Avenue'), expect.stringContaining('Central Park')]);
    for (const walk of featured) {
      const result = plan(NY, {}, { scope: 'one' }, [walk.id]).plan;
      expect(result?.stops.filter(s => s.placeId === walk.id)).toHaveLength(1);
    }
  });
  it('filters by duration and keeps bike rides out of walks', () => {
    const walks = walkingRoutes(cityData(NY)!.places, 60, false);
    expect(walks.length).toBeGreaterThan(1);
    expect(walks.every(p => p.path && p.minutes <= 60 && p.kind !== 'bike ride')).toBe(true);
  });
  it('plans a shopping walk as one stop with its own endpoint', () => {
    const data = cityData('shanghai')!;
    const [walk] = walkingRoutes(data.places, 60, true);
    expect(walk.name).toContain('West Nanjing Road');
    expect(walk.end).toEqual(walk.path!.at(-1));
    expect(walk.blurb).toContain('Plaza 66');
    expect(data.city.placeCount).toBe(data.places.length);
    const result = plan('shanghai', {}, {}, [walk.id]).plan;
    expect(result?.stops.filter(s => s.placeId === walk.id)).toHaveLength(1);
  });
});

describe('the map of places', () => {
  it('covers every state and all five boroughs', () => {
    const us = CITIES.filter((c) => c.id !== 'shanghai');
    expect(new Set(us.map((c) => c.state)).size).toBe(51);
    us.forEach((c) => expect(stateName(c.state).length).toBeGreaterThan(3));
    expect(new Set(hoodsOf(NY).map((h) => h.borough))).toEqual(new Set(['Brooklyn', 'Manhattan', 'Queens', 'Staten Island', 'The Bronx']));
    const names = hoodsOf(NY).map((h) => h.name);
    for (const n of ['Forest Hills', 'Astoria', 'Harlem', 'SoHo', 'Bushwick', 'Williamsburg', 'Corona', 'Jackson Heights', 'Chinatown', 'Long Island City', 'Prospect Heights']) expect.soft(names, n).toContain(n);
  });
  it('gives every place and neighborhood its own id', () => {
    for (const c of [NY, CHI]) {
      const d = cityData(c)!;
      expect(new Set(d.hoods.map((h) => h.id)).size).toBe(d.hoods.length);
      expect(new Set(d.places.map((p) => p.id)).size).toBe(d.places.length);
    }
  });
  it('finds cities by name', () => {
    expect(searchCities('chic')[0].id).toBe(CHI);
    expect(searchCities('Portland').map((c) => c.state)).toEqual(expect.arrayContaining(['OR', 'ME']));
  });
  it('never gives a real place an invented bad score or tip', () => {
    for (const p of cityData(NY)!.places.slice(0, 600)) for (const r of sampleRatings(p)) { expect(r.score).toBeGreaterThanOrEqual(6); expect(r.tip).toBeUndefined(); }
    expect(FRIENDS.every((f) => f.demo)).toBe(true);
  });
});

describe('connected activities', () => {
  it('deals walks between other activities in the regular deck', () => {
    for (const city of [NY, CHI, 'bozeman-mt', 'shanghai']) {
      const deck = buildDeck(cityData(city)!.places, () => 50, 12);
      expect(deck[2].path, city).toBeTruthy();
      expect(deck[1].path).toBeUndefined();
      expect(deck[3].path).toBeUndefined();
      expect(new Set(deck.map(p => p.id)).size).toBe(deck.length);
    }
  });
  it('can pause between waypoints, resume the walk and leave from its end', () => {
    const path = [{ lat: 40, lng: -74 }, { lat: 40.02, lng: -74 }];
    const walk = { ...walkingRoutes(cityData(NY)!.places, Infinity, false)[0], ...path[0], path, end: path[1], minutes: 60, open: 0, close: 1440, closedDays: [] };
    const cafe = { ...first(FH, 'food'), lat: 40.01, lng: -74, hoodId: walk.hoodId, kind: 'coffee', minutes: 20, open: 0, close: 1440, closedDays: [] };
    const park = { ...first(FH, 'parks'), ...path[1], hoodId: walk.hoodId, minutes: 20, open: 0, close: 1440, closedDays: [] };
    const places = [walk, cafe, park];
    const options = { ...day, travel: 'walk' as const, startPoint: path[0], endPoint: path[1] };
    for (const plan of [bestOrder(places, options)!, layOut(places, options)]) {
      expect(plan.stops.map(s => s.placeId)).toEqual(places.map(p => p.id));
      const [a, b, c] = plan.stops;
      expect(b.resume?.remaining).toBe(30);
      expect(a.leave - a.arrive).toBe(30);
      expect(c.arrive).toBeGreaterThanOrEqual(b.leave + 30);
      expect(c.travelFromPrev).toBe(2);
      const trace = routeParts(places, plan.stops);
      expect(trace[0].path?.at(-1)).toEqual(b.resume?.point);
      expect(trace[1].path?.at(-1)).toEqual(path[1]);
    }
    expect(passingStop(walk, { ...cafe, lng: -73.99 })).toBeNull();
  });
});

it('distinguishes aquariums from zoos and caps shows across all neighborhoods', () => {
  for (const id of [CHI, NY, 'shanghai']) {
    const places = cityData(id)!.places;
    const deck = buildDeck(places, p => ['movies', 'stage'].includes(p.category) ? 100 : 50, 12);
    expect(deck.filter(p => ['movies', 'stage'].includes(p.category)).length).toBeLessThanOrEqual(1);
    expect(deck.some(p => p.kind === 'aquarium' && /aquarium/i.test(p.name))).toBe(true);
    expect(deck.some(p => p.kind === 'zoo')).toBe(true);
  }
});
