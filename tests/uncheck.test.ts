import { beforeEach, expect, it } from 'vitest';
import { merge } from '@/logic/merge';
import { blank, useStore } from '@/store';

beforeEach(() => useStore.setState({ ...blank }));
it('takes back a check-in with its visits, rank and comparisons, and leaves what they wrote', () => {
  const s = useStore.getState();
  s.checkIn('a'); s.checkIn('b'); s.setTip('a', 'Go early');
  useStore.setState({ ranking: { great: ['a', 'b'], fine: [], no: [] }, journal: { e: { id: 'e', placeId: 'a', at: 1 } as never } }); s.prefer('a', 'b');
  s.uncheck('a');
  const d = useStore.getState();
  expect(d.checkins).toEqual(['b']); expect(d.ranking.great).toEqual(['b']); expect(d.visits.a).toBeUndefined(); expect(d.when.a).toBeUndefined(); expect(d.duels).toEqual([]);
  expect(d.tips.a).toBe('Go early'); expect(d.journal.e).toBeTruthy(); expect(d.visits.b).toHaveLength(1);
});
it('stays taken back after saving to an account that still has it', () => {
  useStore.getState().checkIn('a');
  const base = { ...useStore.getState() };
  useStore.getState().uncheck('a');
  const both = merge(base, useStore.getState(), base);
  expect(both.checkins).toEqual([]); expect(both.visits.a).toBeUndefined();
});
