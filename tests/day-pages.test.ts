import { describe, expect, it } from 'vitest';
import { dayCost, lateNote, mergeDays, pageAt, span, spread, times, wander, when, wrongWith } from '@/logic/day-pages';
import type { DayOptions, Plan, Stop } from '@/logic/itinerary';
import type { Place } from '@/types';

const d = (id: string, v = 1) => ({ id, v });
describe('which day is on screen', () => {
  it('rounds to the nearest page and stays inside the list', () => {
    expect(pageAt(0, 339, 5)).toBe(0);
    expect(pageAt(170, 339, 5)).toBe(1);
    expect(pageAt(-40, 339, 5)).toBe(0);
    expect(pageAt(9999, 339, 5)).toBe(4);
    expect(pageAt(100, 0, 5)).toBe(0);
  });
  it('adds days at the end as they arrive', () => {
    const a = d('a'), one = mergeDays([], [a], false, undefined);
    expect(one).toEqual([a]);
    expect(mergeDays(one, [a, d('b')], false, 'a').map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('keeps every page while the days are worked out again', () => {
    const shown = [d('a'), d('b'), d('c')];
    expect(mergeDays(shown, [], false, 'b')).toBe(shown);
    expect(mergeDays(shown, [d('a', 2)], false, 'b')).toBe(shown);
  });
  it('leaves the day being read alone and freshens the others', () => {
    const shown = [d('a'), d('b'), d('c')], out = mergeDays(shown, [d('a', 2), d('b', 2), d('c', 2)], true, 'b');
    expect(out.map((x) => x.v)).toEqual([2, 1, 2]);
    expect(out[1]).toBe(shown[1]);
    // Once they turn the page, the day they left catches up.
    expect(mergeDays(out, [d('a', 2), d('b', 2), d('c', 2)], true, 'c').map((x) => x.v)).toEqual([2, 2, 2]);
  });
  it('keeps a day that left the list until the page is turned', () => {
    const shown = [d('a'), d('b'), d('c')], next = [shown[0], shown[2]];
    expect(mergeDays(shown, next, true, 'b').map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(mergeDays(shown, next, true, 'c').map((x) => x.id)).toEqual(['a', 'c']);
  });
  it('hands back the same list when nothing changed, so nothing redraws', () => {
    const shown = [d('a'), d('b')];
    expect(mergeDays(shown, [...shown], true, 'a')).toBe(shown);
  });
});
describe('what a day says', () => {
  const stop = (o: Partial<Stop>): Stop => ({ placeId: 'x', arrive: 600, leave: 660, travelFromPrev: 0, ...o }), game = { name: 'G', venue: 'park', date: '2099-01-02', start: 1140, minutes: 180, instant: 1 };
  const places: Record<string, Place> = { x: { price: 1 } as Place, park: { price: 2 } as Place };
  it('leaves the venue out of the cost of a game day and names the ticket', () => {
    const plan = { stops: [stop({}), stop({ placeId: 'park', game })], spend: 47 } as Plan;
    expect(dayCost(plan, (id) => places[id])).toEqual({ usd: 15, ticket: true });
    expect(dayCost({ stops: [stop({})], spend: 15 } as Plan, (id) => places[id])).toEqual({ usd: 15, ticket: false });
  });
  it('writes times without repeating am or pm', () => {
    expect(times({ arrive: 1020, leave: 1095 })).toBe('5:00 to 6:15 pm');
    expect(times({ arrive: 660, leave: 750 })).toBe('11:00 am to 12:30 pm');
    expect(times({ arrive: 1140, leave: 1320, game })).toBe('7:00 to about 10:00 pm');
    expect(when({ date: '2027-01-08', weekday: 5, start: 600, end: 1350 } as DayOptions)).toEqual({ day: 'Fri, Jan 8', hours: '10 am to 10:30 pm' });
    expect([span(0), span(55), span(60), span(75)]).toEqual(['0 min', '55 min', '1 hr', '1 hr 15 min']);
  });
  it('mentions a game that ends late without calling it a problem', () => {
    const o = { date: '2099-01-02', weekday: 5, start: 600, end: 1260 } as DayOptions, s = stop({ placeId: 'park', game, arrive: 1140, leave: 1320 });
    expect(lateNote(s, o)).toBe('Ends around 10:00 pm, after your 9:00 pm finish');
    expect(wrongWith(s, places.park, o)).toEqual([]);
    expect(wrongWith({ ...s, arrive: 1200, leave: 1380 }, places.park, o)[0]).toContain('It starts at 7:00 pm');
    expect(lateNote(s, { ...o, end: 1350 })).toBeUndefined();
  });
  it('counts free time only after travel, and after the rest of a paused walk', () => {
    expect(wander(stop({}), stop({ arrive: 700, travelFromPrev: 10 }))).toBe(30);
    expect(wander(stop({ resume: { remaining: 20, back: 5, segment: 1, point: { lat: 0, lng: 0 } } }), stop({ arrive: 700, travelFromPrev: 10 }))).toBe(5);
    expect(wander(stop({}))).toBe(0);
  });
});
it('draws seven stops in one spot without overlap, clear of the corner', () => {
  const q = spread(Array.from({ length: 7 }, () => ({ x: 290, y: 80 })), 299, 88, 11, 48);
  for (let i = 0; i < 7; i++) for (let j = 0; j < i; j++) expect(Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y)).toBeGreaterThan(20);
  for (const p of q) { expect(p.x).toBeGreaterThanOrEqual(15); expect(p.x).toBeLessThanOrEqual(284); expect(p.y).toBeLessThanOrEqual(73); expect(p.x > 299 - 48 - 11 && p.y > 88 - 48 - 11).toBe(false); }
});
