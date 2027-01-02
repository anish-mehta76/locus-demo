import { expect, it } from 'vitest';
import { cityIn } from '@/logic/find-city';

it('finds the city a list’s name mentions, and nothing where there is none', () => {
  expect(cityIn('Chicago weekend')?.id).toBe('chicago-il'); expect(cityIn('Girls’ trip to New York')?.id).toBe('new-york-ny'); expect(cityIn('Philly with Bob')?.id).toBe('philadelphia-pa');
  for (const t of ['', 'Summer food', 'Date night ideas', 'Birthday dinner', 'The best trip', 'Mom visiting', 'Long weekend', 'Places to try', 'Coffee spots', 'Spring break']) expect(cityIn(t)?.id, t).toBeUndefined();
});
