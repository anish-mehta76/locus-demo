import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, coreCount, hood, loadCity, loadMoved, place, placesIn } from '@/data';
import retired from '@/data/retired.json';
import { cuisinesOf, mixMeals } from '@/logic/cuisine';
import { findPlaces, inSlices, NO_FILTERS } from '@/logic/find';
import { signalsFrom, learnKinds } from '@/logic/learn';
import { placeScore, reasonFor, type ScoreInput } from '@/logic/score';
import { useStore, visitedIn } from '@/store';
import { carryOver, savedPlaces } from '@/store/carry-over';
import { CATEGORIES, type Place, type Taste } from '@/types';

const NY = 'new-york-ny', at = Date.parse('2026-12-01');
beforeAll(async () => { await Promise.all([NY, 'philadelphia-pa', 'long-island-ny'].map(loadCity)); });

describe('places a map update took off the list', () => {
  const xian = () => { const row = retired.places[NY].find((p) => p[0] === 'Xi\'an Famous Foods')!; return [...cityGone()].find((p) => p.name === row[0])!; };
  /** Every retired New York place, found by the id the app gives it. */
  const cityGone = () => gone;
  let gone: Place[] = [];
  beforeAll(async () => {
    const { hash01 } = await import('@/data/hash');
    gone = retired.places[NY].map(([name, , lat, lng]) => place(`${NY}~${Math.floor(hash01(`${name}${lat}${lng}`) * 36 ** 6).toString(36)}`)!);
  });
  it('are still known, but offered nowhere', () => {
    expect(gone.length).toBeGreaterThan(15);
    for (const p of gone) {
      expect(p?.name).toBeTruthy();
      expect(cityData(NY)!.places).not.toContain(p);
      expect(placesIn([p.hoodId])).not.toContain(p);
    }
  });
  it('stay in rankings, journals, lists and plans', async () => {
    const id = xian().id, [b] = cityData(NY)!.places.filter((p) => p.category === 'food'), stop = (placeId: string) => ({ placeId, arrive: 700, leave: 730, travelFromPrev: 5 });
    const trip = { id: 't', title: 'x', cityId: NY, hoodIds: [], mode: 'mix', options: { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'walk' }, swipes: { [id]: 'like' }, must: [id], later: [], plan: { stops: [stop(id), stop(b.id)], areas: [], travelTotal: 10, travelToEnd: 0, spend: 0 } };
    const d = { ...useStore.getInitialState(), checkins: [id], wants: [id], favorites: [id], ranking: { great: [id], fine: [], no: [] }, visits: { [id]: [at] }, journal: { j: { placeId: id, note: 'noodles' } }, lists: [{ id: 'l', title: 'x', placeIds: [id], notes: { [id]: 'n' } }], trips: [trip] } as never;
    expect(savedPlaces(d).every((x) => place(x))).toBe(true); // so nothing is moved or dropped when the app opens
    const now = carryOver(d, await loadMoved(), (x) => x, place);
    expect(now.ranking!.great).toEqual([id]);
    expect(now.journal!.j).toMatchObject({ note: 'noodles' });
    expect(now.lists![0].placeIds).toEqual([id]);
    expect(now.trips![0].plan.stops).toHaveLength(2);
  });
  it('can still be reached from an older id', async () => { expect(place((await loadMoved()).places['islip-ny~jqw4hm'])).toBeDefined(); });
});

describe('knowing a neighborhood', () => {
  it('isn’t put out of reach by the extra restaurants', () => {
    const big = cityData(NY)!.hoods.reduce((a, b) => (placesIn([a.id]).length > placesIn([b.id]).length ? a : b)), all = placesIn([big.id]), extra = all.slice(-5);
    expect(all.length).toBeGreaterThan(500);
    expect(coreCount(big.id)).toBeLessThan(100);
    const core = all.slice(0, Math.ceil(coreCount(big.id) * 0.56)).map((p) => p.id);
    expect(visitedIn(core, big.id).label).toBe('Expert');
    expect(visitedIn(extra.map((p) => p.id), big.id).visited).toBe(5); // going to one still counts
    const s = visitedIn(all.map((p) => p.id), big.id);
    expect(s.visited).toBe(s.total);
    expect(hood(big.id).count).toBe(all.length);
  });
});

