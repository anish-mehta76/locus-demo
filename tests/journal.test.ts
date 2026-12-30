/// <reference types="node" />
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry, Place } from '@/types';
import { addTo, byMonth, companions, dayLabel, dayOf, everyone, kindsIn, monthGrid, narrow, onThisDay, settleDay, shiftDay, shiftMonth, standouts, tidyEntry, timeline, yearSoFar } from '@/logic/journal';
import { clean, fit, MOST, shrink, TARGET, toBase64, toBytes, TRIES } from '@/data/my-photos-jpeg';

const on = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const entry = (id: string, placeId: string, at: number, more: Partial<Entry> = {}): Entry => ({ id, placeId, at, ...more });
const spot = (id: string, category: Place['category'], kind = 'x') => ({ id, name: id, category, kind }) as unknown as Place;
const places: Record<string, Place> = { 'c~a': spot('c~a', 'food', 'pizza'), 'c~b': spot('c~b', 'museums', 'museum'), 'd~c': spot('d~c', 'stage', 'music') }, place = (id: string) => places[id];
const NOW = on(2026, 6, 15, 20);

describe('the timeline', () => {
  it('joins a visit and its write-up when they fall on the same day, and keeps the rest apart', () => {
    const list = timeline({ checkins: ['c~a', 'c~b'], visits: { 'c~a': [on(2026, 6, 1, 13), on(2026, 6, 10, 19)], 'c~b': [on(2026, 6, 10, 11)] }, journal: { x: entry('x', 'c~a', on(2026, 6, 10, 23)), y: entry('y', 'c~a', on(2026, 6, 10, 9)), z: entry('z', 'c~a', on(2026, 5, 2)) } });
    expect(list.map((o) => [o.placeId, dayOf(o.at!), o.entries.map((e) => e.id)])).toEqual([['c~a', '2026-06-10', ['x', 'y']], ['c~b', '2026-06-10', []], ['c~a', '2026-06-01', []], ['c~a', '2026-05-02', ['z']]]);
  });
  it('counts two visits in one day once', () => { expect(timeline({ checkins: [], visits: { 'c~a': [on(2026, 6, 1, 9), on(2026, 6, 1, 22)] }, journal: {} })).toHaveLength(1); });
  it('puts places with no date last and never makes one up', () => {
    const list = timeline({ checkins: ['c~b', 'c~a'], visits: { 'c~a': [on(2020, 1, 1)], 'd~c': [] }, journal: {} });
    expect(list.map((o) => [o.placeId, o.at === null])).toEqual([['c~a', false], ['c~b', true]]); expect(byMonth(list).map((m) => m.title)).toEqual(['January 2020', 'No date saved']);
    expect(timeline({ checkins: ['c~a'], visits: { 'c~a': [NaN, null as unknown as number, 0] }, journal: {} })).toEqual([{ key: 'c~a|', placeId: 'c~a', at: null, entries: [] }]);
  });
  it('can be about one place', () => { expect(timeline({ checkins: ['c~a', 'c~b'], visits: { 'c~a': [NOW] }, journal: { z: entry('z', 'c~b', NOW) } }, 'c~b').map((o) => o.placeId)).toEqual(['c~b']); });
  it('groups by month and filters by category and person', () => {
    const list = timeline({ checkins: [], visits: { 'c~a': [on(2026, 6, 1), on(2026, 5, 31)], gone: [NOW] }, journal: { x: entry('x', 'c~b', on(2026, 6, 2), { people: ['Bob', 'Ana'], friends: ['u-bob'] }), y: entry('y', 'c~a', on(2026, 6, 1), { people: ['ana'] }) } });
    expect(byMonth(narrow(list, place)).map((m) => [m.title, m.outings.length])).toEqual([['June 2026', 2], ['May 2026', 1]]);
    expect(kindsIn(list, place)).toEqual(['food', 'museums']); expect(narrow(list, place, { category: 'food' })).toHaveLength(2);
    expect(everyone(list, () => undefined)).toEqual([{ key: 'name:ana', name: 'Ana', n: 2 }, { key: 'u-bob', name: 'Bob', n: 1 }]);
    expect(narrow(list, place, { person: 'name:ana' })).toHaveLength(2); expect(narrow(list, place, { category: 'food', person: 'u-bob' })).toEqual([]);
  });
  it('uses a friend’s name now, or the one saved at the time', () => {
    const e = entry('x', 'c~a', NOW, { people: ['Bob', 'Mei', 'Ana'], friends: ['1', '2'] });
    expect(companions(e, (id) => (id === '1' ? 'Bobby' : undefined)).map((c) => c.name)).toEqual(['Bobby', 'Mei', 'Ana']);
  });
});

