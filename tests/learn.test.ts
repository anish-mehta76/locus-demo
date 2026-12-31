import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
import { COMPANY, companyLift } from '@/config/company';
import { LEARN } from '@/config/rules';
import { loadCity, place, placesIn } from '@/data';
import { confidenceOf, dayConfidence } from '@/logic/confidence';
import { evidenceFrom, learnKinds, learnTaste, nextPair, signalsFrom, tasteTrend, type History, type Signal } from '@/logic/learn';
import { emptyRanking } from '@/logic/ranking';
import { placeScore, reasonFor, type ScoreInput } from '@/logic/score';
import { blank, citiesInUse, stampUndated, useStore } from '@/store';
import { carryOver, savedPlaces } from '@/store/carry-over';
import { CATEGORIES, COMPANIES, type Place, type Taste } from '@/types';

const DAY = 864e5, NOW = Date.UTC(2026, 11, 1), FH = 'new-york-ny:forest-hills', AST = 'new-york-ny:astoria';
const neutral = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
let all: Place[];
beforeAll(async () => { await loadCity('new-york-ny'); all = placesIn([FH, AST]); });
const one = (f: (p: Place) => boolean) => all.find(f)!, of = (c: string) => one((p) => p.category === c);
const history = (x: Partial<History> = {}): History => ({ favorites: [], least: [], swipes: {}, wants: [], checkins: [], ranking: emptyRanking(), when: {}, visits: {}, duels: [], ...x });
const world: ScoreInput['world'] = { viewerId: 'me', user: () => undefined, mine: [], ratings: () => [], friendIds: new Set(), blockedIds: new Set(), isLocal: () => false };
const input = (x: Partial<ScoreInput> = {}): ScoreInput => ({ world, taste: neutral, trust: {}, swipes: {}, mode: 'mix', ...x });

describe('learning taste', () => {
  it('fades, and drifts back to neutral', () => {
    const s: Signal[] = [{ category: 'food', pull: 2, at: NOW }], at = (days: number) => learnTaste(s, {}, {}, NOW + days * DAY).food;
    expect(at(0)).toBe(83);
    expect(at(LEARN.halfLifeDays)).toBe(75);
    expect(at(LEARN.halfLifeDays * 12)).toBe(50);
  });
  it('lets new habits outweigh old ones', () => {
    const s: Signal[] = [{ category: 'stage', pull: -2, at: NOW - 700 * DAY }, { category: 'stage', pull: 1, at: NOW }];
    expect(learnTaste(s, {}, {}, NOW).stage).toBeGreaterThan(55);
  });
  it('starts from a score set by hand, then moves with later signals only', () => {
    const o = { museums: 30 }, at = { museums: NOW - 10 * DAY };
    const later: Signal = { category: 'museums', pull: 2, at: NOW }, before: Signal = { category: 'museums', pull: 2, at: NOW - 20 * DAY };
    expect(learnTaste([before], o, at, NOW).museums).toBe(30);
    const moved = learnTaste([before, later], o, at, NOW).museums;
    expect(moved).toBeGreaterThan(40); expect(moved).toBeLessThan(60);
    expect(learnTaste([later], o, {}, NOW).museums).toBe(30);
  });
  it('reads saves, returns and rankings, and forgets them when undone', () => {
    const p = of('food'), get = (x: Partial<History>) => learnTaste(signalsFrom(history(x), place), {}, {}, NOW).food;
    const saved = get({ wants: [p.id] }), been = get({ checkins: [p.id] }), back = get({ checkins: [p.id], visits: { [p.id]: [NOW, NOW] } }), loved = get({ ranking: { great: [p.id], fine: [], no: [] } });
    expect(saved).toBeGreaterThan(50); expect(back).toBeGreaterThan(been); expect(loved).toBeGreaterThan(saved);
    expect(get({ ranking: { great: [], fine: [], no: [p.id] }, swipes: { [p.id]: 'like' } })).toBeLessThan(50);
    expect(get({})).toBe(50);
  });
  it('learns from a comparison, but only about what differs', () => {
    const a = of('food'), b = of('parks'), c = one((p) => p.category === 'food' && p.kind !== a.kind);
    const t = learnTaste(signalsFrom(history({ duels: [{ win: a.id, lose: b.id, at: NOW }] }), place), {}, {}, NOW);
    expect(t.food).toBeGreaterThan(50); expect(t.parks).toBeLessThan(50);
    const s = signalsFrom(history({ duels: [{ win: a.id, lose: c.id, at: NOW }] }), place), k = learnKinds(s, NOW);
    expect(learnTaste(s, {}, {}, NOW)).toEqual(neutral);
    expect(k[a.kind]).toBeGreaterThan(0); expect(k[c.kind]).toBeLessThan(0);
  });
  it('says what changed lately, only with a before to compare', () => {
    const old = [1, 1, 1, 1, 1].map((): Signal => ({ category: 'food', pull: 1, at: NOW - 100 * DAY }));
    const recent: Signal[] = [{ category: 'stage', pull: 2, at: NOW - DAY }, { category: 'shopping', pull: -2, at: NOW - DAY }];
    expect(tasteTrend([...old, ...recent], {}, {}, NOW)).toBe('Lately: more live shows, less shopping.');
    expect(tasteTrend(recent, {}, {}, NOW)).toBeNull();
    expect(tasteTrend(old, {}, {}, NOW)).toBeNull();
  });
});

