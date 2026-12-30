import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, hood, hoodsOf, loadCity, place } from '@/data';
import { FRIENDS, sampleRatings, sampleUser } from '@/data/people';
import { tagOf } from '@/config/tags';
import { dayLabel, dealPlaces, DECK, drawOne, gaveLine, mixOf, NO_ANSWER, offered, OUTING, OUTINGS, pollGap, sampleAnswer, sampleVote, tally, turnLine, weekdayOf, type Answer, type Outing, type Turn, type Votes } from '@/logic/decide';
import { localAnswer, localDeal, localFavor, localSettle, localView, localVote, startLocal, type Local } from '@/logic/decide-local';
import { km } from '@/logic/geo';
import type { World } from '@/logic/ratings';
import { placeScore } from '@/logic/score';
import { CATEGORIES, type Place, type Taste } from '@/types';

const NY = 'new-york-ny', ASTORIA = `${NY}:astoria`, TINY = 'eagle-mountain-ut';
const world: World = { viewerId: 'me', user: sampleUser, mine: [], ratings: (id) => sampleRatings(place(id)!), friendIds: new Set(), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h };
const taste = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste, input = { world, taste, trust: {}, swipes: {}, mode: 'mix' as const };
const says = (a: Partial<Answer> = {}): Answer => ({ ...NO_ANSWER, ...a });
const dealt = (outing: Outing, answers: Answer[], more: Partial<Parameters<typeof dealPlaces>[0]> = {}, cityId = NY) => {
  const r = dealPlaces({ places: cityData(cityId)!.places, hoods: hoodsOf(cityId), outing, mix: mixOf(answers), scoreOf: (p) => placeScore(input, p), seed: 's', ...more });
  return { ...r, cards: r.ids.map((x) => place(x)!) };
};
const has = (outing: Outing, id: string, cityId = NY) => { const o = offered(outing, cityData(cityId)!.places).wants.find((x) => x.id === id)!; return (p: Place) => o.test(p); };
beforeAll(async () => { await Promise.all([NY, TINY].map(loadCity)); });

