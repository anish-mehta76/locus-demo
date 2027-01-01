import { beforeAll, expect, it, vi } from 'vitest';
vi.mock('expo-location', () => ({}));
import { hood, loadCity } from '@/data';
import { whereabouts } from '@/data/location';

beforeAll(async () => { await loadCity('new-york-ny'); });
it('says which city and neighborhood someone is in', async () => {
  const p = await whereabouts({ lat: 40.7233, lng: -74.003 });
  expect(p?.cityId).toBe('new-york-ny');
  expect(hood(p!.hoodId).name).toMatch(/SoHo|Hudson Square|Little Italy/);
  expect((await whereabouts({ lat: 42.3554, lng: -71.0655 }))?.cityId).toBe('boston-ma');
});
it('uses the city they are in, not the one whose center is closer', async () => {
  expect((await whereabouts({ lat: 40.7447, lng: -73.7063 }))?.cityId).toBe('new-york-ny'); // the eastern edge of Queens
});
it('says nothing when they are far from everywhere we know', async () => {
  expect(await whereabouts({ lat: 48.8566, lng: 2.3522 })).toBeNull();
});
