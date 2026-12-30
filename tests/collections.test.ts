import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity, place } from '@/data';
import { add, autoLists, BEEN, drop, droppedFrom, IDEAS, likedPlaces, LIMITS, listText, move, newestFirst, newList, putBack, renote, retitle, setLine, SHARED, suggest, WANT, type Kept, type Liked } from '@/logic/collections';
import { merge, sameData, type Synced } from '@/logic/merge';
import { emptyRanking } from '@/logic/ranking';
import { blank, useStore } from '@/store';
import type { Collection, Place } from '@/types';

const NY = 'new-york-ny', all = () => cityData(NY)!.places, some = (n: number, test: (p: Place) => boolean) => { const out = all().filter(test).slice(0, n); expect(out).toHaveLength(n); return out; };
const ids = (ps: Place[]) => ps.map((p) => p.id), of = (...placeIds: string[]): Collection => newList({ title: 'Mine', placeIds }, 1, 0.5);
beforeAll(async () => { await loadCity(NY); });

describe('changing a list', () => {
  it('moves one spot at a time and stops at the ends', () => {
    const l = of('a', 'b', 'c');
    expect(move(l, 'c', -1).placeIds).toEqual(['a', 'c', 'b']);
    expect(move(l, 'a', 1).placeIds).toEqual(['b', 'a', 'c']);
    expect(move(l, 'a', -1)).toBe(l); expect(move(l, 'c', 1)).toBe(l); expect(move(l, 'nope', 1)).toBe(l);
    expect(l.placeIds).toEqual(['a', 'b', 'c']);
  });
  it('takes a place off and puts it back where it was, with its line', () => {
    const l = setLine(of('a', 'b', 'c'), 'b', 'Go at dusk'), without = drop(l, 'b');
    expect(without).toMatchObject({ placeIds: ['a', 'c'], notes: {} });
    expect(putBack(without, droppedFrom(l, 'b'))).toEqual(l);
    expect(putBack(l, droppedFrom(l, 'b'))).toBe(l);
    expect(putBack({ ...without, placeIds: [] }, droppedFrom(l, 'b')).placeIds).toEqual(['b']);
  });
  it('adds a place once', () => { const l = of('a'); expect(add(l, 'a')).toBe(l); expect(add(l, 'b').placeIds).toEqual(['a', 'b']); });
  it('keeps to the limits', () => {
    const full = of(...Array.from({ length: 250 }, (_, i) => `p${i}`));
    expect(full.placeIds).toHaveLength(LIMITS.places);
    expect(add(full, 'x')).toBe(full); expect(putBack(full, { id: 'x', at: 0 })).toBe(full);
    const l = newList({ title: 't'.repeat(99), note: 'n'.repeat(999), placeIds: ['a', 'a'] });
    expect([l.title.length, l.note!.length, l.placeIds.length]).toEqual([60, 280, 1]);
    expect(retitle(l, 'x'.repeat(99)).title).toHaveLength(60); expect(renote(l, 'x'.repeat(999)).note).toHaveLength(280);
    expect(setLine(l, 'a', 'x'.repeat(999)).notes.a).toHaveLength(140);
  });
  it('never loses its name, and drops an emptied note or line', () => {
    const l = renote(of('a'), ' Bring a coat ');
    expect(l.note).toBe('Bring a coat'); expect(retitle(l, '   ').title).toBe('Mine');
    expect(renote(l, ' ')).not.toHaveProperty('note');
    expect(setLine(setLine(l, 'a', 'hi'), 'a', '').notes).toEqual({}); expect(setLine(l, 'z', 'hi')).toBe(l);
  });
  it('puts the newest first', () => { const a = newList({ title: 'a' }, 1), b = newList({ title: 'b' }, 2); expect(newestFirst([a, b])).toEqual([b, a]); });
});

describe('built-in lists', () => {
  const kept = (p: Partial<Kept>): Kept => ({ checkins: [], wants: [], ranking: emptyRanking(), when: {}, visits: {}, ...p });
  it('always has Been, latest first, and Want to go', () => {
    const l = autoLists(kept({ checkins: ['a', 'b', 'c'], wants: ['w'], when: { a: 1, b: 9, c: 2 }, visits: { a: [1, 20] } }), place);
    expect(l.map((x) => [x.id, x.placeIds])).toEqual([[BEEN, ['a', 'b', 'c']], [WANT, ['w']]]);
  });
  it('makes a top list from three of a category, best first, with no mixing', () => {
    const walks = ids(some(3, (p) => p.category === 'walks')), parks = ids(some(2, (p) => p.category === 'parks'));
    const l = autoLists(kept({ ranking: { great: [walks[2], parks[0], walks[0]], fine: [walks[1], parks[1]], no: [] } }), place).slice(2);
    expect(l).toEqual([expect.objectContaining({ title: 'Top walks and rides', ranked: true, placeIds: [walks[2], walks[0], walks[1]] })]);
  });
  it('splits coffee from the rest of food, and leaves out what they wouldn’t go back to', () => {
    const coffee = ids(some(4, (p) => p.kind === 'coffee')), pizza = ids(some(1, (p) => p.kind === 'pizza'));
    const l = autoLists(kept({ ranking: { great: [pizza[0], ...coffee.slice(0, 3)], fine: [], no: [coffee[3]] } }), place).slice(2);
    expect(l.map((x) => [x.title, x.placeIds.length])).toEqual([['Top food', 4], ['Top coffee and sweets', 3]]);
    expect(autoLists(kept({ ranking: { great: coffee.slice(0, 2), fine: [], no: [coffee[2]] } }), place)).toHaveLength(2);
  });
  it('has ids no list of their own can take', () => { expect(of().id.startsWith('auto-')).toBe(false); });
});

