import { beforeAll, describe, expect, it } from 'vitest';
import { COMFORTABLE } from '@/config/arc';
import { cityData, loadCity, place } from '@/data';
import { sampleRatings, sampleUser } from '@/data/people';
import { bestOrder, isMemorable, isUnexpected, layOut, planDay, stopTarget, type DayOptions, type Plan } from '@/logic/itinerary';
import { choiceMakers, type Choice } from '@/logic/options';
import { decodePlan, encodePlan } from '@/logic/share';
import { placeScore, type ScoreInput } from '@/logic/score';
import { dayIntro, whyStops } from '@/logic/why';
import { CATEGORIES, COMPANIES, type Company, type Place, type Taste } from '@/types';

const CITIES = ['new-york-ny', 'chicago-il', 'bozeman-mt'], CHI = 'chicago-il';
beforeAll(async () => { await Promise.all(CITIES.map(loadCity)); });
const day: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit' };
const score: ScoreInput = {
  world: { viewerId: 'me', user: sampleUser, mine: [], ratings: (id) => sampleRatings(place(id)!), friendIds: new Set(), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h },
  taste: Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste, trust: {}, swipes: {}, mode: 'mix',
};
const plans = new Map<string, Plan>();
const plan = (c: string, o: Partial<DayOptions> = {}) => {
  const key = c + JSON.stringify(o), d = cityData(c)!;
  if (!plans.has(key)) plans.set(key, planDay({ places: d.places, hoods: d.hoods, scoreOf: (p) => placeScore(score, p), options: { ...day, ...o } })!);
  return plans.get(key)!;
};
const stopsOf = (p: Plan) => p.stops.map((s) => place(s.placeId)!);
/** Three made-to-order places a short walk apart, always open. */
const trio = (kinds: [string, Place['category'], number][]) => {
  const base = cityData(CHI)!.places.find((p) => !p.path)!;
  return kinds.map(([kind, category, minutes], i): Place => ({ ...base, id: `x${i}`, name: `Place ${i}`, kind, category, minutes, lat: base.lat + i * 0.002, open: 0, close: 1440, closedDays: [], fame: 0, more: undefined }));
};

describe('the shape of a day', () => {
  it('opens somewhere comfortable when the day starts in the morning', () => {
    for (const c of CITIES) expect(COMFORTABLE.has(stopsOf(plan(c))[0].kind), c).toBe(true);
  });
  it('ends with an evening', () => {
    for (const p of CITIES.map((c) => plan(c))) expect(isMemorable(stopsOf(p).at(-1)!, p.stops.at(-1)!)).toBe(true);
  });
  it('survives the final reordering', () => {
    const [cafe, books, bar] = trio([['coffee', 'food', 30], ['books', 'shopping', 40], ['wine bar', 'drinks', 60]]);
    const o = { ...day, start: 660, end: 1320 };
    for (const mix of [[bar, books, cafe], [books, cafe, bar]]) expect(bestOrder(mix, o)!.stops.map((s) => s.placeId)).toEqual([cafe.id, books.id, bar.id]);
  });
});

describe('a day of the unexpected', () => {
  const odd = (p: Plan) => stopsOf(p).filter(isUnexpected).length;
  it('is built around places you might not think of, and only when asked for', () => {
    for (const c of ['new-york-ny', CHI]) { const p = plan(c, { surprise: true }); expect(odd(p), c).toBeGreaterThanOrEqual(3); expect(odd(p), c).toBeGreaterThan(odd(plan(c))); }
  });
  it('is one of the kinds of day on offer, and the only one that says so', () => {
    const d = cityData(CHI)!, out: Choice[] = [];
    for (const f of choiceMakers({ places: d.places, hoods: d.hoods, scoreOf: (p) => placeScore(score, p), options: day, picked: [] })) { const c = f(out); if (c) out.push(c); }
    expect(out.filter((c) => c.surprise).map((c) => c.title)).toEqual(['Something unexpected']);
    for (const c of out) expect(whyStops(c.plan, place, { ...day, surprise: c.surprise }, score).some((w) => w.role === 'explore'), c.title).toBe(!!c.surprise);
  });
  it('travels with a shared link', () => {
    const send = (options: DayOptions) => decodePlan(encodePlan({ title: 'x', cityId: CHI, options, plan: plan(CHI) }), () => true)!.options.surprise;
    expect(send({ ...day, surprise: true })).toBe(true);
    expect(send(day)).toBeUndefined();
  });
});

