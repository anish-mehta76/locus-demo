import { expect, it } from 'vitest';
import { hood, loadCity } from '@/data';
import { BANNERS, EXTRAS, isOpen, readBanner, readRing, RINGS, toGo } from '@/logic/extras';
import { beenOn, featured } from '@/logic/featured';
import type { Place } from '@/types';

const home = { lat: 40.7, lng: -73.8, name: 'Home' };
const spots = (n: number, kind: string, fame: Place['fame']) => Array.from({ length: n }, (_, i) => ({ id: `${kind}${fame}-${i}`, kind, fame, category: 'parks', lat: 40.7 + (n - i) / 100, lng: -73.8 }) as unknown as Place);
const get = (places: Place[], key = 'parks', h = home) => featured(places, h, 'in Town').find((l) => l.key === key);

it('calls a list best-known only when it’s every place at the top level of fame', () => {
  const l = get([...spots(6, 'park', 3), ...spots(9, 'park', 2), ...spots(40, 'park', 0)])!;
  expect(l.title).toBe('Best-known parks and gardens in Town'); expect(l.places).toHaveLength(6); expect(l.places.every((p) => p.fame === 3)).toBe(true);
  expect(get([...spots(2, 'park', 3), ...spots(4, 'park', 2)])!.places.map((p) => p.fame)).toEqual([3, 3, 2, 2, 2, 2]);
});
it('says where it looked when there are too many famous ones, or none', () => {
  const l = get(spots(30, 'park', 1))!;
  expect([l.title, l.places.length, l.places[0].id]).toEqual(['Well-known parks and gardens near Home', 12, 'park1-29']);
  expect(get(spots(30, 'park', 0))!.title).toBe('Parks and gardens near Home');
  expect(get(spots(4, 'park', 0))).toBeUndefined(); expect(get(spots(30, 'park', 0), 'parks', { ...home, lat: 0 })).toBeUndefined();
});
it('counts what they’ve been to', () => { const l = get(spots(6, 'park', 3))!; expect(beenOn(l, new Set(['park3-1', 'park3-4', 'other']))).toBe(2); });
it('works on real cities, famous or not', async () => {
  const data = await loadCity('new-york-ny'), ny = featured(data.places, hood('new-york-ny:forest-hills'), 'in New York'), boise = await loadCity('boise-id'), b = featured(boise.places, boise.hoods[0], 'in Boise');
  expect(ny.length).toBeGreaterThan(7); expect(ny.find((l) => l.key === 'museums')!.places.map((p) => p.name)).toContain('Metropolitan Museum of Art');
  expect(b.length).toBeGreaterThan(2);
  for (const l of [...ny, ...b]) { expect(l.places.length).toBeGreaterThanOrEqual(5); expect(l.places.length).toBeLessThanOrEqual(24); expect(new Set(l.places.map((p) => p.id)).size).toBe(l.places.length); if (/known/.test(l.title)) expect(l.places.every((p) => p.fame > 0)).toBe(true); }
});
it('opens extras one, three and six friends in', () => {
  expect(EXTRAS.map((e) => e.at)).toEqual([1, 3, 6]);
  expect([0, 1, 3, 5, 6].map((n) => EXTRAS.filter((e) => isOpen(e.id, n)).length)).toEqual([0, 1, 2, 2, 3]);
  expect(toGo('banner', 5)).toBe('Opens at 6 friends. You have 5, so 1 to go.'); expect(toGo('ring', 0)).toBe('Opens at 1 friend. You don’t have any here yet.');
});
it('ignores a saved ring or banner it doesn’t know', () => { expect(readRing(RINGS[0].id)?.id).toBe('lime'); expect(readBanner(BANNERS[0].id)?.id).toBe('hills'); for (const x of ['', undefined, null, 'gone']) { expect(readRing(x)).toBeUndefined(); expect(readBanner(x)).toBeUndefined(); } });
