import { beforeAll, describe, expect, it } from 'vitest';
import { BEST_OF, CHALLENGES, MOST_ACTIVE } from '@/config/challenges';
import { TAGS, tagOf } from '@/config/tags';
import { CITIES, cityData, hood, loadCity, place, placesIn } from '@/data';
import { slug } from '@/data/hash';
import { sampleBeen, sampleUser, sampleWants } from '@/data/people';
import { choiceName, closest, dropped, factsFrom, friendsLine, friendsWith, hasRoom, isNews, marked, nearestFirst, offers, parse, pickedBy, picksOf, progressOf, readChallenges, spotFor, started, suggest, visibleFriends, wouldCount, type Around, type Challenge, type Friend } from '@/logic/challenges';
import { emptyRanking } from '@/logic/ranking';
import type { World } from '@/logic/ratings';
import { blank, useStore } from '@/store';
import { CATEGORIES, type Place, type Taste } from '@/types';

const NY = 'new-york-ny', FH = `${NY}:forest-hills`, DAY = 864e5, T0 = new Date(2026, 5, 10, 12).getTime(), on = (d: number) => T0 + d * DAY;
const known = (id: string) => CITIES.some((c) => c.id === id), boroughOf = (id: string) => hood(id).borough;
type Been = { visits?: Record<string, number[]>; checkins?: string[]; great?: string[]; favorites?: string[]; picks?: string[] };
const facts = ({ visits = {}, checkins = Object.keys(visits), great = [], favorites = [], picks = [] }: Been, find: (id: string) => Place | undefined = place) => factsFrom({ visits, checkins, favorites, ranking: { ...emptyRanking(), great } }, new Set(picks), find, boroughOf, FH);
const take = (id: string, marks: Record<string, number> = {}): Challenge => readChallenges({ [id]: T0, ...marks }, known)[0];
/** One visit a day, starting the day after taking it on. */
const daily = (ps: Place[], from = 1) => Object.fromEntries(ps.map((p, i) => [p.id, [on(from + i)]]));
let all: Place[], around: Around;
const some = (ok: (p: Place) => boolean, n: number, each: (p: Place) => string = (p) => p.id) => { const seen = new Set<string>(); return all.filter((p) => ok(p) && !seen.has(each(p)) && seen.size < n && seen.add(each(p))); };
beforeAll(async () => { await loadCity(NY); all = cityData(NY)!.places; const home = hood(FH); around = { home, hoods: nearestFirst(home, cityData(NY)!.hoods), placesIn: (h) => placesIn([h]), place }; });

