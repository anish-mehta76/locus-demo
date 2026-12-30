import { beforeEach, describe, expect, it } from 'vitest';
import { sharedGuides } from '@/logic/friend-guides';
import { rank, viewScore, type Crowd, type World } from '@/logic/ratings';
import { placeScore, reasonFor, type ScoreInput } from '@/logic/score';
import { clearPeople, takeCity, takePeople, usePeople } from '@/store/people';
import { CATEGORIES, type Place, type Rating, type Taste, type User } from '@/types';

const spot = (id: string, category: Place['category'] = 'food') => ({ id, name: id, category, kind: 'pizza', hoodId: 'c:h', cityId: 'c', fame: 0, lat: 0, lng: 0, blurb: '' }) as unknown as Place;
const taste = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
const person = (id: string, homeHood: string, privacy: User['privacy'] = 'friends'): User => ({ id, name: id, username: id, homeHood, cityId: 'c', privacy, taste, demo: false });
const people: Record<string, User> = { me: person('me', 'c:h'), bob: person('bob', 'c:h') };
const world = (crowd: Record<string, Crowd>, rows: Rating[] = [], home = 'c:h'): World => ({ viewerId: 'me', user: (id) => (id === 'me' ? person('me', home) : people[id]), ratings: (id) => rows.filter((r) => r.placeId === id), mine: [], friendIds: new Set(['bob']), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h, crowd: (id) => crowd[id] });
const both = (avg: number, count: number): Crowd => ({ locals: { avg, count }, everyone: { avg, count } });
const mine = (score: number): Rating => ({ userId: 'me', placeId: 'a', score });

describe('real averages', () => {
  it('waits for three ratings, and counts yours as one of them', () => {
    expect(viewScore(world({ a: both(8, 2) }), spot('a'), { view: 'everyone' })).toEqual({ score: null, count: 2, wider: undefined });
    expect(viewScore(world({ a: both(8, 2) }, [mine(5)]), spot('a'), { view: 'everyone' })).toEqual({ score: 7, count: 3 });
    expect(viewScore(world({}), spot('a'), { view: 'locals' })).toEqual({ score: null, count: 0, wider: 'everyone' });
  });
  it('counts you as a local only where you are one', () => {
    expect(viewScore(world({ a: both(8, 3) }, [mine(4)], 'c:x'), spot('a'), { view: 'locals' })).toEqual({ score: 8, count: 3 });
    expect(viewScore(world({ a: both(8, 3) }, [mine(4)]), spot('a'), { view: 'locals' })).toEqual({ score: 7, count: 4 });
  });
  it('shape the plan: well-rated places score higher, and a trusted friend counts only for what you trust them on', () => {
    const rows: Rating[] = [{ userId: 'bob', placeId: 'a', score: 9.8 }, { userId: 'bob', placeId: 'm', score: 9.8 }];
    const input = (trust: ScoreInput['trust'], crowd: Record<string, Crowd> = {}): ScoreInput => ({ world: world(crowd, rows), taste, trust, swipes: {}, mode: 'mix' });
    expect(placeScore(input({}, { a: both(9.5, 20) }), spot('a'))).toBeGreaterThan(placeScore(input({}, { a: both(5.5, 20) }), spot('a')) + 15);
    const trusts = { bob: { food: 'high' as const } };
    expect(placeScore(input(trusts), spot('a'))).toBeGreaterThan(placeScore(input({}), spot('a')) + 5);
    expect(placeScore(input(trusts), spot('m', 'museums'))).toBe(placeScore(input({}), spot('m', 'museums')));
    expect(reasonFor(input(trusts), spot('a'))).toBe('bob gave this a 9.8');
    expect(reasonFor(input({}, { a: both(9, 12) }), spot('a'))).toBe('9.0 from 12 locals');
    expect(rank(world({ a: both(6, 9), b: both(9, 9) }), [spot('a'), spot('b')], { view: 'locals' }).map((r) => r.place.id)).toEqual(['b', 'a']);
  });
});
describe('people from the database', () => {
  const guide = { id: 'g', title: 'Out', cityId: 'c', hoodIds: ['c:h'], options: { start: 600, end: 1320, weekday: 6, budget: 'medium' as const, travel: 'walk' as const }, plan: { stops: [{ placeId: 'c~1', arrive: 600, leave: 660, travelFromPrev: 0 }], areas: ['c:h'], travelTotal: 0, travelToEnd: 0, spend: 0 } };
  const reply = { friends: [{ id: 'bob', username: 'bob', name: 'Bob', seen: true, homeHood: 'c:h', privacy: 'friends' as const, taste: { food: 90 }, ratings: [['c~1', 8.5]] as [string, number][], wants: ['c~2'], guides: [guide] }, { id: 'quiet', username: 'quiet', name: 'Quiet', seen: false }], incoming: [], outgoing: [], trust: [], blocked: [], reported: [] };
  beforeEach(clearPeople);
  it('joins a friend’s score with their tip, whichever arrives first', () => {
    const tips = [{ userId: 'bob', name: 'Bob', username: 'bob', placeId: 'c~1', score: 8.5, tip: 'Go early', local: true }, { userId: 'pat', name: 'Pat', username: 'pat', placeId: 'c~1', score: 6, tip: 'Loud', local: false }];
    for (const order of [0, 1]) {
      clearPeople();
      const steps = [() => takePeople(reply), () => takeCity('c', { scores: { 'c~1': [8, 3, 7.5, 4] }, tips })];
      (order ? steps.reverse() : steps).forEach((f) => f());
      const s = usePeople.getState();
      expect(s.byPlace.get('c~1')).toHaveLength(2);
      expect(s.byPlace.get('c~1')).toContainEqual({ userId: 'bob', placeId: 'c~1', score: 8.5, tip: 'Go early', local: true });
      expect(s.crowd['c~1']).toEqual({ locals: { avg: 8, count: 3 }, everyone: { avg: 7.5, count: 4 } });
      expect(s.users.bob.taste).toMatchObject({ food: 90, museums: 50 }); expect(s.users.pat.privacy).toBe('everyone');
    }
    takeCity('c', { scores: {}, tips: [] });
    expect(usePeople.getState().crowd).toEqual({}); expect(usePeople.getState().byPlace.get('c~1')).toEqual([{ userId: 'bob', placeId: 'c~1', score: 8.5 }]);
  });
  it('treats a friend who shares nothing as private', () => { takePeople(reply); expect(usePeople.getState().users.quiet).toMatchObject({ privacy: 'me', homeHood: '' }); });
  it('offers a friend’s public guide only where every stop still exists', () => {
    takePeople(reply);
    const s = usePeople.getState(), w = { ...world({}), user: (id: string) => s.users[id], friendIds: new Set(['bob', 'quiet']) };
    expect(sharedGuides(w, s.of, 'c', () => true).map((f) => f().line)).toEqual(['By Bob, who lives here']);
    expect(sharedGuides(w, s.of, 'c', () => false)).toEqual([]); expect(sharedGuides(w, s.of, 'd', () => true)).toEqual([]);
  });
});