describe('who it’s for', () => {
  const run = (company?: Company) => plan(CHI, { company });
  it('puts fewer stops in an easy day and leaves room between them', () => {
    expect(stopTarget({ ...day, company: 'easy' })).toBeLessThan(stopTarget({ ...day, company: 'group' }));
    expect(stopTarget({ ...day, company: 'group' })).toBeLessThan(stopTarget(day));
    expect(run('easy').stops.length).toBeLessThan(run().stops.length);
    const { stops } = run('easy');
    stops.slice(1).forEach((s, i) => { if (!s.resume && !stops[i].resume) expect(s.arrive - stops[i].leave - s.travelFromPrev).toBeGreaterThanOrEqual(20); });
  });
  it('keeps the room when someone arranges the day themselves', () => {
    const list = trio([['books', 'shopping', 40], ['gallery', 'museums', 40]]), gap = (company?: Company) => { const [a, b] = layOut(list, { ...day, company }).stops; return b.arrive - a.leave; };
    expect(gap('easy')).toBeGreaterThanOrEqual(gap() + 15);
  });
  it('still fits inside the day and opening hours', () => {
    for (const company of COMPANIES) run(company).stops.forEach((s) => { const p = place(s.placeId)!; expect(s.arrive).toBeGreaterThanOrEqual(p.open); expect(s.leave).toBeLessThanOrEqual(Math.min(p.close, day.end)); });
  });
});

describe('why each stop is there', () => {
  it('gives every stop a role and its own reason', () => {
    for (const c of CITIES) for (const s of [score, undefined]) {
      const w = whyStops(plan(c), place, day, s);
      expect(w).toHaveLength(plan(c).stops.length);
      w.forEach((x, i) => { expect(x.why.length).toBeGreaterThan(15); expect(x.why).toMatch(/\.$/); if (i) expect(x.why).not.toBe(w[i - 1].why); });
      expect(new Set(w.map((x) => x.why)).size).toBe(w.length);
    }
  });
  it('only claims a role that is true where the stop sits now', () => {
    const list = trio([['coffee', 'food', 30], ['books', 'shopping', 40], ['wine bar', 'drinks', 60]]), at = (id: string) => list.find((p) => p.id === id);
    const roles = (order: Place[], o = day) => whyStops(layOut(order, o), at, o).map((w) => w.role);
    const [cafe, books, bar] = list;
    expect(roles([cafe, books, bar])).toEqual(['open', 'along', 'along']); // the bar is over by lunchtime, so it's no ending
    expect(roles([cafe, books, bar], { ...day, start: 1050 })).toEqual(['along', 'along', 'finish']); // coffee at 5:30 pm is no morning start
    expect(roles([cafe, books, bar], { ...day, surprise: true })).toEqual(['open', 'explore', 'along']); // only a day that asked for it says so
    expect(roles([books, bar, cafe])).not.toContain('open');
    expect(roles([books, bar, cafe], { ...day, surprise: true })).not.toContain('explore'); // first, so not in the middle
  });
  it('states facts that match the plan', () => {
    const p = plan(CHI), w = whyStops(p, place, day, score);
    w.forEach((x, i) => { const m = /It’s about (\d+) min/.exec(x.why); if (m) expect(+m[1]).toBe(p.stops[i].travelFromPrev); const n = /is only (\d+) min on/.exec(x.why); if (n) expect(+n[1]).toBe(p.stops[i + 1].travelFromPrev); });
  });
  it('introduces the day by what is really in it', () => {
    const names = stopsOf(plan(CHI)).map((p) => p.name), text = dayIntro(plan(CHI), place, day);
    expect(text).toContain(names[0]);
    expect(text).toContain(names.at(-1)!);
    expect(dayIntro(plan(CHI), place, { ...day, company: 'date' })).toContain('for two');
    expect(dayIntro({ stops: [] }, place, day)).toBe('');
  });
});
