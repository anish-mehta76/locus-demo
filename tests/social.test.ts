import { beforeAll, describe, expect, it } from 'vitest';
import { hood, loadCity, place, placesIn } from '@/data';
import { FRIENDS, sampleRatings, sampleUser, sampleWants } from '@/data/people';
import { apartLine, bothLine, dayFit, localProfile, overlap, partyOf, savedByFriends, similarPeople, together } from '@/logic/overlap';
import type { World } from '@/logic/ratings';
import { CATEGORIES, type Taste } from '@/types';

const NY = 'new-york-ny', FH = `${NY}:forest-hills`;
const taste = (t: Partial<Taste> = {}): Taste => ({ ...(Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste), ...t });
const world = (friends = ['u-bob', 'u-mei', 'u-ruth'], blocked: string[] = []): World => ({ viewerId: 'me', user: sampleUser, mine: [], ratings: (id) => sampleRatings(place(id)!), friendIds: new Set(friends), blockedIds: new Set(blocked), isLocal: (u, h) => u.homeHood === h });
beforeAll(async () => { await Promise.all([NY, 'chicago-il'].map(loadCity)); });

describe('taste overlap', () => {
  const a = taste({ food: 90, museums: 20 }), b = taste({ food: 85, museums: 90 });
  it('is full for the same taste, symmetric, and lower the further apart', () => {
    expect(overlap(a, a)!.percent).toBe(100);
    expect(overlap(a, b)!.percent).toBe(overlap(b, a)!.percent);
    expect(overlap(a, b)!.percent).toBeLessThan(overlap(a, taste({ food: 80, museums: 30 }))!.percent);
  });
  it('says what is shared and who leans where', () => {
    const o = overlap(a, b)!;
    expect(o.both).toEqual(['food']);
    expect(o.apart).toEqual([{ c: 'museums', mine: false }]);
    expect(bothLine(o)).toBe('You both go for food.');
    expect(apartLine(o, 'Mei')).toBe('Mei is keener on museums.');
    expect(together(o, 'Mei')).toBe('Meet for a meal, then let Mei pick the next stop.');
  });
  it('claims nothing for someone with no opinions yet', () => expect(overlap(taste(), b)).toBeNull());
});
describe('people like you', () => {
  it('only suggests visible people who are not friends, blocked or already asked', () => {
    const me = taste({ food: 92, walks: 74 }), got = similarPeople(world(), me, FRIENDS);
    expect(got[0].u.id).toBe('u-noor');
    expect(got.length).toBeLessThanOrEqual(4);
    expect(got.every(({ u }) => u.privacy === 'everyone' && !['u-bob', 'u-mei', 'u-ruth'].includes(u.id))).toBe(true);
    expect(got.map((x) => x.o.percent)).toEqual(got.map((x) => x.o.percent).sort((x, y) => y - x));
    expect(similarPeople(world([], ['u-noor']), me, FRIENDS).some((x) => x.u.id === 'u-noor')).toBe(false);
    expect(similarPeople(world(), me, FRIENDS, ['u-noor']).some((x) => x.u.id === 'u-noor')).toBe(false);
  });
  it('gives every sample person a real neighborhood', () => expect(FRIENDS.every((f) => placesIn([f.homeHood]).length > 0 && hood(f.homeHood).count > 0)).toBe(true));
});
describe('friends’ lists', () => {
  it('puts shared places first and leaves private friends out', () => {
    const lists: Record<string, string[]> = { 'u-bob': ['a', 'b'], 'u-mei': ['c', 'b'], 'u-ruth': ['c', 'd'] };
    const got = savedByFriends(world(), (u) => lists[u.id]);
    expect(got[0]).toMatchObject({ id: 'b' });
    expect(got.map((x) => x.id)).not.toContain('d');
    expect(got.find((x) => x.id === 'c')!.by.map((u) => u.id)).toEqual(['u-mei']);
    expect(savedByFriends(world(), (u) => lists[u.id], ['b']).map((x) => x.id)).not.toContain('b');
  });
  it('ends', () => {
    const all = [...placesIn([FH]), ...placesIn([`${NY}:astoria`])];
    expect(savedByFriends(world(['u-bob', 'u-mei', 'u-dante']), (u) => sampleWants(u, all)).length).toBeLessThanOrEqual(6);
  });
});
describe('local taste', () => {
  it('finds places locals rate well above visitors', () => {
    const x = localProfile(world(), placesIn([FH]))!;
    expect(x).not.toBeNull();
    for (const f of x.favorites) expect(f.locals - f.visitors).toBeGreaterThanOrEqual(0.5);
    expect(x.favorites.length).toBeLessThanOrEqual(3);
  });
  it('stays quiet with too little to go on', () => {
    expect(localProfile(world(), placesIn([FH]).slice(0, 3))).toBeNull();
    expect(localProfile({ ...world(), ratings: () => [] }, placesIn([FH]))).toBeNull();
  });
  it('uses only the database’s averages for a real account', () => {
    const real = (locals: number, everyone: number) => ({ ...world(), ratings: () => { throw new Error('sample ratings used'); }, crowd: () => ({ locals: { avg: 9, count: locals }, everyone: { avg: 8, count: everyone } }) });
    const x = localProfile(real(5, 10), placesIn([FH]))!;
    expect(x.favorites[0]).toMatchObject({ locals: 9, visitors: 7 });
    expect(localProfile(real(5, 6), placesIn([FH]))).toBeNull(); // one visitor is a person, not an average
  });
});
describe('going together', () => {
  it('leaves out private friends and strangers', () => expect(partyOf(world(), ['u-bob', 'u-ruth', 'u-lena', 'nobody']).map((x) => x.id)).toEqual(['u-bob']));
  it('finds a different stop for each person', () => {
    const all = placesIn([FH, `${NY}:astoria`]), food = all.find((p) => p.category === 'food')!, park = all.find((p) => p.category === 'parks')!;
    const [a, b] = dayFit([food, park], [{ id: 'a', name: 'A', taste: taste({ food: 95, parks: 60 }) }, { id: 'b', name: 'B', taste: taste({ parks: 95, food: 60 }) }]);
    expect([a.best, b.best]).toEqual([food, park]);
    expect(a.percent).toBe(78);
    expect(dayFit([], [a.who])).toEqual([]);
  });
});
