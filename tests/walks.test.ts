import { it, expect } from 'vitest';
import { CITIES, isUS, loadCity } from '@/data';
import { isWalk } from '@/logic/walks';

it('offers walks across the US with valid endpoints and unique IDs', async () => {
  const missing = [];
  let count = 0;
  for (const c of CITIES.filter(isUS)) {
    const data = await loadCity(c.id);
    const routes = data.places.filter(isWalk);
    count += routes.length;
    if (!routes.length) missing.push(c.id);
    const ids = new Set(data.places.map(p => p.id));
    expect(new Set(routes.map(p => p.id)).size).toBe(routes.length);
    for (const p of routes) {
      expect(p.end).toEqual(p.path!.at(-1));
      expect(p.waypoints?.every(id => ids.has(id)) ?? true).toBe(true);
    }
  }
  expect(count).toBeGreaterThan(863);
  expect(missing).toEqual([]);
}, 30000);
