import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity, place } from '@/data';
import { bordersOf } from '@/data/borders';

const CITIES = ['new-york-ny', 'westchester-ny', 'long-island-ny', 'chicago-il', 'los-angeles-ca', 'shanghai'];
beforeAll(async () => { await Promise.all(CITIES.map(loadCity)); });

/** Which neighborhoods' shapes a point falls in, read back from the very path the map draws. */
function shapesAt(cityId: string, lat: number, lng: number) {
  const b = bordersOf(cityData(cityId)!), q = b.flat({ lat, lng });
  return b.shapes.filter(({ d, box }) => {
    if (q.x < box[0] || q.x > box[2] || q.y < box[1] || q.y > box[3]) return false;
    let inside = false;
    for (const ring of d.split('Z').filter(Boolean)) {
      const p = ring.slice(1).split('L').map((s) => s.split(/[ ,]/).map(Number));
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > q.y !== p[j][1] > q.y && q.x < ((p[j][0] - p[i][0]) * (q.y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    }
    return inside;
  }).map((s) => s.h);
}

describe('neighborhood borders', () => {
  it.each(CITIES)('every neighborhood in %s has a shape', (id) => {
    const data = cityData(id)!, b = bordersOf(data);
    expect(b.shapes.map((s) => s.h.id)).toEqual(data.hoods.map((h) => h.id));
    expect(b.shapes.filter((s) => !s.d || /NaN|Infinity/.test(s.d))).toEqual([]);
  });
  it.each([
    ['new-york-ny', 40.7336, -74.0027, 'West Village|Greenwich Village'], ['new-york-ny', 40.7265, -73.9815, 'East Village|Alphabet City'], ['new-york-ny', 40.8296, -73.945, 'Hamilton Heights|Sugar Hill|Harlem'],
    ['new-york-ny', 40.6724, -73.977, 'Park Slope'], ['new-york-ny', 40.7196, -73.8448, 'Forest Hills'], ['westchester-ny', 41.034, -73.763, 'White Plains'], ['long-island-ny', 40.726, -73.634, 'Garden City'], ['chicago-il', 41.7943, -87.5907, 'Hyde Park'],
  ])('%s at %f, %f is %s', (id, lat, lng, name) => {
    const at = shapesAt(id, lat, lng);
    expect(at).toHaveLength(1);
    expect(at[0].name).toMatch(new RegExp(name));
  });
  it.each(CITIES.filter((c) => c !== 'shanghai'))('places in %s are listed under the shape they are drawn in', (id) => {
    const all = cityData(id)!.places.filter((p) => !p.path), wrong = all.filter((p) => { const at = shapesAt(id, p.lat, p.lng); return at.length > 0 && !at.some((h) => h.id === p.hoodId); });
    expect(wrong.length / all.length).toBeLessThan(0.02);
    expect(place(all[0].id)).toBeDefined();
  });
  it('shapes do not overlap and Central Park sits between them', () => {
    let twice = 0;
    for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) if (shapesAt('new-york-ny', 40.55 + i * 0.006, -74.2 + j * 0.0083).length > 1) twice++;
    expect(twice).toBe(0);
    expect(shapesAt('new-york-ny', 40.7812, -73.9665)).toEqual([]);
    expect(bordersOf(cityData('new-york-ny')!).parks.map((p) => p.name)).toContain('Central Park');
  });
});