describe('suggesting places', () => {
  const liked = (great: string[], p: Partial<Liked> = {}): Liked => ({ checkins: great, ranking: { great, fine: [], no: [] }, visits: {}, favorites: [], least: [], ...p });
  it('only offers places they’ve been to and liked', () => {
    const d = liked(['loved'], { checkins: ['loved', 'once', 'twice', 'fav', 'meh', 'hated'], ranking: { great: ['loved'], fine: ['meh'], no: ['hated'] }, visits: { once: [1], twice: [1, 2], meh: [1, 2], hated: [1, 2] }, favorites: ['fav', 'never-been', 'hated'] });
    expect(likedPlaces(d)).toEqual(['loved', 'fav', 'twice']);
  });
  it('wants every word of the title to fit, and any one if none fits them all', () => {
    const [museum] = some(1, (p) => p.kind === 'museum'), [cinema] = some(1, (p) => p.kind === 'cinema'), [walk] = some(1, (p) => p.kind === 'walk'), find = (title: string, d: Place[]) => ids(suggest({ title, placeIds: [] }, liked(ids(d)), place).places);
    expect(find('Rainy day museums', [museum, cinema, walk])).toEqual([museum.id]);
    expect(find('Rainy day museums', [cinema, walk])).toEqual([cinema.id]);
    expect(find('Weekend walks', [museum, cinema, walk])).toEqual([walk.id]);
  });
  it('finds coffee for study cafés, accent or not, and skips what’s already on it', () => {
    const [a, b] = some(2, (p) => p.kind === 'coffee'), d = liked([a.id, b.id]);
    expect(ids(suggest({ title: 'Best study cafés', placeIds: [a.id] }, d, place).places)).toEqual([b.id]);
    expect(suggest({ title: 'best study cafes', placeIds: [] }, d, place).places).toHaveLength(2);
  });
  it('says when it can’t tell what a title means, and understands every starter', () => {
    const [a] = some(1, () => true);
    expect(suggest({ title: 'Zzyzx', placeIds: [] }, liked([a.id]), place)).toEqual({ places: [a], sure: false });
    for (const x of IDEAS) expect(suggest({ title: x.title, placeIds: [] }, liked([]), place), x.title).toEqual({ places: [], sure: true });
  });
});

describe('sharing as text', () => {
  const say = (p: Place) => p.kind;
  it('numbers a ranked list, and gives each place its line', () => {
    const [a, b] = some(2, () => true), l = { ...setLine(of(a.id, b.id, 'gone'), a.id, 'Sit outside'), ranked: true, note: 'For spring' };
    expect(listText(l, place, say)).toBe(`Mine\nFor spring\n\n1. ${a.name} (${a.kind})\n   Sit outside\n2. ${b.name} (${b.kind})`);
    expect(listText({ ...l, ranked: false, note: undefined }, place, say)).toContain(`Mine\n\n• ${a.name}`);
  });
  it('stops before it’s too long to read', () => { const l = of(...ids(some(SHARED + 3, () => true))); expect(listText(l, place, say)).toMatch(/\nAnd 3 more\.$/); });
});

describe('saving', () => {
  const d = (...lists: Collection[]): Synced => ({ ...blank, lists }), one: Collection = { ...of('a', 'b'), id: 'l1' }, two: Collection = { ...of('c'), id: 'l2' };
  it('adds, replaces in place and removes', () => {
    const s = useStore.getState(); s.set(blank); s.saveList(one); s.saveList(two); s.saveList(move(one, 'a', 1));
    expect(useStore.getState().lists.map((l) => l.placeIds)).toEqual([['c'], ['b', 'a']]);
    s.removeList('l2'); expect(useStore.getState().lists.map((l) => l.id)).toEqual(['l1']);
  });
  it('keeps edits to different lists from two devices, and lists made on either', () => {
    const three = { ...of('d'), id: 'l3' }, four = { ...of('e'), id: 'l4' };
    const m = merge(d(one, two), d(three, move(one, 'a', 1), two), d(four, one, add(two, 'z')));
    expect(Object.fromEntries(m.lists.map((l) => [l.id, l.placeIds]))).toEqual({ l1: ['b', 'a'], l2: ['c', 'z'], l3: ['d'], l4: ['e'] });
    expect(sameData(merge(m, m, m), m)).toBe(true);
  });
  it('doesn’t bring back a deleted list, and lets this device win a tie', () => {
    expect(merge(d(one, two), d(two), d(one, two)).lists).toEqual([two]);
    expect(merge(d(one), d(retitle(one, 'Here')), d(retitle(one, 'There'))).lists[0].title).toBe('Here');
  });
});
