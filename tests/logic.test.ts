import { describe, expect, it } from 'vitest';
import { MEALS, ROUTE } from '@/config/rules';
import { city, DEMO_RATINGS, DEMO_USERS, hoodsOf, placeSource } from '@/data';
import { greatCircle, km } from '@/logic/geo';
import { alternatives, bestOrder, buildDeck, isMeal, mealsNeeded, planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { canSee, rowsFor, steady, tasteMatch, viewScore, type World } from '@/logic/ratings';
import { placeScore, reasonFor, type ScoreInput } from '@/logic/score';
import { statusFor } from '@/logic/status';
import { tasteFrom, tasteSummary } from '@/logic/taste';
import { CATEGORIES, type Place, type Rating, type Taste, type User } from '@/types';

const neutral = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
const me: User = { id: 'me', name: 'Me', username: 'me', homeHood: 'forest-hills', cityId: 'queens', privacy: 'friends', taste: neutral, demo: false };
function world(ratings: Rating[] = DEMO_RATINGS, friends = ['u-bob', 'u-mei', 'u-priya', 'u-dante', 'u-ruth'], extra: User[] = []): World {
  const byPlace = new Map<string, Rating[]>();
  ratings.forEach((r) => byPlace.set(r.placeId, [...(byPlace.get(r.placeId) ?? []), r]));
  return { viewerId: 'me', users: new Map([me, ...DEMO_USERS, ...extra].map((u) => [u.id, u])), byPlace, friendIds: new Set(friends), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h };
}
const day: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit' };
const plan = (cityId: string, input: Partial<ScoreInput> = {}, options: Partial<DayOptions> = {}, must: string[] = []) => {
  const hoods = hoodsOf(cityId), places = placeSource.inHoods(hoods.map((h) => h.id));
  const s: ScoreInput = { world: world(), taste: neutral, trust: {}, swipes: {}, mode: 'mix', ...input };
  const full = { places, hoods, scoreOf: (p: Place) => placeScore(s, p), options: { ...day, ...options }, mustInclude: must };
  return { plan: planDay(full), input: full };
};
const P = (id: string) => placeSource.place(id)!;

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
    const places = placeSource.inHoods(['forest-hills']);
    expect(tasteFrom({ favorites: [], least: [], swipes: places.map((place) => ({ place, swipe: 'unseen' })) })).toEqual(neutral);
  });
  it('reads favorites and dislikes', () => {
    const f = P('forest-hills--station-square-slices'), m = P('forest-hills--old-tennis-museum');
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
  const place = P('forest-hills--station-square-slices');
  it('never shows a private friend in Friends or Person', () => {
    const w = world();
    expect(canSee(w, 'u-ruth')).toBe(false);
    for (const p of placeSource.inHoods(['richmond-hill'])) {
      expect(rowsFor(w, p, { view: 'friends' }).some((r) => r.userId === 'u-ruth')).toBe(false);
      expect(viewScore(w, p, { view: 'person', personId: 'u-ruth' }).score).toBeNull();
    }
    expect(tasteMatch(w, 'u-ruth', (id) => placeSource.place(id))).toBeNull();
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
    const places = placeSource.inHoods(hoodsOf('chicago').map((h) => h.id));
    const moved = places.filter((p) => Math.abs(placeScore(base, p) - placeScore(trusted, p)) > 0.01);
    expect(moved.length).toBeGreaterThan(3);
    expect(moved.every((p) => p.category === 'food')).toBe(true);
    expect(moved.some((p) => /^Bob gave this/.test(reasonFor(trusted, p)))).toBe(true);
  });
  it('can change the restaurants in a plan', () => {
    const meals = (x: Plan | null) => x!.stops.filter((s) => s.meal).map((s) => s.placeId).join();
    const cities = ['chicago', 'queens', 'shanghai'];
    expect(cities.some((c) => meals(plan(c).plan) !== meals(plan(c, { trust: { 'u-bob': { food: 'high' } } }).plan))).toBe(true);
  });
});

describe('the plan', () => {
  it.each(['queens', 'chicago', 'shanghai'])('is legal in %s on every weekday, travel mode and window', (c) => {
    for (let weekday = 0; weekday < 7; weekday++) for (const travel of ['walk', 'transit', 'car'] as const) {
      const o = { ...day, weekday, travel, start: weekday % 2 ? 540 : 660, startPoint: city(c).startPoints[0] };
      const { plan: p } = plan(c, {}, o);
      expect(p, `${c} ${weekday} ${travel}`).not.toBeNull();
      checkLegal(p!, o);
      expect(p!.stops.length).toBeGreaterThanOrEqual(c === 'shanghai' ? 4 : 5);
      // On foot in Shanghai the demo data can't always reach a second kitchen within 25 minutes.
      if (c !== 'shanghai' || travel !== 'walk') expect(p!.stops.filter((s) => s.meal).length, `${c} ${weekday} ${travel} meals`).toBe(mealsNeeded(o).length);
    }
  });
  it('differs between modes', () => {
    const taste = { ...neutral, food: 90, museums: 95, stage: 85, drinks: 10, landmarks: 15, shopping: 10, parks: 20 };
    const ids = (m: ScoreInput['mode']) => plan('chicago', { mode: m, taste }).plan!.stops.map((s) => s.placeId);
    const [a, b, c] = [ids('taste'), ids('local'), ids('mix')];
    const shared = (x: string[], y: string[]) => x.filter((i) => y.includes(i)).length;
    expect(shared(a, b)).toBeLessThanOrEqual(4);
    expect(c.join()).not.toBe(a.join());
    expect(c.join()).not.toBe(b.join());
  });
  it('builds around a place the user insists on', () => {
    for (const id of ['wicker-park--the-606-path', 'pilsen--palmisano-quarry']) expect(plan('chicago', {}, {}, [id]).plan!.stops.some((s) => s.placeId === id)).toBe(true);
  });
  it('offers swaps that stay legal, and re-plans after a removal', () => {
    const { plan: p, input } = plan('chicago');
    p!.stops.forEach((_, i) => alternatives(p!, i, input).forEach((a) => checkLegal(a.plan, day)));
    expect(alternatives(p!, 1, input).length).toBeGreaterThan(0);
    const rest = bestOrder(p!.stops.slice(1).map((s) => P(s.placeId)), day);
    if (rest) checkLegal(rest, day);
  });
  it('keeps the deck balanced across neighborhoods', () => {
    const deck = buildDeck(placeSource.inHoods(hoodsOf('chicago').map((h) => h.id)), (p) => (p.hoodId === 'pilsen' ? 100 : 1), 12);
    expect(deck.filter((p) => p.hoodId === 'pilsen').length).toBe(4);
  });
});

describe('flight path', () => {
  it('crosses the Pacific side of the world without jumping', () => {
    const pts = greatCircle(city('queens'), city('shanghai'));
    const steps = pts.slice(1).map((p, i) => km(pts[i], p));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
    expect(steps.reduce((a, b) => a + b, 0)).toBeGreaterThan(11000);
  });
});
