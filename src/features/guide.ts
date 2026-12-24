import { hood, hoodsOf, placeSource } from '@/data';
import { planDay, type DayOptions } from '@/logic/itinerary';
import type { Trip } from '@/store';

export const defaultOptions = (): DayOptions => ({ start: 600, end: 1320, weekday: new Date().getDay(), budget: 'medium', travel: 'transit' });
/** Builds a day around the user's favorite home places. */
export function makeHomeGuide(d: { homeHood: string; favorites: string[]; least: string[]; swipes: Trip['swipes'] }): Trip {
  const h = hood(d.homeHood), hoods = hoodsOf(h.cityId);
  const options = { ...defaultOptions(), weekday: 6 };
  const swipes = { ...d.swipes, ...Object.fromEntries(d.favorites.map((f) => [f, 'like' as const])), ...Object.fromEntries(d.least.map((f) => [f, 'dislike' as const])) };
  const places = placeSource.inHoods([h.id]).filter((p) => !d.least.includes(p.id));
  const favs = d.favorites.filter((id) => placeSource.place(id)?.hoodId === h.id);
  const input = { places, hoods: [h], scoreOf: (p: { id: string }) => (swipes[p.id] === 'like' ? 95 : 50), options };
  const plan = planDay({ ...input, mustInclude: favs }) ?? planDay(input)!;
  return { id: 'home-guide', title: `A day in ${h.name}`, cityId: hoods[0].cityId, hoodIds: [h.id], mode: 'taste', options, swipes, must: favs, later: [], plan, guide: 'private' };
}
