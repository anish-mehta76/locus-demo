import { beforeAll, describe, expect, it } from 'vitest';
import { categoryOf, hoodsOf, loadCity, place, placesIn } from '@/data';
import { readHours } from '@/data/weather';
import { quickRank, sayHow } from '@/logic/after-day';
import { wrongWith } from '@/logic/day-pages';
import { km } from '@/logic/geo';
import { isMeal, layOut, planDay, type DayOptions } from '@/logic/itinerary';
import { calendarFile, leaveFor, minuteOf, momentOf, phaseOf, remindersFor, rightNow, toReview } from '@/logic/live-day';
import { dryDay, wetStops } from '@/logic/rain';
import { emptyRanking } from '@/logic/ranking';
import { isOutside, nearbySwaps } from '@/logic/swaps';
import { blank, type Trip } from '@/store';
import { SWAP } from '@/config/rules';

const B = 'boston-ma', options: DayOptions = { start: 600, end: 1320, weekday: 6, date: '2027-01-16', budget: 'medium', travel: 'walk', scope: 'near' };
const scoreOf = (p: { fame: number }) => 50 + p.fame * 10;
let trip: Trip;
beforeAll(async () => {
  await loadCity(B);
  const hoods = hoodsOf(B), plan = planDay({ places: placesIn(hoods.map((h) => h.id)), hoods, scoreOf, options })!;
  trip = { id: 't1', title: 'Saturday in Boston', cityId: B, hoodIds: plan.areas, mode: 'mix', options, swipes: {}, must: [], later: [], plan };
});
const all = () => placesIn(hoodsOf(B).map((h) => h.id)), stopsOf = () => trip.plan.stops.map((s) => place(s.placeId)!);
const at = (minute: number) => momentOf(B, '2027-01-16', minute)!;

