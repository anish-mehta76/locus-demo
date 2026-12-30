import { describe, expect, it } from 'vitest';
import { timeline, type Outing } from '@/logic/journal';
import { isNow, readWhen, recapOf, recapsFor, recapText, sumUp, whenName } from '@/logic/recap';
import type { Place } from '@/types';

const on = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const spot = (id: string, category: Place['category'], hoodId = 'c:a', name = id): Place => ({ id, name, category, kind: 'x', hoodId, cityId: hoodId.split(':')[0] }) as unknown as Place;
const places: Record<string, Place> = { 'c~a': spot('c~a', 'food', 'c:a', 'Joe’s'), 'c~b': spot('c~b', 'food'), 'c~c': spot('c~c', 'museums', 'c:b'), 'd~d': spot('d~d', 'parks', 'd:z') }, place = (id: string) => places[id];
const list = (visits: Record<string, number[]>, checkins = Object.keys(visits)): Outing[] => timeline({ visits, checkins, journal: {} });
const NOW = on(2026, 12, 30), score = (id: string) => ({ 'c~a': 9.1, 'c~c': 7.2 })[id] ?? null;

describe('which recap', () => {
  it('reads months and years, and nothing else', () => {
    expect(readWhen('2026-12')).toEqual({ key: '2026-12', year: 2026, month: 11 }); expect(readWhen('2026')).toEqual({ key: '2026', year: 2026 });
    for (const bad of ['2026-13', '2026-00', '1999', '2026-1', 'x', '', undefined, ['2026']]) expect(readWhen(bad)).toBeNull();
  });
  it('is named plainly, with the year only when it isn’t this one', () => {
    expect(whenName(readWhen('2026-12')!, NOW)).toBe('December'); expect(whenName(readWhen('2025-12')!, NOW)).toBe('December 2025'); expect(whenName(readWhen('2026')!, NOW)).toBe('2026');
    expect(isNow(readWhen('2026-12')!, NOW)).toBe(true); expect(isNow(readWhen('2026')!, NOW)).toBe(true); expect(isNow(readWhen('2026-11')!, NOW)).toBe(false);
  });
  it('offers only what has something in it', () => {
    const keys = (v: Record<string, number[]>, now = NOW) => recapsFor(list(v), (id) => !!place(id), now).map((w) => w.key);
    expect(keys({})).toEqual([]); expect(keys({ gone: [NOW] })).toEqual([]);
    expect(keys({ 'c~a': [on(2026, 12, 2)] })).toEqual(['2026-12', '2026']); expect(keys({ 'c~a': [on(2026, 11, 30)] })).toEqual(['2026-11', '2026']); expect(keys({ 'c~a': [on(2026, 3, 1)] })).toEqual(['2026']);
    expect(keys({ 'c~a': [on(2025, 12, 31)] })).toEqual([]);
  });
  it('looks back on the last year in January, and on December', () => { expect(recapsFor(list({ 'c~a': [on(2026, 12, 31), on(2027, 1, 2)] }), () => true, on(2027, 1, 31)).map((w) => w.key)).toEqual(['2027-01', '2026-12', '2026']); });
  it('finds last month from the 31st', () => { expect(recapsFor(list({ 'c~a': [on(2026, 2, 3)] }), () => true, on(2026, 3, 31)).map((w) => w.key)).toEqual(['2026-02', '2026']); });
});
describe('a recap', () => {
  const all = list({ 'c~a': [on(2026, 11, 1), on(2026, 12, 3), on(2026, 12, 9)], 'c~b': [on(2026, 12, 4)], 'c~c': [on(2026, 12, 5)], 'd~d': [on(2026, 10, 1)], gone: [NOW] }), dec = recapOf(all, readWhen('2026-12')!, place, score);
  it('counts places once, and new ones by their first date', () => {
    expect([dec.visits, dec.places.map((p) => p.id), dec.fresh.map((p) => p.id)]).toEqual([4, ['c~a', 'c~c', 'c~b'], ['c~c', 'c~b']]);
    expect(dec.top).toEqual({ c: 'food', n: 2 }); expect(dec.best).toMatchObject({ place: { id: 'c~a' }, score: 9.1 }); expect(dec.most).toMatchObject({ place: { id: 'c~a' }, n: 2 });
    expect(dec.hoods).toEqual([{ id: 'c:a', n: 2 }, { id: 'c:b', n: 1 }]); expect(dec.cities).toEqual([{ id: 'c', n: 3 }]);
    expect(recapOf(all, readWhen('2026')!, place, score).places).toHaveLength(4);
  });
  it('leaves out visits with no date', () => { expect(recapOf(list({}, ['c~a']), readWhen('2026')!, place, score)).toMatchObject({ visits: 0, places: [], fresh: [] }); });
  it('doesn’t name a winner when kinds are level, or a favorite when nothing’s ranked', () => {
    const r = recapOf(list({ 'c~a': [on(2026, 12, 1)], 'c~c': [on(2026, 12, 2)] }), readWhen('2026-12')!, place, () => null);
    expect(r.top).toBeUndefined(); expect(r.best).toBeUndefined(); expect(r.most).toBeUndefined();
  });
  it('says it in a line', () => {
    expect(sumUp(dec)).toBe('3 places, 2 of them new to you');
    const n = (v: Record<string, number[]>) => sumUp(recapOf(list(v), readWhen('2026')!, place, score));
    expect(n({ 'c~a': [NOW] })).toBe('1 place, new to you'); expect(n({ 'c~a': [NOW], 'c~b': [NOW] })).toBe('2 places, both new to you'); expect(n({ 'c~a': [NOW], 'c~b': [NOW], 'c~c': [NOW] })).toBe('3 places, all new to you');
    expect(sumUp(recapOf(list({ 'c~a': [on(2025, 1, 1), NOW] }), readWhen('2026')!, place, score))).toBe('1 place');
  });
  it('makes a message', () => { expect(recapText(dec, 'Locus', () => 'Astoria', NOW)).toBe('My December so far on Locus: 3 places, 2 of them new to me.\nMostly food.\nBest of them: Joe’s, Astoria.'); });
});