describe('the places a group swipes', () => {
  it.each(OUTINGS)('is a full, varied, repeatable dozen for %s', (o) => {
    const { cards, gave, ids } = dealt(o, [says(), says()]);
    expect(ids).toHaveLength(DECK.size);
    expect(new Set(cards.map((p) => p.name)).size).toBe(DECK.size);
    expect(gave).toEqual([]);
    expect(cards.every((p) => OUTING[o].tags.includes(tagOf(p)) || OUTING[o].kinds?.includes(p.kind))).toBe(true);
    if (offered(o, cityData(NY)!.places).nos.length > 2) expect(new Set(cards.map((p) => p.kind)).size).toBeGreaterThanOrEqual(3);
    expect(dealt(o, [says(), says()]).ids).toEqual(ids);
  });
  it('is a mix of things to do when anything goes', () => expect(new Set(dealt('any', [says(), says()]).cards.map(tagOf)).size).toBeGreaterThanOrEqual(6));
  it('never breaks a hard no, even when that leaves little', () => {
    const bars = has('any', 'drinks'), walks = has('any', 'walks');
    expect(dealt('any', [says({ nos: ['drinks'] }), says({ nos: ['walks'], wants: ['drinks'] })]).cards.some((p) => bars(p) || walks(p))).toBe(false);
    const all = offered('coffee', cityData(NY)!.places).nos.map((x) => x.id);
    expect(dealt('coffee', [says({ nos: all })]).cards.some((p) => tagOf(p) === 'cafe')).toBe(false);
  });
  it('keeps to the lowest budget and the areas chosen', () => {
    const { cards, gave } = dealt('food', [says({ budget: 3 }), says({ budget: 1 }), says({ areas: [ASTORIA] })]);
    expect(cards.every((p) => p.price <= 1)).toBe(true);
    expect(gave.includes('near') || cards.every((p) => p.hoodId === ASTORIA)).toBe(true);
  });
  it('gives way in order, and only says what it did', () => {
    const { cards, gave } = dealt('shows', [says({ budget: 1, areas: [ASTORIA] }), says()]), home = hood(ASTORIA);
    expect(cards.length).toBeGreaterThanOrEqual(DECK.enough);
    expect(['none', 'few', 'some']).toContain(gave[0]);
    expect(gave.includes('near')).toBe(cards.some((p) => p.hoodId !== ASTORIA && km(home, hood(p.hoodId)) <= DECK.nearKm));
    expect(gave.includes('city')).toBe(cards.some((p) => km(home, hood(p.hoodId)) > DECK.nearKm));
    expect(gave.includes('price')).toBe(cards.some((p) => p.price === 2));
    expect(gave).not.toContain('kind');
  });
  it('gives everyone something they asked for', () => {
    const wants = ['museums', 'outdoors', 'live', 'cafe'], { cards } = dealt('any', wants.map((w) => says({ wants: [w] })));
    for (const w of wants) expect(cards.filter(has('any', w)).length, w).toBeGreaterThanOrEqual(2);
    // One person against three still gets a look in.
    expect(dealt('food', [says({ wants: ['pizza'] }), says({ wants: ['pizza'] }), says({ wants: ['pizza'] }), says({ wants: ['curry'] })]).cards.some(has('food', 'curry'))).toBe(true);
  });
  it('leaves out places closed that day', () => {
    const { cards } = dealt('culture', [says(), says()], { weekday: 1 });
    expect(cards.some((p) => p.closedDays.includes(1))).toBe(false);
    expect(cards.length).toBeGreaterThanOrEqual(DECK.enough);
  });
  it('works in a town with a dozen places', () => {
    for (const o of OUTINGS) {
      const { cards, gave } = dealt(o, [says({ budget: 1 }), says()], {}, TINY);
      expect(cards.length, o).toBeGreaterThanOrEqual(DECK.enough);
      if (!cards.every((p) => OUTING[o].tags.includes(tagOf(p)) || OUTING[o].kinds?.includes(p.kind))) expect(gave).toContain('kind');
    }
  });
  it('brings back the near misses in another round, and nothing else from before', () => {
    const one = dealt('any', [says(), says()]), again = one.ids.slice(0, 3), two = dealt('any', [says(), says()], { seen: one.ids, again });
    expect(two.ids).toHaveLength(DECK.size);
    expect(two.ids.filter((x) => one.ids.includes(x)).sort()).toEqual([...again].sort());
  });
  it('explains itself in plain words', () => {
    const name = (id: string) => hood(id).name;
    expect(gaveLine([], 'food', {}, name)).toBeNull();
    expect(gaveLine(['none', 'near'], 'any', { budget: 2, areas: [ASTORIA] }, name)).toBe('Nothing at $$ or less in Astoria, so we looked a little further.');
    expect(gaveLine(['few', 'city', 'price'], 'food', { budget: 1, areas: [] }, name)).toBe('Only a few places are $ or less, so we looked across the city and let a few cost a bit more.');
    expect(gaveLine(['none', 'kind'], 'shows', {}, name)).toBe('No shows here to suit everyone, so we added some other kinds of place.');
  });
  it('says so when a wish costs more than someone can spend', () => {
    const { cards, gave } = dealt('food', [says({ budget: 1 }), says({ wants: ['steak'] })]);
    expect(cards.some(has('food', 'steak'))).toBe(false);
    expect(gave).toEqual(['some', 'dear']);
    expect(gaveLine(gave, 'food', { budget: 1 }, String)).toBe('Some of what you asked for costs more than the lowest budget, so we left it out.');
  });
  it('only offers what the city has', () => expect(offered('outdoors', cityData(TINY)!.places).wants.some((x) => x.id === 'beach')).toBe(false));
});

