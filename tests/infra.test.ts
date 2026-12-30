import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CITIES, cityData, hoodsOf, loadCity, place, placesIn } from '@/data';
import { dayLine, hoursLine, hoursSource, nowAt, openState, parseLive, spansOn, tidy } from '@/logic/hours';
import { planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { decodePlan, encodePlan, MAX_LINK, plain, rebuild } from '@/logic/share';
import type { Place } from '@/types';
import { handle, readAsk, sameplace, type Env } from '../supabase/functions/place-hours/hours';

vi.mock('expo-location', () => ({ Accuracy: { Balanced: 3 } }));
const NY = 'new-york-ny', known = (id: string) => CITIES.some((c) => c.id === id);
beforeAll(async () => { await Promise.all([loadCity(NY), loadCity('chicago-il'), loadCity('shanghai')]); });
const at = (day: number, hour = 0, minute = 0) => ({ day, hour, minute });
const like = (x: Partial<Place>): Place => ({ ...cityData(NY)!.places.find((p) => p.kind === 'dinner' && !p.hoursKnown)!, demo: false, hoursKnown: undefined, ...x });

describe('how sure we are about hours', () => {
  it('never calls a guess anything but a guess', () => {
    expect(hoursSource(like({}))).toBe('typical');
    expect(hoursSource(like({ hoursKnown: true }))).toBe('listed');
    expect(hoursSource(like({ kind: 'theater' }))).toBe('unknown');
    expect(hoursSource(like({ kind: 'stadium' }))).toBe('unknown');
    expect(hoursLine(like({ open: 600, close: 1020 }))).toBe('Usually 10 am to 5 pm');
    expect(hoursLine(like({ kind: 'comedy' }))).toBe('We don’t know the hours');
    for (const p of cityData('shanghai')!.places) expect(hoursSource(p)).toBe('unknown');
    for (const p of cityData(NY)!.places) expect(openState(p, { weekday: 3, minutes: 720 })).not.toMatch(/^(open|closed)$/);
  });
  it('counts late nights as the evening before', () => {
    const bar = like({ open: 960, close: 1560, closedDays: [1] }); // 4 pm to 2 am, closed Mondays
    expect(openState(bar, { weekday: 1, minutes: 60 })).toBe('likely open'); // Sunday night
    expect(openState(bar, { weekday: 1, minutes: 1200 })).toBe('likely closed');
    expect(openState(bar, { weekday: 2, minutes: 60 })).toBe('likely closed'); // Monday night
    expect(openState(bar, { weekday: 6, minutes: 1500 })).toBe('likely open'); // a plan's 1 am
    expect(tidy({ weekday: 6, minutes: 1500 })).toEqual({ weekday: 0, minutes: 60 });
  });
});
describe('live hours', () => {
  const p = () => like({});
  it('reads split days and past midnight, across the end of the week', () => {
    const l = parseLive({ thisWeek: true, periods: [{ open: at(2, 12), close: at(2, 15) }, { open: at(2, 18), close: at(3, 1, 30) }, { open: at(6, 20), close: at(0, 2) }] })!;
    expect(dayLine(l, 2)).toBe('12 pm to 3 pm, 6 pm to 1:30 am');
    expect(dayLine(l, 3)).toBe('Closed');
    expect(openState(p(), { weekday: 2, minutes: 960 }, l)).toBe('closed');
    expect(openState(p(), { weekday: 3, minutes: 89 }, l)).toBe('open');
    expect(openState(p(), { weekday: 3, minutes: 90 }, l)).toBe('closed');
    expect(openState(p(), { weekday: 0, minutes: 60 }, l)).toBe('open'); // Saturday night
    expect(openState(p(), { weekday: 0, minutes: 120 }, l)).toBe('closed');
  });
  it('reads places that never close, and days that run right through', () => {
    for (const periods of [[{ open: { day: 0 } }], [{ open: at(1), close: at(0, 23, 59) }]]) expect(hoursLine(p(), parseLive({ periods }), 4)).toBe('Open 24 hours');
    const l = parseLive({ periods: [{ open: at(5, 18), close: at(0, 2) }] })!;
    expect(spansOn(l, 6)).toEqual([[0, 1440]]);
    expect(dayLine(l, 6)).toBe('Open 24 hours');
  });
  it('believes Google when a place has closed', () => {
    const l = parseLive({ businessStatus: 'CLOSED_PERMANENTLY', periods: null })!;
    expect(hoursLine(p(), l)).toBe('Permanently closed');
    expect(openState(p(), { weekday: 2, minutes: 720 }, l)).toBe('closed');
  });
  it('gives nothing rather than something wrong', () => {
    for (const bad of [null, 'x', {}, { periods: [] }, { periods: [{}] }, { periods: [null] }, { periods: [{ open: at(9) }] }, { periods: [{ open: at(1, 30), close: at(1, 31) }] }, { periods: [{ open: at(1, 9), close: { day: 1, hour: '17' } }] }]) expect(parseLive(bad)).toBeNull();
    expect(parseLive({ periods: [{ open: { day: 0 } }], url: 'javascript:alert(1)' })!.url).toBe('');
  });
  it('uses the clock where the place is', () => expect(nowAt(-300, new Date('2026-01-04T03:30:00Z'))).toEqual({ weekday: 6, minutes: 1350 }));
});
describe('the hours server', () => {
  const ask = { name: 'Joe’s Pizza', lat: 40.7305, lng: -74.0021 }, id = { placeId: 'new-york-ny~joe' };
  const env: Env = { key: 'k', origins: ['https://ok.example'], who: async () => 'ok', start: async () => ask };
  const post = (body: unknown, origin = 'https://ok.example') => new Request('https://s.example/', { method: 'POST', headers: { origin, 'x-forwarded-for': String(Math.random()) }, body: JSON.stringify(body) });
  const google = (places: unknown) => vi.fn(async () => new Response(JSON.stringify({ places }))) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
  const found = { displayName: { text: "Joe's Pizza Broadway" }, location: { latitude: 40.7306, longitude: -74.002 }, regularOpeningHours: { periods: [{ open: at(1, 10), close: at(1, 22) }] }, utcOffsetMinutes: -300, reviews: ['private'] };
  it('checks what it is asked', () => {
    for (const bad of [null, 'x', {}, { placeId: '' }, { placeId: 7 }, { placeId: 'x'.repeat(201) }, { name: 'Anything', lat: 1, lng: 1 }]) expect(readAsk(bad)).toBeNull();
  });
  it('only takes a match that is close and has the name', () => {
    expect(sameplace(ask, [{ ...found, displayName: { text: 'Bleecker Bagels' } }])).toBeUndefined();
    expect(sameplace(ask, [{ ...found, location: { latitude: 40.75, longitude: -74 } }])).toBeUndefined();
    expect(sameplace(ask, [found])).toBe(found);
  });
  it('passes on only what the app shows, and tells everyone not to keep it', async () => {
    const call = google([found]), r = await handle(post(id), env, call), body = await r.json();
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(Object.keys(body).sort()).toEqual(['businessStatus', 'periods', 'thisWeek', 'url', 'utcOffsetMinutes']);
    expect(parseLive(body)!.spans).toEqual([[2040, 2760]]);
    expect(JSON.stringify(body)).not.toContain('private');
    expect(call.mock.calls[0][1].headers['X-Goog-FieldMask']).not.toContain('*');
  });
  it('turns away other sites, and says when it is not set up', async () => {
    const call = google([found]);
    expect((await handle(post(id, 'https://evil.example'), env, call)).status).toBe(403);
    expect((await handle(post(id), { ...env, key: undefined }, call)).status).toBe(503);
    expect((await handle(post({ name: 1 }), env, call)).status).toBe(400);
    expect(call).not.toHaveBeenCalled();
  });
  it('never asks Google for anyone who is signed out or not on the list, or once the day is used up', async () => {
    const call = google([found]), start = vi.fn(env.start);
    expect((await handle(post(id), { ...env, start, who: async () => 'signed-out' }, call)).status).toBe(401);
    expect((await handle(post(id), { ...env, start, who: async () => 'not-listed' }, call)).status).toBe(403);
    expect((await handle(post(id), { ...env, start, who: async () => { throw new Error('down'); } }, call)).status).toBe(502);
    expect(start).not.toHaveBeenCalled(); // so strangers can't use up the count either
    expect((await handle(post(id), { ...env, start: async () => ({ skip: 'limit' }) }, call)).status).toBe(429);
    expect((await handle(post(id), { ...env, start: async () => ({ skip: 'missing' }) }, call)).status).toBe(404);
    expect(call).not.toHaveBeenCalled();
  });
});
describe('plans in a link', () => {
  const options: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit', scope: 'near', company: 'date' };
  const home = { lat: 40.71234, lng: -73.98765 };
  const make = (cityId: string) => { const hoods = hoodsOf(cityId); return planDay({ places: placesIn(hoods.map((h) => h.id)), hoods, scoreOf: (p) => 50 + p.fame * 10, options })!; };
  let plan: Plan, link: string;
  beforeAll(() => { plan = make(NY); link = encodePlan({ title: 'Día en 纽约 🗽', cityId: NY, options: { ...options, startPoint: home, endPoint: home }, plan }, 'Sam'); });
  it('comes back as it was sent', () => {
    const s = decodePlan(link, known)!, { plan: back, missing } = rebuild(s, place);
    expect(s).toMatchObject({ title: 'Día en 纽约 🗽', by: 'Sam', cityId: NY, options });
    expect(missing).toBe(0);
    expect(back!.stops.map((x) => [x.placeId, x.arrive, x.leave, x.meal, x.resume?.remaining])).toEqual(plan.stops.map((x) => [x.placeId, x.arrive, x.leave, x.meal, x.resume?.remaining]));
    expect(back!.areas).toEqual(plan.areas);
    expect(back!.spend).toBe(plan.spend);
    expect(link.length).toBeLessThan(700);
    expect(link).toMatch(/^[\w-]+$/);
  });
  it('leaves out where the day starts, and any name nobody asked to add', () => {
    expect(atob(link.replace(/-/g, '+').replace(/_/g, '/'))).not.toMatch(/40\.71|73\.98/);
    expect(decodePlan(link, known)!.options.startPoint).toBeUndefined();
    expect(decodePlan(encodePlan({ title: 'x', cityId: NY, options, plan }), known)!.by).toBeUndefined();
  });
  it('drops places that have gone and works the times out again', () => {
    const s = decodePlan(link, known)!, lost = s.stops[1].id, got = rebuild(s, (id) => (id === lost ? undefined : place(id)));
    expect(got.missing).toBe(1);
    expect(got.plan!.stops.map((x) => x.placeId)).toEqual(plan.stops.map((x) => x.placeId).filter((x) => x !== lost));
    expect(rebuild(s, () => undefined).plan).toBeNull();
  });
  it('refuses anything out of place without falling over', () => {
    const raw = (x: unknown) => btoa(typeof x === 'string' ? x : JSON.stringify(x)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''), o = [600, 1320, 6, 1, 1, 1, -1], stop = ['abc', 600, 660, 0, 0];
    expect(decodePlan(raw([1, NY, 'ok', o, [stop]]), known)).not.toBeNull();
    const bad: unknown[] = ['', '{', 'null', '[]', '%E0%A4%A', [2, NY, 'x', o, [stop]], [1, 'atlantis', 'x', o, [stop]], [1, '__proto__', 'x', o, [stop]], [1, NY, 5, o, [stop]], [1, NY, 'x', [600, 1320, 7, 1, 1, 1, -1], [stop]], [1, NY, 'x', [600, 1320, 6, 1, 1, 1, 99], [stop]], [1, NY, 'x', [1320, 600, 6, 1, 1, 1, -1], [stop]],
      [1, NY, 'x', o, []], [1, NY, 'x', o, Array(500).fill(stop)], [1, NY, 'x', o, [stop, stop]], [1, NY, 'x', o, [['../a', 600, 660, 0, 0]]], [1, NY, 'x', o, [['abc', 1e99, 1e99, 0, 0]]], [1, NY, 'x', o, [['abc', 700, 660, 0, 0]]], [1, NY, 'x', o, [['abc', 600.5, 660, 0, 0]]], [1, NY, 'x', o, [stop], { a: 1 }], [1, NY, 'x', o, [stop], 'a', 'b']];
    for (const x of bad) expect(decodePlan(raw(x), known), JSON.stringify(x)).toBeNull();
    for (const x of ['!!!', 'A', 'A'.repeat(MAX_LINK + 1), '<script>', '____']) expect(decodePlan(x, known)).toBeNull();
    for (let i = 0; i < 400; i++) { const k = (i * 7) % link.length; expect(() => { const s = decodePlan(link.slice(0, k) + 'AZ9_-x'[i % 6] + link.slice(k + 1), known); if (s) rebuild(s, place); }).not.toThrow(); }
  });
  it('strips text that hides or flips what is around it', () => { expect(plain('a\u202Eb\u0000\n  c\u200B', 60)).toBe('a b c'); expect(plain('🗽'.repeat(90), 60)).toBe('🗽'.repeat(60)); });
});
describe('starting where you are', () => {
  it('keeps the closest place, not the position', async () => {
    const { startNear, citiesNear } = await import('@/data/location'), me = { lat: 40.73061, lng: -73.99241 }, s = startNear(me, NY)!;
    expect([s.lat, s.lng]).not.toEqual([me.lat, me.lng]);
    expect(place(cityData(NY)!.places.find((p) => p.lat === s.lat && p.lng === s.lng)!.id)).toBeDefined();
    expect(startNear(me, 'chicago-il')).toBeNull();
    expect(citiesNear(me).map((c) => c.id)).toContain(NY);
    expect(citiesNear({ lat: 0, lng: -30 })).toEqual([]);
  });
});
