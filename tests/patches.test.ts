import { describe, expect, it } from 'vitest';
import { CITIES, isUS } from '@/data';
import { patched, type Outlined } from '@/logic/patches';
import index from '../public/data/outlines.json';

/** A square town 0.1 degree across, with its southwest corner here. */
const square = (id: string, lng: number, lat: number): Outlined => ({ id, rings: [[lng * 1e4, lat * 1e4, 1000, 0, 0, 1000, -1000, 0]] });
const row = (n: number, step: number, lat = 40) => Array.from({ length: n }, (_, i) => square(`t${i}`, -100 + i * step, lat));
const rule = { minCities: 3, gapKm: 3 };

describe('which cities the US map draws as shapes', () => {
  it('keeps a long enough run of touching towns, and not a shorter one', () => {
    expect(patched(row(3, 0.1), rule).size).toBe(3);
    expect(patched(row(2, 0.1), rule).size).toBe(0);
  });
  it('counts towns that nearly touch, but not ones with open country between them', () => {
    expect(patched(row(3, 0.12), rule).size).toBe(3); // 1.7 km apart
    expect(patched(row(3, 0.15), rule).size).toBe(0); // 4.3 km apart
  });
  it('measures in kilometers, so a degree means less up north', () => {
    expect(patched(row(3, 0.15, 65), rule).size).toBe(3); // 2.4 km apart
  });
  it('gives the same answer in any order, and leaves out a city with no outline', () => {
    const all = [...row(3, 0.1), square('alone', -90, 40), { id: 'none', rings: [] }];
    expect([...patched(all, rule)].sort()).toEqual(['t0', 't1', 't2']);
    expect([...patched([...all].reverse(), rule)].sort()).toEqual(['t0', 't1', 't2']);
  });

  const o = index as unknown as { cities: Record<string, number[][]> }, us = CITIES.filter(isUS);
  const shapes = patched(us.map((c) => ({ id: c.id, rings: o.cities[c.id] ?? [] })));
  const stays = (name: string, state: string) => { const c = us.find((x) => x.name === name && x.state === state); return c && shapes.has(c.id); };
  it('keeps New York and its surroundings, and other joined-up metros', () => {
    for (const [n, s] of [['New York', 'NY'], ['Westchester', 'NY'], ['Long Island', 'NY'], ['Boston', 'MA'], ['Chicago', 'IL'], ['Los Angeles', 'CA'], ['Dallas', 'TX'], ['Phoenix', 'AZ'], ['Denver', 'CO']]) expect([n, stays(n, s)]).toEqual([n, true]);
  });
  it('makes dots of cities on their own', () => {
    for (const [n, s] of [['Anchorage', 'AK'], ['Fairbanks', 'AK'], ['Juneau', 'AK'], ['Billings', 'MT'], ['Missoula', 'MT'], ['Boise', 'ID'], ['Worcester', 'MA']]) expect([n, stays(n, s)]).toEqual([n, false]);
    expect(us.filter((c) => ['AK', 'MT', 'WY', 'ND', 'SD'].includes(c.state) && shapes.has(c.id))).toEqual([]);
  });
});