describe('where everyone agrees', () => {
  const v = (s: string): Votes => Object.fromEntries([...s].map((c, i) => [`p${i}`, c === 'y' ? 'like' : c === 'n' ? 'dislike' : 'unseen'])) as Votes, deck = ['p0', 'p1', 'p2', 'p3'];
  it('needs every yes for a match, and all but one for almost', () => expect(tally(deck, [v('yyyn'), v('yyn?'), v('yny?')])).toEqual({ matches: ['p0'], almost: ['p1', 'p2'], close: ['p1', 'p2'] }));
  it('has no "almost" for two, where it would name someone', () => expect(tally(deck, [v('yynn'), v('ynyn')])).toMatchObject({ matches: ['p0'], almost: [] }));
  it('calls nothing a match for one person', () => expect(tally(deck, [v('yyyy')]).matches).toEqual([]));
  it('draws only from the most picked, each with an even chance', () => {
    expect(drawOne(['a', 'b', 'c'], ['b', 'c', 'c'], 0)).toBe('c');
    expect([0, 0.5, 0.999].map((r) => drawOne(['a', 'b', 'c'], ['a', 'b'], r))).toEqual(['a', 'b', 'b']);
    expect([0, 0.4, 1].map((r) => drawOne(['a', 'b', 'c'], [], r))).toEqual(['a', 'b', 'c']);
  });
  it('says whose turn it is', () => {
    const p = (name: string, x: Partial<Turn> = {}): Turn => ({ name, me: false, state: 'in', answered: false, finished: false, picked: false, ...x }), me = p('Ana', { me: true });
    expect(turnLine('asking', [me, p('Bo')], true)).toEqual({ mine: true, line: 'Your turn to say what you’re after' });
    expect(turnLine('asking', [{ ...me, answered: true }, p('Bo'), p('Cy')], true)).toEqual({ mine: false, line: 'Waiting for Bo and Cy' });
    expect(turnLine('asking', [{ ...me, answered: true }, p('Bo', { state: 'out' })], true).line).toBe('Nobody else is in yet');
    expect(turnLine('asking', [{ ...me, answered: true }, p('Bo', { answered: true })], true)).toEqual({ mine: true, line: 'Ready to swipe' });
  });
  it('asks less often once things go quiet', () => expect([0, 120_000, 3_600_000].map(pollGap)).toEqual([4000, 10_000, 30_000]));
  it('reads a day where you are, not in London', () => { expect(weekdayOf('2027-01-01')).toBe(5); expect(weekdayOf(null)).toBeUndefined(); expect(dayLabel('2027-01-02', new Date(2027, 0, 1, 23))).toBe('Tomorrow'); });
});

describe('on this device', () => {
  const start = (mode: Local['mode'] = 'pass') => startLocal({ mode, owner: 'device', cityId: NY, outing: 'any', title: null, day: null, people: ['a', 'b', 'c'].map((id) => ({ id, name: id })) }), deck = ['x', 'y'];
  const swiping = () => localDeal(localAnswer(start(), 'a', says()), 1, { ids: deck, gave: [] });
  it('goes from answers to a place, keeping nobody’s swipes', () => {
    let l = swiping();
    l = localVote(l, 'a', { x: 'like', y: 'like' }); l = localVote(l, 'b', { x: 'like', y: 'dislike' });
    expect(localView(l, 'a')).toMatchObject({ stage: 'swiping', matches: [], almost: [] });
    expect(JSON.stringify(localView(l, 'c'))).not.toContain('dislike');
    l = localVote(l, 'c', { x: 'like' }); expect(l.stage).toBe('swiping');
    l = localVote(l, 'c', { y: 'like' });
    expect(l).toMatchObject({ stage: 'picking', matches: ['x'], almost: ['y'] });
    expect(JSON.stringify(l)).not.toContain('dislike');
    l = localFavor(l, 'a', 'y'); expect(localView(l, 'a').tallies).toEqual({ y: 1 }); expect(localView(l, 'b').tallies).toEqual({});
    expect(localSettle(l, 'nowhere')).toBe(l);
    l = localSettle(l, 'x');
    expect(l).toMatchObject({ stage: 'settled', place: 'x' });
    expect(l.people.some((p) => p.answer || p.favorite)).toBe(false);
  });
  it('deals once per round, takes swipes back, and ignores places not dealt', () => {
    const l = swiping();
    expect(localDeal(l, 1, { ids: ['z', 'w'], gave: [] })).toBe(l);
    expect(localVote(localVote(l, 'a', { x: 'like', nope: 'like' }), 'a', { x: null }).people[0].votes).toEqual({});
  });
  it('has sample friends who answer for themselves, the same way each time, and often agree', () => {
    const places = cityData(NY)!.places, bob = FRIENDS[0], mei = FRIENDS[1];
    for (const o of OUTINGS) { const a = sampleAnswer(bob, o, places, 's'); expect(a).toEqual(sampleAnswer(bob, o, places, 's')); expect(a.wants.length).toBeGreaterThan(0); }
    expect(sampleAnswer(bob, 'any', places, 's').wants).toContain('eat');
    let found = 0;
    for (let i = 0; i < 20; i++) {
      const { ids } = dealt('any', [says(), ...[bob, mei].map((u) => sampleAnswer(u, 'any', places, `s${i}`))], { seed: `s${i}` });
      if (tally(ids, [bob, mei].map((u) => Object.fromEntries(ids.map((x) => [x, sampleVote(u, place(x)!, `s${i}`)])))).matches.length > 1) found++;
    }
    expect(found).toBeGreaterThanOrEqual(18);
  });
});