describe('days', () => {
  it('turn over at midnight where you are', () => {
    const before = on(2026, 6, 14, 23, 59), after = on(2026, 6, 15, 0, 1);
    expect([dayOf(before), dayOf(after)]).toEqual(['2026-06-14', '2026-06-15']);
    expect(dayLabel(before, after)).toBe('Yesterday'); expect(dayLabel(before, before)).toBe('Today'); expect(dayLabel(on(2026, 6, 13), after)).toBe('Sat, Jun 13'); expect(dayLabel(on(2025, 6, 13), after)).toBe('Fri, Jun 13, 2025');
    expect(timeline({ checkins: [], visits: { 'c~a': [before, after] }, journal: {} })).toHaveLength(2);
  });
  it('step one at a time through clock changes, months and leap years', () => {
    for (const start of [on(2026, 3, 9, 0, 5), on(2026, 11, 2, 23, 55), on(2024, 3, 1), on(2026, 1, 1)]) { const back = shiftDay(start, -1); expect(dayOf(shiftDay(back, 1))).toBe(dayOf(start)); expect(new Date(back).getHours()).toBe(12); }
    expect(dayOf(shiftDay(on(2024, 3, 1), -1))).toBe('2024-02-29'); expect(dayOf(shiftDay(on(2026, 1, 1), -1))).toBe('2025-12-31');
    expect(dayOf(shiftMonth(on(2026, 3, 31), -1))).toBe('2026-02-28'); expect(dayOf(shiftMonth(on(2024, 2, 29), -12))).toBe('2023-02-28');
  });
  it('are never in the future', () => {
    const late = on(2026, 6, 15, 0, 1); // just past midnight, so noon today is still to come
    expect(settleDay(shiftDay(late, 0), late)).toBe(late); expect(settleDay(on(2026, 7, 1), late)).toBe(late); expect(settleDay(shiftDay(late, -1), late)).toBe(on(2026, 6, 14));
    expect(tidyEntry(entry('x', 'c~a', late + 1e9), late).at).toBe(late);
  });
  it('fill a calendar', () => { const g = monthGrid(on(2026, 2, 10)); expect(g).toHaveLength(4); expect(g.flat().filter(Boolean)).toHaveLength(28); expect(monthGrid(on(2026, 6, 1))[0].map((d) => d && new Date(d).getDate())).toEqual([null, 1, 2, 3, 4, 5, 6]); });
});

describe('looking back', () => {
  it('sums up this year', () => {
    const list = timeline({ checkins: ['old'], visits: { 'c~a': [on(2025, 12, 31), on(2026, 1, 1), on(2026, 3, 3)], 'c~b': [on(2026, 2, 2)], 'd~c': [on(2025, 5, 5)] }, journal: {} });
    expect(yearSoFar(list, (id) => id.split('~')[0], NOW)).toEqual({ year: 2026, visits: 3, newPlaces: 1, cities: 1, most: { placeId: 'c~a', n: 2 } });
    expect(yearSoFar([], (id) => id, NOW)).toEqual({ year: 2026, visits: 0, newPlaces: 0, cities: 0 });
  });
  it('finds this day in earlier years only', () => {
    const list = timeline({ checkins: ['c~b'], visits: { 'c~a': [on(2026, 6, 15), on(2025, 6, 15, 0, 1), on(2023, 6, 15, 23, 59), on(2025, 6, 14, 23, 59)] }, journal: {} });
    expect(onThisDay(list, NOW).map((x) => x.years)).toEqual([1, 3]);
    const leap = timeline({ checkins: [], visits: { 'c~a': [on(2024, 2, 29)] }, journal: {} });
    expect(onThisDay(leap, on(2026, 2, 28))).toHaveLength(1); expect(onThisDay(leap, on(2028, 2, 28))).toHaveLength(0); expect(onThisDay(leap, on(2028, 2, 29))).toHaveLength(1); expect(onThisDay(leap, on(2026, 3, 1))).toHaveLength(0);
  });
});

describe('writing one up', () => {
  it('saves only what was filled in, within limits', () => {
    expect(tidyEntry(entry('x', 'c~a', 5, { note: '  ', best: [' '], people: [], friends: [], photos: [], shared: false }), NOW)).toEqual({ id: 'x', placeId: 'c~a', at: 5 });
    const e = tidyEntry(entry('x', 'c~a', 5, { note: 'n'.repeat(2000), best: ['The  view ', 'the view', ...Array.from({ length: 20 }, (_, i) => `t${i}`)], friends: ['1'], people: ['Bob', 'bob', 'Ana', 'ana'], photos: Array.from({ length: 9 }, (_, i) => `p${i}`), again: false, shared: true }), NOW);
    expect(e.note).toHaveLength(1000); expect(e.best).toHaveLength(8); expect(e.best![0]).toBe('The view'); expect(e.photos).toHaveLength(6); expect(e).toMatchObject({ people: ['Bob', 'bob', 'Ana'], friends: ['1'], again: false, shared: true });
  });
  it('adds a few at once, and suits the wording to the place', () => { expect(addTo(['Dumplings'], 'dumplings, Tea ,,', 8, 40)).toEqual(['Dumplings', 'Tea']); expect(standouts(spot('m', 'museums')).short).toBe('an exhibit'); expect(standouts(spot('z', 'museums', 'zoo')).short).toBe('an animal'); });
});