describe('asking which one', () => {
  it('offers different kinds from one category, and never repeats', () => {
    const ids = [...all.filter((p) => p.category === 'food').slice(0, 12), ...all.filter((p) => p.category === 'parks').slice(0, 4)].map((p) => p.id), d = history({ checkins: ids });
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const [a, b] = nextPair(d, place)!, key = [a.id, b.id].sort().join();
      expect(a.category).toBe(b.category); expect(a.kind).not.toBe(b.kind); expect(seen.has(key)).toBe(false);
      seen.add(key); d.duels.push({ win: a.id, lose: b.id, at: NOW });
    }
    const same = all.filter((p) => p.kind === of('food').kind).slice(0, 3).map((p) => p.id);
    expect(nextPair(history({ checkins: same }), place)).toBeNull();
    expect(nextPair(history({ checkins: [of('food').id, of('parks').id] }), place)).toBeNull();
  });
});

describe('scoring', () => {
  it('uses kinds, company and the whole party', () => {
    const p = of('museums'), base = placeScore(input(), p);
    expect(placeScore(input({ kinds: { [p.kind]: 0.8 } }), p)).toBeGreaterThan(base);
    expect(placeScore(input({ kinds: { [p.kind]: 0.8 }, mode: 'local' }), p)).toBe(placeScore(input({ mode: 'local' }), p));
    for (const c of COMPANIES) { expect(Math.sign(placeScore(input({ company: c }), p) - base)).toBe(Math.sign(companyLift(p, c))); }
    const keen = input({ taste: { ...neutral, museums: 95 } }), pal = (museums: number) => [{ name: 'Bob', taste: { ...neutral, museums } }];
    const bored = placeScore({ ...keen, party: pal(10) }, p), glad = placeScore({ ...keen, party: pal(95) }, p);
    expect(bored).toBeLessThan(glad);
    // Worse than the plain average: the one who'd hate it counts for more.
    expect(bored).toBeLessThan(placeScore(input({ taste: { ...neutral, museums: 52.5 } }), p));
    expect(reasonFor({ ...keen, party: pal(95) }, p)).toBe('You and Bob both like museums and history');
    expect(reasonFor(input({ party: pal(95) }), p)).toBe('One for Bob, who likes museums and history');
  });
});

describe('confidence', () => {
  it('rests on what the person has told us', () => {
    const p = of('food'), none = evidenceFrom([]), much = evidenceFrom([{ category: p.category, kind: p.kind, pull: 2 }, { category: p.category, kind: p.kind, pull: -2 }]);
    expect(confidenceOf(input(), p, none)!.level).toBe('guess');
    expect(confidenceOf(input(), p, much)!.level).toBe('strong');
    expect(confidenceOf(input({ mode: 'local' }), p, much)).toBeNull();
    const day = dayConfidence(input(), [p, of('museums')], much)!;
    expect(day.unknown).toEqual(['museums']);
    expect(day.why).toBe('Based on what you’ve told us about food. Still guessing on museums and history.');
    expect(dayConfidence(input({ mode: 'local' }), [p], much)).toBeNull();
  });
});

