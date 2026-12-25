import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity, place } from '@/data';
import { FRIENDS, sampleBeen, sampleRatings, sampleWants } from '@/data/people';
import { citiesOf, countByCategory, firstWants, sortVisits } from '@/logic/visits';
import { useStore } from '@/store';

const NY = 'new-york-ny', bob = FRIENDS.find((f) => f.id === 'u-bob')!;
const all = () => cityData(NY)!.places;
beforeAll(async () => { await loadCity(NY); });

describe('been and want to go', () => {
  it('moves a place from Want to go to Been', () => {
    const id = all()[0].id, s = useStore.getState();
    s.deleteAccount(); s.toggleWant(id);
    expect(useStore.getState().wants).toEqual([id]);
    s.checkIn(id);
    expect(useStore.getState()).toMatchObject({ wants: [], checkins: [id] });
  });
  it('taps off again', () => {
    const id = all()[1].id, s = useStore.getState();
    s.deleteAccount(); s.toggleWant(id); s.toggleWant(id);
    expect(useStore.getState().wants).toEqual([]);
  });
  it('puts unranked places last', () => {
    const [a, b, c] = all();
    expect(sortVisits([{ place: a, score: null }, { place: b, score: 5 }, { place: c, score: 9 }]).map((v) => v.score)).toEqual([9, 5, null]);
  });
  it('counts every place once by kind and by city', () => {
    const some = all().slice(0, 50);
    expect(countByCategory(some).reduce((n, x) => n + x.n, 0)).toBe(50);
    expect(citiesOf(some)).toEqual([NY]);
  });
  it('never suggests somewhere already visited', () => {
    const been = all().slice(0, 5).map((p) => p.id);
    expect(firstWants(all().slice(0, 40), been).some((id) => been.includes(id))).toBe(false);
  });
});
describe('a sample friend’s map', () => {
  it('has a believable number of places, with the scores shown elsewhere', () => {
    const rows = sampleBeen(bob, all());
    expect(rows.length).toBeGreaterThan(8); expect(rows.length).toBeLessThanOrEqual(26);
    for (const r of rows) expect(sampleRatings(place(r.placeId)!).find((x) => x.userId === bob.id)?.score).toBe(r.score);
    expect(sampleBeen(bob, all())).toEqual(rows);
  });
  it('includes places you share', () => {
    const p = all().find((x) => x.hoodId !== bob.homeHood && sampleRatings(x).some((r) => r.userId === bob.id))!;
    expect(sampleBeen(bob, all(), [p.id]).map((r) => r.placeId)).toContain(p.id);
  });
  it('keeps the two lists apart', () => {
    const been = new Set(sampleBeen(bob, all()).map((r) => r.placeId)), wants = sampleWants(bob, all());
    expect(wants.length).toBeGreaterThan(0); expect(wants.some((id) => been.has(id))).toBe(false);
  });
});