const seg = (kind: number, body: string | number[]) => { const b = typeof body === 'string' ? [...body].map((c) => c.charCodeAt(0)) : body; return [0xff, kind, (b.length + 2) >> 8, (b.length + 2) & 255, ...b]; };
const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');
describe('taking out what a photo says about you', () => {
  const picture = [...seg(0xdb, 'quant'), ...seg(0xc0, 'size'), ...seg(0xda, 'scan'), 1, 2, 0xff, 0, 3, 0xff, 0xd9];
  const camera = new Uint8Array([0xff, 0xd8, ...seg(0xe0, 'JFIF\0'), ...seg(0xe1, 'Exif\0\0GPSLatitude 40.7'), ...seg(0xe1, 'http://ns.adobe.com/xap/1.0/\0GPS'), ...seg(0xe2, 'ICC_PROFILE\0colors'), ...seg(0xe2, 'MPF\0second'), ...seg(0xed, 'Photoshop 3.0\0city'), ...seg(0xfe, 'comment'), ...picture, ...[...'trailing GPS'].map((c) => c.charCodeAt(0))]);
  it('drops EXIF, captions and anything after the picture, and keeps the picture and its colors', () => { expect([...clean(camera)!]).toEqual([0xff, 0xd8, ...seg(0xe0, 'JFIF\0'), ...seg(0xe2, 'ICC_PROFILE\0colors'), ...picture]); expect(text(clean(camera)!)).not.toMatch(/GPS|Exif|adobe|city|comment|MPF/); });
  it('turns down anything that isn’t a whole JPEG', () => { for (const b of [new Uint8Array(), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]), camera.slice(0, 30), new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, 1])]) expect(clean(b)).toBeNull(); });
  it('fits the long side and never enlarges', () => { expect(fit(4032, 3024, 1280)).toEqual({ width: 1280, height: 960 }); expect(fit(3000, 6000, 1280)).toEqual({ width: 640, height: 1280 }); expect(fit(300, 200, 1280)).toEqual({ width: 300, height: 200 }); });
  it('tries smaller until it fits, and cleans whatever it got', async () => {
    const big = (n: number) => new Uint8Array([0xff, 0xd8, ...seg(0xe1, 'Exif\0\0'), ...seg(0xda, 's'), ...Array<number>(n).fill(1), 0xff, 0xd9]), sizes = [500e3, 350e3, 200e3], draw = vi.fn(async () => big(sizes[draw.mock.calls.length - 1]));
    const out = toBytes((await shrink(draw))!);
    expect(draw.mock.calls).toEqual(TRIES.slice(0, 3)); expect(out.length).toBeLessThanOrEqual(TARGET); expect(text(out.slice(0, 40))).not.toContain('Exif');
    expect(await shrink(async () => big(MOST + 1))).toBeNull(); expect(await shrink(async () => null)).toBeNull(); expect((await shrink(async () => big(MOST - 100)))).not.toBeNull();
  });
  it('survives the trip to text and back', () => { const b = new Uint8Array(20000).map((_, i) => i % 256); expect([...toBytes(toBase64(b))]).toEqual([...b]); });
});