/** For each challenge: an id, and places that finish it. */
const WAYS: Record<string, { id: string; ways: () => Place[]; more?: (p: Place[]) => Been }> = {
  kinds: { id: 'kinds', ways: () => some(() => true, 5, (p) => p.kind) },
  cuisines: { id: 'cuisines', ways: () => some((p) => tagOf(p) === 'eat' && p.more?.cuisine?.length === 1, 5, (p) => p.more!.cuisine![0]) },
  borough: { id: `borough:${NY}:queens`, ways: () => some((p) => boroughOf(p.hoodId) === 'Queens', 10) },
  area: { id: `area:${FH}`, ways: () => some((p) => p.hoodId === FH, 10) },
  best: { id: 'best:parks', ways: () => some((p) => p.kind === 'park' || p.kind === 'garden', 4), more: (p) => ({ great: p.map((x) => x.id) }) },
  friends: { id: 'friends', ways: () => some(() => true, 3), more: (p) => ({ picks: p.map((x) => x.id) }) },
  crawl: { id: 'crawl', ways: () => some((p) => p.hoodId === FH, 4, tagOf) },
  museums: { id: 'museums', ways: () => some((p) => p.category === 'museums' && tagOf(p) === 'museums', 3) },
  walks: { id: 'walks', ways: () => some((p) => p.category === 'walks', 3) },
  show: { id: 'show', ways: () => some((p) => p.kind === 'theater', 1) },
  rain: { id: 'rain', ways: () => some((p) => ['museum', 'books', 'cinema'].includes(p.kind), 3, (p) => p.kind) },
  free: { id: 'free', ways: () => some((p) => p.price === 0 && p.category === 'parks', 5) },
  again: { id: 'again', ways: () => some((p) => p.category === 'walks', 1), more: (p) => ({ favorites: p.map((x) => x.id) }) },
  fresh: { id: 'fresh', ways: () => some((p) => p.hoodId === `${NY}:astoria`, 1) },
};
describe('every challenge', () => {
  it('has a test, a real color and a real kind behind each choice', () => {
    expect(Object.keys(WAYS).sort()).toEqual(CHALLENGES.map((c) => c.id).sort());
    expect(CHALLENGES.every((c) => TAGS.includes(c.tag))).toBe(true);
    const kinds = new Set(all.map((p) => p.kind));
    for (const b of BEST_OF) { expect(b.kinds.every((k) => kinds.has(k))).toBe(true); expect(all.filter((p) => b.kinds.includes(p.kind)).every((p) => p.category === b.category)).toBe(true); }
  });
  it.each(Object.keys(WAYS))('%s counts up, finishes on the date of the last visit, and ignores visits from before', (name) => {
    const { id, ways, more } = WAYS[name], ps = ways(), c = take(id), run = (visits: Record<string, number[]>) => progressOf(c, facts({ visits, ...more?.(ps) }));
    expect(ps).toHaveLength(c.def.goal);
    const full = run(daily(ps));
    expect(full).toMatchObject({ n: c.def.goal, done: true, finished: on(c.def.goal) });
    expect(run(daily(ps.slice(0, -1)))).toMatchObject({ n: c.def.goal - 1, done: false, finished: null });
    expect(run(daily(ps, -40))).toMatchObject({ n: 0, done: false });
    // Doing more later never moves the date.
    const extra = some((p) => !ps.includes(p), 3);
    expect(run({ ...daily(ps), ...daily(extra, 60) }).finished).toBe(on(c.def.goal));
  });
});
describe('what counts', () => {
  const museums = () => some((p) => p.kind === 'museum', 4);
  it('goes by the date of the visit, not when it was logged', () => {
    const [a, b] = museums(), s = useStore.getState();
    s.set({ ...blank }); s.saveEntry({ id: 'e1', placeId: a.id, at: on(-3) }); s.saveEntry({ id: 'e2', placeId: b.id, at: on(2) });
    const d = useStore.getState();
    expect(progressOf(take('museums'), facts({ visits: d.visits, checkins: d.checkins })).places).toEqual([b]);
  });
  it('counts a place once however often they go, and a return visit after the start', () => {
    const [a] = museums();
    expect(progressOf(take('museums'), facts({ visits: { [a.id]: [on(-50), on(1), on(2), on(3)] } })).n).toBe(1);
  });
  it('treats a check-in without a date as an old one', () => expect(progressOf(take('museums'), facts({ checkins: museums().map((p) => p.id) })).n).toBe(0));
  it('knows which kinds and neighborhoods they had already been to', () => {
    const [a, b] = some((p) => p.hoodId === FH && p.kind === 'park', 2), [far] = some((p) => p.hoodId === `${NY}:astoria` && p.kind !== 'park', 1);
    const f = facts({ visits: { [a.id]: [on(-9)], [b.id]: [on(1)], [far.id]: [on(2)] } });
    expect(progressOf(take('kinds'), f).places).toEqual([far]);
    expect(progressOf(take('fresh'), f).finished).toBe(on(2));
    expect(progressOf(take('fresh'), facts({ visits: { [b.id]: [on(1)] } })).n).toBe(0); // home is never new
  });
  it('only counts the best of something once it is ranked', () => {
    const [a, b] = some((p) => p.kind === 'coffee', 2), pr = progressOf(take('best:coffee'), facts({ visits: daily([a, b]), great: [a.id] }));
    expect(pr).toMatchObject({ n: 1, places: [a], unranked: [b] });
  });
  it('counts a visit from the first day that was only written up later', () => {
    const c = parse('museums', () => true)!, p = all.find((x) => x.kind === 'museum')!, start = new Date(2026, 5, 10, 15, 0).getTime();
    const n = (at: Date) => progressOf({ ...c, start }, factsFrom({ visits: { [p.id]: [at.getTime()] }, checkins: [p.id], ranking: { great: [], fine: [], no: [] }, favorites: [] }, new Set(), place, () => undefined, FH)).n;
    expect(n(new Date(2026, 5, 10, 12))).toBe(1); // written up the next day
    expect(n(new Date(2026, 5, 10, 11, 40))).toBe(0); // tapped before starting
    expect(n(new Date(2026, 5, 9, 12))).toBe(0);
  });
  it('needs an earlier day before going back counts', () => {
    const [a] = museums(), go = (dates: number[], great = [a.id]) => progressOf(take('again'), facts({ visits: { [a.id]: dates }, great })).n;
    expect([go([on(1)]), go([on(1), on(1) + 6e4]), go([on(1), on(5)]), go([on(-5), on(5)]), go([on(-5), on(5)], [])]).toEqual([0, 0, 1, 1, 0]);
  });
  it('keeps a crawl to one neighborhood', () => {
    const here = some((p) => p.hoodId === FH, 3, tagOf), there = some((p) => p.hoodId === `${NY}:astoria`, 2, tagOf);
    expect(progressOf(take('crawl'), facts({ visits: daily([...there, ...here]) }))).toMatchObject({ n: 3, spot: FH });
  });
});
describe('never going backward', () => {
  it('keeps what counted when places leave the map, and builds on it', () => {
    const ps = some((p) => p.kind === 'museum', 3), c = take('museums', { 'museums#2': on(2) }), gone = (id: string) => (ps.slice(0, 2).some((p) => p.id === id) ? undefined : place(id));
    expect(progressOf(c, facts({ visits: daily(ps.slice(0, 2)) }, gone))).toMatchObject({ n: 2, done: false, places: [] });
    expect(progressOf(c, facts({}))).toMatchObject({ n: 2, at: on(2) }); // a map update takes them out of the saved visits too
    expect(progressOf(c, facts({ visits: daily(ps) }, gone))).toMatchObject({ n: 3, done: true, finished: on(3) });
    expect(progressOf(c, facts({ visits: daily(ps.slice(0, 2)) })).n).toBe(2); // nothing gone, nothing counted twice
  });
  it('keeps a finished one finished, with its date, after a friend goes private or a ranking changes', () => {
    expect(progressOf(take('friends', { 'friends#3': on(7) }), facts({}))).toMatchObject({ n: 3, done: true, finished: on(7) });
  });
  it('marks once, ignores leftovers from an earlier try, and does nothing after a stop', () => {
    const c = take('museums'), once = marked({ museums: T0 }, c, 1, on(1)), twice = marked(once, c, 2, on(2));
    expect(twice).toEqual({ museums: T0, 'museums#2': on(2) });
    expect(marked(twice, c, 2, on(2))).toBe(twice); expect(marked(twice, c, 1, on(1))).toBe(twice);
    expect(marked({ walks: T0 }, c, 1, on(1))).toEqual({ walks: T0 });
    expect(marked({ museums: on(5) }, c, 1, on(1))).toEqual({ museums: on(5) });
    expect(take('museums', { 'museums#3': on(-1) }).mark.n).toBe(0);
    expect(dropped({ ...twice, walks: 5 }, 'museums')).toEqual({ walks: 5 });
    expect(started(twice, 'museums', on(9))).toEqual({ museums: on(9) });
  });
  it('is news only when they were seen on the way or just finished', () => {
    expect([isNews(on(1), true, on(30)), isNews(on(1), false, on(1) + 1000), isNews(on(1), false, on(30))]).toEqual([true, true, false]);
  });
});
describe('saved ids', () => {
  it('drops anything it does not recognize', () => {
    const bad = { nope: T0, 'best': T0, 'best:sandals': T0, 'museums:x': T0, 'museums:': T0, area: T0, 'area:atlantis:middle': T0, [`area:${NY}`]: T0, [`area:${FH}:x`]: T0, constructor: T0, 'museums#2': T0, walks: 0, show: NaN, free: '5' as unknown as number };
    expect(readChallenges(bad, known)).toEqual([]);
    expect(readChallenges(undefined as never, known)).toEqual([]);
  });
  it('reads the good ones, newest first', () => {
    expect(readChallenges({ museums: T0, 'best:coffee': on(1), [`area:${FH}`]: on(2) }, known).map((c) => c.id)).toEqual([`area:${FH}`, 'best:coffee', 'museums']);
    expect(parse(`borough:${NY}:the-bronx`, known)?.key).toBe(`${NY}:the-bronx`);
  });
  it('names a choice, loaded or not', () => {
    const name = (id: string) => choiceName(parse(id, known)!, hood, cityData(NY)!.hoods);
    expect([name('best:coffee'), name(`area:${FH}`), name(`borough:${NY}:the-bronx`), name('area:boise-id:north-end')]).toEqual(['coffee shops', 'Forest Hills', 'the Bronx', 'North End']);
  });
});
describe('what to do next', () => {
  it.each(Object.keys(WAYS).filter((k) => k !== 'again' && k !== 'friends'))('%s suggests places that would really move it along', (name) => {
    const c = take(WAYS[name].id), f = facts({}), got = suggest(c, progressOf(c, f), f, around, () => 50);
    expect(got.length).toBeGreaterThan(name === 'fresh' ? 0 : 1);
    for (const p of got) expect(progressOf(c, facts({ visits: { [p.id]: [on(1)] }, great: [p.id] })).n).toBe(1);
    expect(got.every((p) => p.cityId === NY)).toBe(true);
  });
  it('never suggests somewhere they have been, or an answer they have used', () => {
    const c = take('rain'), [museum] = some((p) => p.kind === 'museum', 1), f = facts({ visits: { [museum.id]: [on(1)] } });
    expect(suggest(c, progressOf(c, f), f, around, () => 50).some((p) => p.kind === 'museum')).toBe(false);
  });
  it('suggests loved places to go back to, and friends’ picks', () => {
    const [a, b] = some((p) => p.hoodId === FH, 2), back = take('again'), f = facts({ visits: { [a.id]: [on(-9)], [b.id]: [on(-9)] }, great: [a.id], picks: [a.id, b.id, all[900].id, 'gone~1'] });
    expect(suggest(back, progressOf(back, f), f, around, () => 50)).toEqual([a]);
    expect(suggest(take('friends'), progressOf(take('friends'), f), f, around, () => 50)).toEqual([all[900]]);
  });
  it('stays in one neighborhood for a crawl', () => {
    const c = take('crawl'), f = facts({}), pr = progressOf(c, f), spot = spotFor(c, pr, f, around);
    expect(spot).toBeDefined();
    expect(suggest(c, pr, f, around, () => 50).every((p) => p.hoodId === spot)).toBe(true);
  });
  it('does not score a whole city', () => {
    let n = 0; const c = take('free'), f = facts({});
    suggest(c, progressOf(c, f), f, around, () => { n++; return 1; });
    expect(n).toBeLessThan(200);
  });
  it('picks the one closest to done', () => {
    const f = facts({ visits: daily(some((p) => p.kind === 'museum', 2)) }), rows = readChallenges({ museums: T0, cuisines: T0, walks: T0 }, known).map((c) => ({ c, pr: progressOf(c, f) }));
    expect(closest(rows)!.c.id).toBe('museums'); expect(closest([])).toBeUndefined();
  });
});
describe('friends', () => {
  const world = (friends: string[], blocked: string[] = []): World => ({ viewerId: 'me', user: sampleUser, mine: [], ratings: () => [], friendIds: new Set(friends), blockedIds: new Set(blocked), isLocal: () => false });
  const lists = (asked: string[]) => (u: { id: string }) => { asked.push(u.id); return { been: [{ id: all[0].id, score: 9.1 }], wants: [all[1].id] }; };
  it('never reads the places of someone private, blocked or not a friend', () => {
    const asked: string[] = [], got = visibleFriends(world(['u-bob', 'u-ruth', 'u-mei', 'nobody'], ['u-mei']), lists(asked)); // Ruth keeps everything private
    expect(got.map((x) => x.id)).toEqual(['u-bob']); expect(asked).toEqual(['u-bob']);
    expect(visibleFriends(world([]), lists(asked))).toEqual([]);
  });
  it('counts only what would count, and says nothing about when', () => {
    const [a, b, c] = some((p) => p.kind === 'museum', 3), [park] = some((p) => p.kind === 'park', 1), f = facts({ visits: { [a.id]: [on(1)] } }), ch = take('museums');
    const friends: Friend[] = [{ id: 'x', name: 'Bob', been: [a, b, c, park].map((p) => ({ id: p.id, score: 7 })).concat({ id: 'gone~1', score: 9 }), wants: [] }, { id: 'y', name: 'Mei', been: [{ id: park.id, score: 9 }], wants: [b.id] }];
    expect(friendsWith(friends, wouldCount(ch, progressOf(ch, f), f), place)).toEqual([{ id: 'x', name: 'Bob', n: 2 }]);
    const n = (name: string, k: number) => ({ name, n: k });
    expect([friendsLine([]), friendsLine([n('Bob', 6)]), friendsLine([n('Bob', 6), n('Mei', 2)], ' near home'), friendsLine([n('A', 3), n('B', 2), n('C', 1), n('D', 1)])]).toEqual(['', 'Bob has been to 6 that would count.', 'Bob has been to 6 that would count near home and Mei to 2.', 'A has been to 3 that would count, B to 2 and C to 1.']);
    expect([...picksOf(friends)].sort()).toEqual(['gone~1', park.id, b.id].sort());
    expect([pickedBy(friends, park.id), pickedBy(friends, b.id), pickedBy(friends, a.id)]).toEqual(['Mei gave it 9.0', 'On Mei’s list', '']);
  });
});
describe('taking one on', () => {
  const taste = (t: Partial<Taste> = {}): Taste => ({ ...(Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste), ...t });
  it('offers what can be done near home, with a reason each', () => {
    const bob = sampleUser('u-bob')!, friends: Friend[] = [{ id: bob.id, name: 'Bob', been: sampleBeen(bob, all).map((r) => ({ id: r.placeId, score: r.score })), wants: sampleWants(bob, all) }], [a] = some((p) => p.hoodId === FH, 1);
    const f = facts({ visits: { [a.id]: [on(-9)] }, great: [a.id], picks: [...picksOf(friends)] }), got = offers([], f, around, { taste: taste({ museums: 95 }), friends, inHood: hood });
    expect(got.map((o) => o.def.id).sort()).toEqual(CHALLENGES.map((c) => c.id).sort());
    for (const o of got) for (const k of o.keys.length ? o.keys : ['']) { expect(o.why(k)).toMatch(/[.]$/); expect(parse(k ? `${o.def.id}:${k}` : o.def.id, known)).not.toBeNull(); }
    expect(got.find((o) => o.def.id === 'borough')!.keys[0]).toBe(`${NY}:${slug(hood(FH).borough!)}`);
    expect(got.find((o) => o.def.id === 'again')!.why('')).toContain(a.name);
  });
  it('leaves out what is taken, and what there is not enough of', () => {
    const f = facts({}), tiny: Around = { ...around, hoods: [hood(FH)], placesIn: (h) => placesIn([h]).filter((p) => p.kind === 'park').slice(0, 2) }, s = { taste: taste(), friends: [], inHood: hood };
    const ids = offers(readChallenges({ museums: T0, 'best:coffee': T0 }, known), f, around, s);
    expect(ids.some((o) => o.def.id === 'museums' || o.def.id === 'friends' || o.def.id === 'again')).toBe(false);
    expect(ids.find((o) => o.def.id === 'best')!.keys).not.toContain('coffee');
    expect(offers([], f, tiny, s).map((o) => o.def.id)).toEqual([]);
  });
  it('stops at five going, not counting finished ones', () => {
    const row = (done: boolean) => ({ pr: { done } as never }), five = Array.from({ length: MOST_ACTIVE }, () => row(false));
    expect([hasRoom(five), hasRoom([...five.slice(1), row(true), row(true)])]).toEqual([false, true]);
  });
});
