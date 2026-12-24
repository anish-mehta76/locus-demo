import { describe, expect, it } from 'vitest';
import { CITIES, isUS } from '@/data';
import { STATE_NAMES } from '@/data/state-names';
import index from '../public/data/outlines.json';

const o = index as unknown as { cities: Record<string, number[][]>; states: Record<string, number[][]> };
const boxOf = (rings: number[][]) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) { let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } }
  return b.map((v) => v / 1e4);
};
describe('US map outlines', () => {
  it('has a shape for every city and state', () => {
    expect(CITIES.filter(isUS).filter((c) => !o.cities[c.id]?.length).map((c) => c.id)).toEqual([]);
    expect(Object.keys(STATE_NAMES).filter((s) => !o.states[s]?.length)).toEqual([]);
  });
  it('draws each city where it is, inside its state', () => {
    const off = CITIES.filter(isUS).filter((c) => {
      const [x0, y0, x1, y1] = boxOf(o.cities[c.id]), s = boxOf(o.states[c.state]), pad = 0.1;
      return c.lng < x0 - pad || c.lng > x1 + pad || c.lat < y0 - pad || c.lat > y1 + pad || x0 < s[0] - pad || x1 > s[2] + pad || y0 < s[1] - pad || y1 > s[3] + pad;
    });
    expect(off.map((c) => c.id)).toEqual([]);
  });
});