// The device, the account and the app's own data, all pretend.
const w = vi.hoisted(() => ({ files: new Map<string, string>(), notes: new Map<string, string>(), server: new Map<string, string>(), state: { journal: {} } as Record<string, unknown>, tell: [] as ((s: unknown, was: unknown) => void)[], session: 'me', broken: false, noRoom: false, limit: 300, calls: [] as string[] }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({}) }, Platform: { OS: 'web' } }));
vi.mock('@/store/storage', () => ({ storage: { getItem: async (k: string) => w.notes.get(k) ?? null, setItem: async (k: string, v: string) => { w.notes.set(k, v); }, removeItem: async (k: string) => { w.notes.delete(k); } } }));
vi.mock('@/store', () => ({ useStore: { getState: () => w.state, subscribe: (f: (typeof w.tell)[number]) => { w.tell.push(f); }, persist: { hasHydrated: () => true } } }));
vi.mock('@/data/my-photos-device', () => {
  class NoRoom extends Error {}
  return { NoRoom, device: { get: async (id: string) => w.files.get(id) ?? null, put: async (id: string, d: string) => { if (w.noRoom) throw new NoRoom(); w.files.set(id, d); }, drop: async (ids: string[]) => { ids.forEach((id) => w.files.delete(id)); }, ids: async () => [...w.files.keys()] } };
});
vi.mock('@/data/account', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: w.session } } } }) } },
  call: async (fn: string, a: { id: string; data: string; ids: string[]; whose: string | null }) => {
    w.calls.push(fn);
    if (w.broken) throw new Error('offline');
    if (fn === 'my_photo_ids') return [...w.server.keys()];
    if (fn === 'get_photos') return a.ids.filter((id) => !a.whose && w.server.has(id)).map((id) => ({ id, data: w.server.get(id) }));
    if (w.server.size >= w.limit) return 'full';
    w.server.set(a.id, a.data); return 'saved';
  },
}));
describe('keeping photos', async () => {
  const p = await import('@/data/my-photos'), wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  const set = async (x: Record<string, unknown>) => { const was = w.state; w.state = { ...was, ...x }; w.tell.forEach((f) => f(w.state, was)); await wait(); };
  const inJournal = (...ids: string[]) => ({ journal: ids.length ? { e: entry('e', 'c~a', 1, { photos: ids }) } : {} });
  beforeEach(async () => { Object.assign(w, { session: 'me', broken: false, noRoom: false, limit: 300 }); await set({ onboarded: true, sample: false, account: null, journal: {} }); await p.settlePhotos().catch(() => 0); w.files.clear(); w.notes.clear(); w.server.clear(); w.calls.length = 0; });
  it('stay on the device without an account, then move to it on signing in', async () => {
    const { id } = await p.addPhoto('one'); await set(inJournal(id!));
    expect(await p.settlePhotos()).toBe(0); expect(w.calls).toEqual([]);
    await set({ account: { owner: 'me' } }); expect(await p.settlePhotos()).toBe(0); expect([...w.server]).toEqual([[id, 'one']]);
    expect(await p.loadPhoto(id!)).toEqual({ state: 'ready', uri: 'data:image/jpeg;base64,one' });
  });
  it('say so when there’s no room: refused without an account, held and sent with one', async () => {
    w.noRoom = true; expect(await p.addPhoto('one')).toEqual({ problem: 'full' });
    await set({ account: { owner: 'me' } }); const { id, problem } = await p.addPhoto('two'); expect(problem).toBe('full');
    await set(inJournal(id!)); expect(await p.settlePhotos()).toBe(0); expect(w.server.get(id!)).toBe('two');
  });
  it('wait through a bad connection and a full account', async () => {
    await set({ account: { owner: 'me' } }); const { id } = await p.addPhoto('one'); await set(inJournal(id!));
    w.broken = true; await expect(p.settlePhotos()).rejects.toThrow(); expect(p.usePhotoState.getState()).toMatchObject({ waiting: [id], stuck: true });
    Object.assign(w, { broken: false, limit: 0 }); expect(await p.settlePhotos()).toBe(1); expect(p.usePhotoState.getState()).toMatchObject({ full: true, stuck: false });
    w.limit = 300; expect(await p.settlePhotos()).toBe(0); expect(p.usePhotoState.getState()).toMatchObject({ waiting: [], full: false });
  });
  it('never go to an account other than the one they were added to', async () => {
    await set({ account: { owner: 'me' } }); const { id } = await p.addPhoto('one'); await set(inJournal(id!));
    w.session = 'someone else'; await p.settlePhotos(); expect(w.server.size).toBe(0);
  });
  it('leave the device with the visit, on signing out, and when they were never saved', async () => {
    await set({ account: { owner: 'me' } }); const a = (await p.addPhoto('a')).id!, b = (await p.addPhoto('b')).id!, c = (await p.addPhoto('c')).id!;
    await set(inJournal(a, b)); await set(inJournal(b)); expect([...w.files.keys()].sort()).toEqual([b, c].sort());
    await p.sweep(); expect(w.files.has(c)).toBe(true); await p.sweep(Date.now() + 2 * 864e5); expect([...w.files.keys()]).toEqual([b]);
    await set({ account: null, journal: {} }); expect(w.files.size).toBe(0);
  });
  it('come from the account on a second device, and are kept there', async () => {
    await set({ account: { owner: 'me' }, ...inJournal('far', 'nowhere') }); w.server.set('far', 'x');
    expect(await Promise.all([p.loadPhoto('far'), p.loadPhoto('nowhere')])).toEqual([{ state: 'ready', uri: 'data:image/jpeg;base64,x' }, { state: 'missing' }]);
    expect(w.calls.filter((x) => x === 'get_photos')).toHaveLength(1); await wait(); expect(w.files.get('far')).toBe('x');
    expect(await p.loadPhoto('far', 'a-friend')).toEqual({ state: 'missing' }); // asked for as theirs, so ours isn't shown
    w.broken = true; expect(await p.loadPhoto('nowhere')).toEqual({ state: 'failed' });
  });
});