describe('cuisines', () => {
  const base = (): Place => ({ ...cityData(NY)!.places.find((p) => p.category === 'food' && p.kind === 'dinner')!, more: undefined, fame: 0 });
  const as = (id: string, cuisine?: string[], kind = 'dinner'): Place => ({ ...base(), id, name: id, kind, ...(cuisine && { more: { cuisine } }) });
  const input = (x: Partial<ScoreInput> = {}): ScoreInput => ({ world: { viewerId: 'me', user: () => undefined, mine: [], ratings: () => [], friendIds: new Set(), blockedIds: new Set(), isLocal: () => false }, trust: {}, swipes: {}, mode: 'mix', taste: Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste, ...x });
  const kindsAfter = (p: Place, pull: number) => learnKinds([{ category: 'food', kind: p.kind, cuisines: cuisinesOf(p), pull, at }, { category: 'food', kind: p.kind, cuisines: cuisinesOf(p), pull, at }], at);
  it('shows one card for each cuisine asked for', () => {
    const deck = Array.from({ length: 12 }, (_, i) => as(`d${i}`)), pool = [...Array.from({ length: 9 }, (_, i) => as(`thai${i}`, ['Thai'])), as('eth', ['Ethiopian']), as('mex', ['Mexican'])];
    const cards = mixMeals(deck, pool, { cuisines: ['Thai', 'Ethiopian', 'Mexican'] }, (p) => (p.id.startsWith('thai') ? 90 : 10));
    expect(new Set(cards.flatMap(cuisinesOf))).toEqual(new Set(['Thai', 'Ethiopian', 'Mexican']));
    expect(cards).toHaveLength(12);
    expect(mixMeals(deck, pool, { cuisines: ['Thai', 'Klingon'] }, () => 1).flatMap(cuisinesOf)).toEqual(['Thai', 'Thai']);
  });
  it.each([2, -2])('treats a place with no label like one with another cuisine (pull %i)', (pull) => {
    const i = input({ kinds: kindsAfter(as('x', ['Mexican']), pull) });
    expect(placeScore(i, as('a'))).toBeCloseTo(placeScore(i, as('b', ['Thai'])));
    expect(Math.sign(placeScore(i, as('c', ['Mexican'])) - placeScore(i, as('a')))).toBe(Math.sign(pull));
  });
  it('lets what someone liked at an unlabeled place count for labeled ones of the same kind', () => {
    const p = as('ramen bar', undefined, 'noodles'), labeled = as('b', ['Ramen'], 'noodles');
    expect(placeScore(input({ kinds: kindsAfter(p, 2) }), labeled)).toBeGreaterThan(placeScore(input(), labeled));
  });
  it('gives the liked cuisine as the reason, and only that one', () => {
    const i = input({ kinds: { 'cuisine:chinese': 0.9, 'cuisine:thai': 0, 'cuisine:burger': 0.9, 'cuisine:fast food': 0.9 } });
    expect(reasonFor(i, as('a', ['Chinese', 'Thai']))).toBe('Fits your taste for Chinese food');
    expect(reasonFor(i, as('a', ['Burger']))).toBe('Fits your taste for burgers');
    expect(reasonFor(i, as('a', ['Fast Food']))).toBe('Fits your taste for fast food');
    expect(reasonFor({ ...i, mode: 'local' }, as('a', ['Chinese']))).not.toContain('taste');
  });
  it('puts a cuisine picked for the day ahead of a friend’s favorite, and leaves other days alone', () => {
    const friend = { id: 'f', name: 'Bo', privacy: 'everyone', taste: {} } as never, liked = as('liked'), thai = as('thai', ['Thai']);
    const i = input({ trust: { f: { food: 'high' } }, world: { ...input().world, user: () => friend, friendIds: new Set(['f']), ratings: (id) => [{ userId: 'f', placeId: id, score: id === 'liked' ? 9.5 : 7 }] } });
    expect(placeScore(i, thai)).toBeLessThan(placeScore(i, liked));
    expect(placeScore({ ...i, cuisines: ['Thai'] }, thai)).toBeGreaterThan(placeScore({ ...i, cuisines: ['Thai'] }, liked));
  });
  it('learns them from a ranked place', () => {
    const p = cityData(NY)!.places.find((x) => cuisinesOf(x)[0] === 'Thai')!, s = useStore.getInitialState();
    expect(learnKinds(signalsFrom({ ...s, ranking: { great: [p.id], fine: [], no: [] }, when: { [p.id]: at } }, place), at)['cuisine:thai']).toBeGreaterThan(0.4);
  });
});

it('finds stadium tours', () => {
  const names = (c: string, q: string) => findPlaces(cityData(c)!.places, { ...NO_FILTERS, q }, 'best', { scoreOf: () => 6, hoodName: (id) => hood(id).name }).list.map((p) => p.name);
  expect(names(NY, 'stadium tours')).toEqual(expect.arrayContaining(['Yankee Stadium', 'Citi Field', 'Madison Square Garden']));
  expect(names('philadelphia-pa', 'stadium tours')).toEqual(expect.arrayContaining(['Citizens Bank Park', 'Lincoln Financial Field']));
});

it('tells chains from places that only share a name', () => {
  const code = `import sys; sys.path.insert(0, 'scripts/places')
from chains import chain, paperwork
yes = [("Burger King #12", 'TX'), ("Lucille's", 'CA'), ("Fogo de Chão Brazilian Steakhouse", 'NY'), ("P.F. Chang's China Bistro", 'NV'), ("Golden Corral Buffet & Grill", 'TX')]
no = [("Hamburger King", 'TX'), ("Lucille's", 'TX'), ("Wendy's House Wine Shop & Cafe", 'NC'), ("Golden Chicken", 'NY'), ("Margaritas Mexican Restaurant", 'OH')]
assert all(chain(*x) for x in yes) and not any(chain(*x) for x in no)
assert paperwork('Dc Auto Tags Llc') and not paperwork('Philly Bagels Llc') and not paperwork('Sakura Inc', 'Japanese') and not paperwork('Lincoln')`;
  execFileSync('python3', ['-B', '-c', code], { cwd: new URL('..', import.meta.url).pathname });
});

describe('long lists', () => {
  it('are worked through completely and in order, and can be stopped', async () => {
    const list = Array.from({ length: 105 }, (_, i) => i), seen: number[] = [], stopped: number[] = [];
    inSlices(list, (x) => stopped.push(x))();
    await new Promise<void>((done) => { inSlices(list, (x) => seen.push(x), done, 0.01); });
    expect(seen).toEqual(list);
    expect(stopped).toEqual([]);
  });
});
