import { describe, expect, it } from 'vitest';
import { sampleFollowers, sampleFollowing, FRIENDS } from '@/data/people';
import { myActivity, says } from '@/logic/feed';

const at = (day: string) => new Date(`${day}T18:00:00`).getTime(), none = { checkins: [], visits: {}, when: {}, wants: [], tips: {}, journal: {} };
describe('your own activity', () => {
  it('joins a visit with its ranking and tip on the same day', () => {
    const [x, ...rest] = myActivity({ ...none, checkins: ['a'], visits: { a: [at('2026-12-01')] }, when: { a: at('2026-12-01') }, tips: { a: 'Go early' } }, () => 9);
    expect(rest).toEqual([]);
    expect(x).toMatchObject({ placeId: 'a', day: '2026-12-01', visit: 'first', score: 9, tip: 'Go early' });
  });
  it('lists each time you went back, newest first', () => {
    const list = myActivity({ ...none, checkins: ['a'], visits: { a: [at('2026-12-05'), at('2026-11-01')] }, when: { a: at('2026-12-05') } }, () => null);
    expect(list.map((i) => [i.day, i.visit])).toEqual([['2026-12-05', 'again'], ['2026-11-01', 'first']]);
  });
  it('marks a journal note as private unless it was shared', () => {
    const e = (id: string, placeId: string, shared?: boolean) => ({ id, placeId, at: at('2026-12-02'), note: 'x', shared });
    const list = myActivity({ ...none, journal: { p: e('p', 'a'), s: e('s', 'b', true) } }, () => null);
    expect(list.map((i) => i.entries?.[0].private)).toEqual([true, undefined]);
  });
  it('drops saved places once you’ve been, and speaks to you', () => {
    const list = myActivity({ ...none, checkins: ['a'], wants: ['a', 'b'], when: { a: at('2026-12-01'), b: at('2026-12-01') } }, () => null);
    expect(list.filter((i) => i.saved).map((i) => i.placeId)).toEqual(['b']);
    expect(says(list.find((i) => i.saved)!, true)).toBe('saved this for later');
  });
});
it('sample people’s followers and following agree with each other', () => {
  for (const u of FRIENDS) for (const x of sampleFollowing(u)) expect(sampleFollowers(x).map((f) => f.id)).toContain(u.id);
});
