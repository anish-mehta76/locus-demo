import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity, place } from '@/data';
import { checkLine, earlyNote } from '@/logic/day-pages';
import { checkNote } from '@/logic/hours';
import { bestOrder, isMeal, layOut, planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { choiceMakers, type Choice } from '@/logic/options';
import { nightOf } from '@/logic/timing';
import type { Place } from '@/types';

const BIG = ['new-york-ny', 'boston-ma', 'chicago-il'], ALL = [...BIG, 'pittsburgh-pa', 'bozeman-mt'];
beforeAll(async () => { await Promise.all(ALL.map(loadCity)); });
const day: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit' };
const scoreOf = (p: Place) => 50 + p.fame * 6;
const plan = (c: string, o: Partial<DayOptions> = {}, extra: Partial<Parameters<typeof planDay>[0]> = {}) => { const d = cityData(c)!; return planDay({ places: d.places, hoods: d.hoods, scoreOf, options: { ...day, travel: c === 'bozeman-mt' ? 'car' : 'transit', ...o }, ...extra })!; };
const at = (s: { placeId: string }) => place(s.placeId)!, last = (p: Plan) => p.stops[p.stops.length - 1];

describe('a day that runs to 10 pm', () => {
  it.each(ALL)('fills the evening in %s', (c) => {
    const p = plan(c), dinner = p.stops.find((s) => s.meal === 'dinner')!;
    expect(day.end - last(p).leave).toBeLessThanOrEqual(105);
    expect(dinner.arrive).toBeGreaterThanOrEqual(18 * 60);
    expect(p.stops.length).toBeLessThanOrEqual(9);
    // Nothing is padded: the longest gap is a breather before dinner.
    p.stops.slice(1).forEach((s, i) => expect(s.arrive - p.stops[i].leave - s.travelFromPrev).toBeLessThanOrEqual(60));
    for (const s of p.stops.slice(p.stops.indexOf(dinner) + 1)) expect(nightOf(at(s)), at(s).name).toBeTruthy();
  });
  it('does it for every kind of day on offer', () => {
    const d = cityData('boston-ma')!, out: Choice[] = [];
    for (const f of choiceMakers({ places: d.places, hoods: d.hoods, scoreOf, options: { ...day, weekday: 0 }, picked: [] })) { const c = f(out); if (c) out.push(c); }
    expect(out.length).toBeGreaterThanOrEqual(5);
    for (const c of out) expect(last(c.plan).leave, c.title).toBeGreaterThanOrEqual(20 * 60 + 15);
  });
  it('leaves shorter days alone', () => {
    expect(last(plan('chicago-il', { end: 840 })).leave).toBeLessThanOrEqual(840);
    const early = plan('chicago-il', { end: 1170 });
    expect(early.stops.find((s) => s.meal === 'dinner')!.arrive).toBeLessThanOrEqual(18 * 60 + 15);
  });
  it('keeps its times when someone moves things around', () => {
    const p = plan('boston-ma'), again = layOut(p.stops.map(at), day), dinner = (x: Plan) => x.stops.find((s) => s.meal === 'dinner')!.arrive;
    expect(dinner(again)).toBe(dinner(p));
    expect(last(bestOrder(p.stops.map(at), day)!).leave).toBe(last(p).leave);
  });
});

describe('opening days', () => {
  it('never plans a place on a day or at a time it is closed', () => {
    for (const c of BIG) for (const weekday of [0, 1]) for (const s of plan(c, { weekday }).stops) {
      const p = at(s);
      expect(p.closedDays, p.name).not.toContain(weekday);
      expect(s.arrive >= p.open && s.leave <= p.close, p.name).toBe(true);
    }
  });
  it('won’t, even when it’s the best place by far', () => {
    const d = cityData('new-york-ny')!, star = d.places.find((p) => p.kind === 'museum' && p.hoursKnown)!, shut = { ...star, closedDays: [0] }, places = d.places.map((p) => (p === star ? shut : p));
    const has = (weekday: number) => plan('new-york-ny', { weekday }, { places, scoreOf: (p) => (p === shut ? 400 : scoreOf(p)) }).stops.some((s) => s.placeId === star.id);
    expect(has(6)).toBe(true);
    expect(has(0)).toBe(false);
  });
  it('picks the one with listed hours when two are as good', () => {
    const d = cityData('new-york-ny')!, a = d.places.find((p) => p.kind === 'museum' && !p.closedDays.includes(6))!, twin = { ...a, id: 'twin', hoursKnown: true }, guess = { ...a, hoursKnown: undefined };
    const got = plan('new-york-ny', {}, { places: [...d.places.filter((p) => p !== a), guess, twin], scoreOf: (p) => (p === guess || p === twin ? 200 : scoreOf(p)) }).stops.map((s) => s.placeId);
    expect(got).toContain('twin');
  });
});

describe('what a day says about hours', () => {
  const like = (x: Partial<Place>) => ({ kind: 'museum', name: 'X', fame: 0, demo: false, closedDays: [], ...x }) as Place;
  it('has a short note on a stop whose hours are only a guess', () => {
    expect(checkNote(like({}))).toBe('Check hours');
    expect(checkNote(like({ kind: 'theater' }))).toBe('Check what’s on');
    expect(checkNote(like({ hoursKnown: true }))).toBeUndefined();
    expect(checkNote(like({ kind: 'bridge' }))).toBeUndefined();
  });
  it('sums them up in one line for a whole day, leaving out a game', () => {
    const stop = (placeId: string, more = {}) => ({ placeId, arrive: 600, leave: 660, travelFromPrev: 0, ...more }), by: Record<string, Place> = { a: like({}), b: like({ hoursKnown: true }), c: like({}) };
    const say = (...stops: ReturnType<typeof stop>[]) => checkLine({ stops }, (id) => by[id]);
    expect(say(stop('a'), stop('b'))).toBe('Check hours for 1 stop.');
    expect(say(stop('a'), stop('c'))).toBe('Check hours for 2 stops.'); expect(say(stop('a'), stop('c'), stop('a'))).toBe('Check hours before you go.');
    expect(say(stop('b'), stop('c', { game: { name: 'G' } }))).toBeUndefined();
  });
  it('says so when a day stops early', () => {
    const p = (leave: number): Plan => ({ stops: [{ placeId: 'a', arrive: 600, leave, travelFromPrev: 0 }], areas: [], travelTotal: 0, travelToEnd: 0, spend: 0 });
    expect(earlyNote(p(1170), day)).toBe('Done by 7:30 pm, so your evening’s free.');
    expect(earlyNote(p(1260), day)).toBeUndefined();
  });
  it('still plans a town with nothing open late', () => {
    const d = cityData('bozeman-mt')!, places = d.places.filter((p) => !nightOf(p)), p = plan('bozeman-mt', {}, { places });
    expect(isMeal(at(last(p)))).toBe(true);
    expect(earlyNote(p, day)).toBeTruthy();
  });
});