describe('the store', () => {
  beforeEach(() => useStore.getState().set(blank));
  const S = () => useStore.getState();
  it('dates what it is told, whichever way it comes in', () => {
    const [a, b, c, d] = all.map((p) => p.id);
    S().swipe(a, 'like'); S().toggleWant(b); S().set({ favorites: [c], overrides: { food: 80 } }); S().set({ ranking: { great: [d], fine: [], no: [] } });
    for (const id of [a, b, c, d]) expect(S().when[id]).toBeGreaterThan(0);
    expect(S().overrideAt.food).toBeGreaterThan(0);
    S().set({ overrides: {} });
    expect(S().overrideAt).toEqual({});
  });
  it('dates old saves once', () => {
    const [a, b] = all.map((p) => p.id);
    useStore.setState({ favorites: [a, b], when: { [b]: 5 }, overrides: { food: 90 } });
    stampUndated();
    const first = S().when;
    expect(first[a]).toBeGreaterThan(5); expect(first[b]).toBe(5); expect(S().overrideAt.food).toBeGreaterThan(0);
    stampUndated();
    expect(S().when).toBe(first);
  });
  it('counts returns, including to places from before visits were kept', () => {
    const [a, b] = all.map((p) => p.id);
    S().checkIn(a); S().revisit(a);
    expect(S().visits[a]).toHaveLength(2);
    useStore.setState({ checkins: [a, b] }); S().revisit(b);
    expect(S().visits[b]).toHaveLength(2);
  });
  it('moves a preferred place above the one it beat, within a pile and a category', () => {
    const [a, b, c, d] = all.filter((p) => p.category === 'food').map((p) => p.id), park = of('parks').id;
    useStore.setState({ ranking: { great: [a, b, c], fine: [d], no: [] } });
    S().prefer(c, a);
    expect(S().ranking.great).toEqual([c, a, b]);
    S().prefer(c, b); S().prefer(d, a);
    expect(S().ranking).toEqual({ great: [c, a, b], fine: [d], no: [] });
    expect(S().duels).toHaveLength(3);
    useStore.setState({ ranking: { great: [a, b, park], fine: [], no: [] } });
    S().prefer(park, a);
    expect(S().ranking.great).toEqual([a, b, park]);
  });
  it('carries it all over when places get new ids', () => {
    const [a, b] = all.map((p) => p.id);
    useStore.setState({ checkins: ['old'], when: { old: 7, gone: 8 }, visits: { old: [7, 9] }, duels: [{ win: 'old', lose: b, at: 9 }, { win: 'gone', lose: b, at: 9 }] });
    expect(savedPlaces(S())).toContain('gone');
    const next = carryOver(S(), { places: { old: a }, hoods: {} }, (id) => id, place);
    expect(next).toMatchObject({ when: { [a]: 7 }, visits: { [a]: [7, 9] }, duels: [{ win: a, lose: b, at: 9 }] });
    S().set(next);
    expect(S().when).toEqual({ [a]: 7 });
  });
});

describe('cities loaded at startup', () => {
  it('leaves out the placeholder home until someone sets up, so a shared day opens offline', () => {
    const d = useStore.getInitialState();
    expect(citiesInUse({ ...d, onboarded: false })).toEqual([]);
    expect(citiesInUse({ ...d, onboarded: true })).toEqual([d.homeHood.split(':')[0]]);
  });
  it('covers every saved place, tips included, so none is taken for closed', () => {
    const d = { ...useStore.getInitialState(), onboarded: false, tips: { 'chicago-il~a': 'Sit outside' }, wants: ['boston-ma~b'] };
    expect(citiesInUse(d as never).sort()).toEqual(['boston-ma', 'chicago-il']);
  });
});

describe('a saved day when a place leaves the map', () => {
  it('loses that stop, not the whole day', () => {
    const [a, b, c] = all.filter((p) => !p.path), options = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'walk' } as const;
    const stop = (placeId: string) => ({ placeId, arrive: 700, leave: 730, travelFromPrev: 5 });
    const trip = { id: 't', title: 'x', cityId: 'new-york-ny', hoodIds: [], mode: 'mix', options, swipes: {}, must: ['gone'], later: [], plan: { stops: [stop(a.id), stop('gone'), stop(b.id), stop(c.id)], areas: [], travelTotal: 15, travelToEnd: 0, spend: 0 } };
    const run = (t: object) => carryOver({ ...useStore.getInitialState(), trips: [t] } as never, { places: {}, hoods: {} }, (id) => id, place).trips!;
    const [now] = run(trip);
    expect(now.plan.stops.map((s) => s.placeId)).toEqual([a.id, b.id, c.id]);
    expect(now.must).toEqual([]);
    now.plan.stops.slice(1).forEach((s, i) => expect(s.arrive).toBeGreaterThanOrEqual(now.plan.stops[i].leave));
    expect(run({ ...trip, plan: { ...trip.plan, stops: [stop('gone')] } })).toEqual([]);
  });
});

it('learns a cuisine from positive signals and respects an explicit choice', () => {
  const p = { ...of('food'), more: { cuisine: ['Chinese'] } };
  const kinds = learnKinds([{ cuisines: ['Chinese'], pull: 4, at: NOW }], NOW);
  const base = placeScore(input(), p);
  expect(placeScore(input({ kinds }), p)).toBeGreaterThan(base);
  expect(placeScore(input({ cuisines: ['Chinese'] }), p)).toBeGreaterThan(base);
  expect(placeScore(input({ cuisines: ['Italian'] }), p)).toBe(base);
});
