import { describe, expect, it } from 'vitest';
import { firstBase, merge, same, sameData, type Synced } from '@/logic/merge';

const none: Synced = { name: '', homeHood: 'h', favorites: [], least: [], swipes: {}, overrides: {}, checkins: [], wants: [], ranking: { great: [], fine: [], no: [] }, tips: {}, privacy: 'friends', trips: [], when: {}, visits: {}, duels: [], overrideAt: {}, journal: {}, lists: [], challenges: {}, activity: false, bio: '', photo: '', ring: '', banner: '', mostFriends: 0 };
const d = (p: Partial<Synced>): Synced => ({ ...none, ...p });
const trip = (id: string, title = id) => ({ id, title }) as Synced['trips'][number];

describe('merging two devices', () => {
  const base = d({ name: 'Ana', checkins: ['a', 'b'], swipes: { a: 'like' }, ranking: { great: ['a', 'b'], fine: [], no: [] }, trips: [trip('t1')] });
  it('keeps what each device added', () => {
    const mine = { ...base, checkins: ['a', 'b', 'c'], ranking: { great: ['c', 'a', 'b'], fine: [], no: [] }, trips: [trip('t2'), trip('t1')] };
    const theirs = { ...base, checkins: ['a', 'b', 'd'], ranking: { great: ['a', 'b'], fine: ['d'], no: [] }, name: 'Anna', trips: [trip('t3'), trip('t1')] };
    const m = merge(base, mine, theirs);
    expect(m.checkins).toEqual(['a', 'b', 'd', 'c']);
    expect(m.ranking).toEqual({ great: ['c', 'a', 'b'], fine: ['d'], no: [] });
    expect(m.name).toBe('Anna');
    expect(m.trips.map((t) => t.id).sort()).toEqual(['t1', 't2', 't3']);
  });
  it('does not bring back what one device removed', () => {
    const m = merge(base, { ...base, swipes: {}, trips: [] }, { ...base, checkins: ['a'], ranking: { great: ['a'], fine: [], no: [] } });
    expect(m).toMatchObject({ swipes: {}, trips: [], checkins: ['a'], ranking: { great: ['a'], fine: [], no: [] } });
  });
  it('joins want-to-go lists, newest first, minus anywhere either device has now been', () => {
    const b = d({ wants: ['x', 'y'] });
    expect(merge(b, d({ wants: ['new', 'x', 'y'] }), d({ wants: ['other', 'x'], checkins: ['y'] })).wants).toEqual(['new', 'other', 'x']);
    expect(merge(b, d({ wants: ['y'] }), d({ wants: ['x', 'y'] })).wants).toEqual(['y']);
  });
  it('leaves a place in one pile, and lets this device win a tie', () => {
    const m = merge(base, { ...base, ranking: { great: ['a'], fine: ['b'], no: [] } }, { ...base, ranking: { great: ['a'], fine: [], no: ['b'] } });
    expect(m.ranking).toEqual({ great: ['a'], fine: ['b'], no: [] });
    const moved = merge(base, { ...base, ranking: { great: ['b', 'a'], fine: [], no: [] } }, { ...base, ranking: { great: ['a'], fine: [], no: ['b'] } });
    expect(moved.ranking).toEqual({ great: ['a'], fine: [], no: ['b'] });
  });
  it('keeps both sets of places on a first sign-in, and the account’s own profile', () => {
    const mine = d({ name: 'Guest', homeHood: 'x', checkins: ['z'], ranking: { great: ['z'], fine: [], no: [] }, trips: [trip('home-guide', 'mine'), trip('t9')] });
    const theirs = { ...base, trips: [trip('home-guide', 'theirs')] };
    const m = merge(firstBase(none, mine, theirs), mine, theirs);
    expect(m).toMatchObject({ name: 'Ana', homeHood: 'h', checkins: ['a', 'b', 'z'] });
    expect(m.ranking.great.slice().sort()).toEqual(['a', 'b', 'z']);
    expect(m.trips.map((t) => t.title).sort()).toEqual(['t9', 'theirs']);
  });
  it('brings along a day planned before signing in, without touching the account’s profile', () => {
    const guest = d({ trips: [trip('planned-first')], checkins: ['z'] }), m = merge(firstBase(none, guest, base), guest, base);
    expect(m).toMatchObject({ name: 'Ana', homeHood: 'h', swipes: { a: 'like' }, checkins: ['a', 'b', 'z'] });
    expect(m.trips.map((t) => t.id).sort()).toEqual(['planned-first', 't1']);
  });
  it('keeps every visit and answer from both devices, once each', () => {
    const one = { win: 'a', lose: 'b', at: 5 }, two = { win: 'b', lose: 'c', at: 3 };
    const mine = d({ when: { a: 10, b: 2 }, visits: { a: [1, 10] }, duels: [one], overrides: { food: 80 }, overrideAt: { food: 9 } });
    const theirs = d({ when: { a: 7, c: 4 }, visits: { a: [1, 7], c: [4] }, duels: [two, one], overrides: { food: 60 }, overrideAt: { food: 6, parks: 2 } });
    const m = merge(d({ overrides: { food: 60 } }), mine, theirs);
    expect(m).toMatchObject({ when: { a: 10, b: 2, c: 4 }, visits: { a: [1, 7, 10], c: [4] }, duels: [two, one], overrides: { food: 80 }, overrideAt: { food: 9 } });
    expect(m.overrideAt).not.toHaveProperty('parks'); // taken off, so its date goes too
    expect(sameData(merge(m, m, m), m)).toBe(true);
    expect(sameData(merge(d({}), theirs, mine), { ...m, overrides: { food: 60 } })).toBe(true); // either way round, except this device wins the tie
  });
  it('ignores key order and missing values, but not real changes', () => {
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameData(base, { ...base, checkins: ['b', 'a'] })).toBe(true);
    expect(sameData(base, { ...base, ranking: { great: ['b', 'a'], fine: [], no: [] } })).toBe(false);
  });
});