describe('the clock where the day is', () => {
  it('goes both ways, across daylight saving too', () => {
    expect(new Date(at(600)).toISOString()).toBe('2027-01-16T15:00:00.000Z');
    expect(new Date(momentOf(B, '2027-03-14', 600)!).toISOString()).toBe('2027-03-14T14:00:00.000Z'); // clocks went forward at 2
    expect(new Date(momentOf(B, '2027-11-07', 60 * 20)!).toISOString()).toBe('2027-11-08T01:00:00.000Z');
    for (const m of [0, 600, 1439, 1500]) expect(minuteOf(trip, at(m))).toBe(m);
  });
  it('knows if a day is ahead, on or over', () => {
    const { stops } = trip.plan, last = stops[stops.length - 1].leave;
    expect([0, stops[0].arrive - 60, last - 1, last].map((m) => phaseOf(trip, at(m)))).toEqual(['ahead', 'today', 'today', 'over']);
    expect(phaseOf({ ...trip, options: { ...options, date: undefined } })).toBeUndefined();
  });
  it('says where to be and when to go', () => {
    const { plan } = trip, [a, b] = plan.stops;
    expect(rightNow(plan, a.arrive - 30)).toMatchObject({ at: undefined, next: 0 });
    expect(rightNow(plan, a.arrive)).toEqual({ at: 0, next: 1, leave: b.arrive - b.travelFromPrev });
    expect(rightNow(plan, plan.stops[plan.stops.length - 1].leave - 1)).toEqual({ at: plan.stops.length - 1 });
    expect(leaveFor(plan, 0)).toBeUndefined();
  });
});
describe('reminders', () => {
  it('come ten minutes before each time to leave, and never for the past', () => {
    const all = remindersFor(trip, place, at(0)), s = trip.plan.stops[1];
    expect(all).toHaveLength(trip.plan.stops.length);
    expect(all[1].at).toBe(at(s.arrive - s.travelFromPrev - 10));
    expect(remindersFor(trip, place, all[1].at).length).toBe(all.length - 2);
    expect(remindersFor(trip, place, at(3000))).toEqual([]);
  });
  it('warn about a game well ahead', () => {
    const plan = { ...trip.plan, stops: trip.plan.stops.map((s, i) => (i === 1 ? { ...s, game: { name: 'A at B', venue: s.placeId, date: '2027-01-16', start: s.arrive, minutes: 150, instant: at(s.arrive) } } : s)) };
    const r = remindersFor({ ...trip, plan }, place, at(0)).find((x) => x.key.endsWith('event'))!;
    expect(r.title).toContain('A at B'); expect(r.at).toBe(at(plan.stops[1].arrive - plan.stops[1].travelFromPrev - 60));
  });
  it('make a calendar file other apps can read', () => {
    const text = calendarFile(trip, place, 0)!, lines = text.split('\r\n');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(trip.plan.stops.length);
    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(trip.plan.stops.length);
    expect(text).not.toMatch(/[^\r]\n/);
  });
});
describe('swapping one stop', () => {
  it('offers up to three close by and leaves the others alone', () => {
    const stops = stopsOf(), was = layOut(stops, options).stops.map((s, i) => wrongWith(s, stops[i], options).length);
    let offered = 0;
    stops.forEach((out, i) => {
      const got = nearbySwaps({ stops, at: i, places: all(), scoreOf, options });
      offered += got.length;
      expect(got.length).toBeLessThanOrEqual(3);
      for (const x of got) {
        expect(km(out, x.place)).toBeLessThanOrEqual(SWAP.km); expect(isMeal(x.place)).toBe(isMeal(out));
        expect(x.plan.stops.map((s) => s.placeId)).toEqual(stops.map((p, k) => (k === i ? x.place.id : p.id)));
        x.plan.stops.forEach((s, k) => expect(wrongWith(s, place(s.placeId)!, options).length).toBeLessThanOrEqual(k === i ? 0 : was[k]));
      }
    });
    expect(offered).toBeGreaterThan(stops.length);
  });
});
describe('rain', () => {
  const park = () => all().find((p) => p.name === 'Boston Common') ?? all().find((p) => p.kind === 'park')!;
  it('only minds stops that are outside at the time', () => {
    const stops = [...stopsOf().filter((p) => !isOutside(p)).slice(0, 2), park()], plan = layOut(stops, options), s = plan.stops[2], chances = Array(30).fill(0);
    expect(wetStops(plan, place, Array(30).fill(90)).map((w) => w.at)).toEqual([2]);
    chances[Math.floor(s.arrive / 60) - 1] = 90; expect(wetStops(plan, place, chances)).toEqual([]);
    chances[Math.floor(s.arrive / 60)] = 70; expect(wetStops(plan, place, chances)).toEqual([{ at: 2, chance: 70 }]);
  });
  it('swaps them for somewhere dry, but never a must-see', () => {
    const stops = [...stopsOf().filter((p) => !isOutside(p)).slice(0, 2), park()], input = { places: all(), scoreOf, options, must: [] as string[] };
    const d = dryDay(stops, [2], input);
    expect(d.swaps).toHaveLength(1); expect(isOutside(d.swaps[0].to)).toBe(false); expect(d.plan!.stops.slice(0, 2).map((s) => s.placeId)).toEqual(stops.slice(0, 2).map((p) => p.id));
    expect(dryDay(stops, [2], { ...input, must: [stops[2].id] })).toMatchObject({ swaps: [], plan: null, kept: [stops[2]] });
  });
  it('reads the hours on the city’s own clock', () => {
    const h = (startTime: string, value: number | null) => ({ startTime, probabilityOfPrecipitation: { value } });
    const c = readHours([h('2027-01-15T23:00:00-05:00', 99), h('2027-01-16T09:00:00-05:00', 20), h('2027-01-16T10:00:00-05:00', null), h('2027-01-17T01:00:00-05:00', 80), h('2027-01-18T01:00:00-05:00', 99)], '2027-01-16')!;
    expect([c[9], c[10], c[25], Math.max(...c)]).toEqual([20, 0, 80, 80]);
    for (const bad of [null, {}, [], [null], [h('2027-01-20T09:00:00-05:00', 5)]]) expect(readHours(bad, '2027-01-16')).toBeNull();
  });
});
describe('how was it', () => {
  it('takes one tap, and dates the visit to the day itself', () => {
    const [a, b] = stopsOf(), d = { ...blank, trips: [trip], wants: [a.id] }, one = { ...d, ...sayHow(d, trip, a.id, 'great', at(600), categoryOf) };
    expect(one).toMatchObject({ checkins: [a.id], wants: [], visits: { [a.id]: [at(600)] }, ranking: { great: [a.id] } });
    const two = { ...one, ...sayHow(one, one.trips[0], a.id, 'no', at(600), categoryOf) };
    expect(two.ranking).toMatchObject({ great: [], no: [a.id] }); expect(two.visits[a.id]).toHaveLength(1);
    const three = { ...two, ...sayHow(two, two.trips[0], b.id, 'missed', at(700), categoryOf) };
    expect(three.checkins).toEqual([a.id]); expect(three.trips[0].after).toEqual({ [a.id]: 'went', [b.id]: 'missed' });
  });
  it('lands in the middle of its pile', () => expect(quickRank({ ...emptyRanking(), great: ['a', 'b', 'c', 'd'] }, 'x', 'great', () => 'food').great).toEqual(['a', 'b', 'c', 'x', 'd']));
  it('asks about the latest day that’s over, for a week', () => {
    expect(toReview([trip], at(700))).toBeUndefined(); expect(toReview([trip], at(2000))).toBe(trip); expect(toReview([trip], at(1440 * 9))).toBeUndefined();
    expect(toReview([{ ...trip, reviewed: true }], at(2000))).toBeUndefined();
  });
});
it('doesn’t turn a wet day into a run of coffee shops', () => {
  const parks = all().filter((p) => p.kind === 'park').slice(0, 3), d = dryDay(parks, [0, 1, 2], { places: all(), scoreOf, options, must: [] });
  expect(d.swaps.filter((x) => x.to.category === 'food').length).toBeLessThanOrEqual(1);
});
