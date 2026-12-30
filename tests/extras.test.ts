import { beforeAll, beforeEach, expect, it } from 'vitest';
import { loadCity, placesIn } from '@/data';
import { arrivalUrl, readArrival } from '@/data/arrivals';
import { merge, pick } from '@/logic/merge';
import { blank, citiesInUse, useStore } from '@/store';
import { carryOver } from '@/store/carry-over';

const S = () => useStore.getState(), DAY = 864e5;
let ids: string[];
beforeAll(async () => { await loadCity('new-york-ny'); ids = placesIn(['new-york-ny:astoria']).map((p) => p.id); });
beforeEach(() => S().set(blank));

it('counts a visit when someone writes about it, once a day', () => {
  const [a] = ids, now = Date.now();
  S().toggleWant(a); S().saveEntry({ id: 'e1', placeId: a, at: now - 9 * DAY, note: 'Went with Bea' });
  expect(S()).toMatchObject({ checkins: [a], wants: [], visits: { [a]: [now - 9 * DAY] } });
  S().saveEntry({ id: 'e1', placeId: a, at: now - 9 * DAY, note: 'Changed' });
  expect(S().visits[a]).toHaveLength(1);
  S().saveEntry({ id: 'e2', placeId: a, at: now - 20 * DAY });
  expect(S().visits[a]).toEqual([now - 20 * DAY, now - 9 * DAY]);
  S().removeEntry('e1');
  expect(Object.keys(S().journal)).toEqual(['e2']); expect(S().visits[a]).toHaveLength(2);
});
it('doesn’t make up a date for a first visit from before visits were kept', () => {
  const [a] = ids, first = Date.now() - 50 * DAY;
  S().set({ checkins: [a], when: { [a]: first } });
  S().saveEntry({ id: 'e1', placeId: a, at: first + 10 * DAY });
  expect(S().visits[a]).toEqual([first + 10 * DAY]);
});
it('brings together what two devices wrote, and lets go of what either deleted', () => {
  const e = (id: string) => ({ id, placeId: ids[0], at: 1 }), l = (id: string, title = id) => ({ id, title, placeIds: [], ranked: false, notes: {}, at: 1 });
  const base = pick({ ...blank, journal: { a: e('a'), b: e('b') }, lists: [l('x'), l('y')] });
  const mine = { ...base, journal: { b: e('b'), c: e('c') }, lists: [l('x', 'Renamed'), l('y')], activity: true }, theirs = { ...base, journal: { a: e('a'), b: e('b'), d: e('d') }, lists: [l('x'), l('z')], challenges: { shows: 5 } };
  const m = merge(base, mine, theirs);
  expect(Object.keys(m.journal).sort()).toEqual(['b', 'c', 'd']);
  expect(m.lists.map((x) => x.title).sort()).toEqual(['Renamed', 'z']);
  expect(m).toMatchObject({ activity: true, challenges: { shows: 5 } });
});
it('follows places that move on the map, and loads the cities it mentions', () => {
  const [a] = ids, d = { ...blank, journal: { e: { id: 'e', placeId: 'chicago-il~old', at: 1 }, gone: { id: 'gone', placeId: 'chicago-il~shut', at: 1 } }, lists: [{ id: 'l', title: 'L', placeIds: ['chicago-il~old', a], ranked: true, notes: { 'chicago-il~old': 'Hi' }, at: 1 }] };
  expect(citiesInUse(d).sort()).toEqual(['chicago-il', 'new-york-ny']);
  const known = new Set(ids), next = carryOver(d, { places: { 'chicago-il~old': a }, hoods: {} } as never, (x) => x, (id) => (known.has(id) ? ({ id } as never) : undefined));
  expect(next.journal).toEqual({ e: { id: 'e', placeId: a, at: 1 } });
  expect(next.lists![0]).toMatchObject({ placeIds: [a], notes: { [a]: 'Hi' } });
});
it('reads its own links and nothing else', () => {
  const code = 'a1b2c3d4e5f6a7b8';
  for (const to of ['decide', 'list'] as const) expect(readArrival(new URL(arrivalUrl({ to, code })).hash)).toEqual({ to, code });
  for (const x of ['', '#decide=', '#decide=short', `#plan=${code}`, `#list=${code}&x=1`, '#list=<b>aaaaaaaaaaaa</b>', `#list=${'a'.repeat(40)}`]) expect(readArrival(x), x).toBeNull();
});
it('keeps what both devices did to the same list', () => {
  const l = { id: 'l', title: 'L', placeIds: ['a', 'b', 'c'], ranked: true, notes: { a: 'Hi' }, at: 1 }, at = (p: object) => pick({ ...blank, lists: [{ ...l, ...p }] });
  const mine = at({ placeIds: ['c', 'a', 'd'] }), theirs = at({ title: 'New name', placeIds: ['a', 'b', 'c', 'e'], notes: { a: 'Hi', e: 'Go' } });
  expect(merge(at({}), mine, theirs).lists).toEqual([{ ...l, title: 'New name', placeIds: ['c', 'a', 'd', 'e'], notes: { a: 'Hi', e: 'Go' } }]);
});
