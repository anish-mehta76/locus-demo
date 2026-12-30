import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
import { loadCity, place, placesIn } from '@/data';
import { layOut } from '@/logic/itinerary';
import { pick } from '@/logic/merge';
import { blank, citiesInUse, useStore, type Trip } from '@/store';
import { carryOver, savedPlaces } from '@/store/carry-over';

const FH = 'new-york-ny:forest-hills', options = { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'transit' } as const;
let ids: string[];
const day = (id: string, title = id): Trip => ({ id, title, cityId: 'new-york-ny', hoodIds: [FH], mode: 'mix', options, swipes: {}, must: [], later: [], plan: layOut(ids.map((x) => place(x)!), options) });
const now = () => useStore.getState();
beforeAll(async () => { await loadCity('new-york-ny'); ids = placesIn([FH]).slice(0, 3).map((p) => p.id); });
beforeEach(() => useStore.setState(blank));

describe('a draft', () => {
  it('stays out of the saved plans, and out of the account', () => {
    now().set({ draft: day('a') });
    expect(now().trips).toEqual([]);
    expect(pick(now())).not.toHaveProperty('draft');
    expect(JSON.stringify(pick(now()))).toBe(JSON.stringify(pick(blank)));
  });
  it('can be changed without being saved', () => {
    now().set({ draft: day('a') });
    now().editTrip({ ...now().draft!, title: 'Slow Saturday' });
    expect(now().draft?.title).toBe('Slow Saturday'); expect(now().trips).toEqual([]);
  });
  it('becomes one saved plan, with its changes, and stops being a draft', () => {
    now().set({ draft: day('a') }); now().editTrip(day('a', 'Mine')); now().saveTrip(now().draft!);
    expect(now().trips.map((t) => t.title)).toEqual(['Mine']); expect(now().draft).toBeNull();
    now().editTrip(day('a', 'Later'));
    expect(now().trips.map((t) => t.title)).toEqual(['Later']); expect(now().draft).toBeNull();
  });
  it('is left alone when another plan is saved, changed or deleted', () => {
    now().set({ draft: day('a') }); now().saveTrip(day('b')); now().editTrip(day('b', 'B')); now().removeTrip('b');
    expect(now().draft?.id).toBe('a'); expect(now().trips).toEqual([]);
  });
  it('has its city loaded after a reload, even before someone sets up', () => {
    const d = { ...blank, draft: day('a') };
    expect(citiesInUse(d)).toEqual(['new-york-ny']); expect(savedPlaces(d)).toEqual(ids);
  });
  it('follows a map update like a saved plan, and goes if none of it is left', () => {
    const run = (draft: Trip | null, known: (id: string) => boolean) => carryOver({ ...blank, draft }, { places: {}, hoods: {} } as never, (id) => id, (id) => (known(id) ? place(id) : undefined));
    expect(run(day('a'), (id) => id !== ids[0]).draft?.plan.stops.map((s) => s.placeId).sort()).toEqual(ids.slice(1).sort());
    expect(run(day('a'), () => false).draft).toBeNull();
    expect(run(null, () => true)).not.toHaveProperty('draft'); // so loading the account can't clear one
  });
  it('copes with data saved before drafts existed', () => {
    const { draft: _, ...old } = blank;
    expect(citiesInUse(old as never)).toEqual([]); expect(savedPlaces(old as never)).toEqual([]);
  });
});
