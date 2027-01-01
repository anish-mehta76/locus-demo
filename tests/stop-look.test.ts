import { expect, it, vi } from 'vitest';
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('@/ui/full-screen', () => ({ useFull: { setState: () => {} } }));
vi.mock('@/ui/theme', () => ({ useLayout: () => ({}) }));
vi.mock('@/ui/icons', () => ({ Bike: 'bike' }));
vi.mock('@/features/shared', () => ({ TAG_ICON: { eat: 'eat', live: 'live', walks: 'walks', fun: 'fun' } }));
import { stopLook } from '@/features/day-view';
import type { Place } from '@/types';

const at = (kind: string) => ({ kind }) as Place;
it('gives each kind of stop its own look', () => {
  expect(stopLook(at('sushi'), undefined, true)).toMatchObject({ icon: 'eat', name: 'Restaurant' });
  expect(stopLook(at('sushi'), undefined, true).bg).not.toBe(stopLook(at('sushi'), undefined, false).bg);
  expect(stopLook(at('bike ride'), undefined, true).icon).toBe('bike');
});
it('marks a game as a game wherever it is, but a stadium tour as the stadium', () => {
  const game = { game: { name: 'Bruins' } } as never, tour = { game: { name: 'Tour', tour: true } } as never;
  expect(stopLook(at('stadium'), game, true)).toMatchObject({ icon: 'live', name: 'Game' });
  expect(stopLook(at('stadium'), tour, true).icon).toBe('fun');
});
