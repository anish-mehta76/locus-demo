import { city, hood, inCity, isArea, hoodsOf, place, placesIn } from '@/data';
import { planDay, type DayOptions } from '@/logic/itinerary';
import type { Trip } from '@/store';

/** Westchester and Long Island are spread out, so a day there is planned by car unless you say otherwise. */
export const travelFor = (cityId: string): DayOptions['travel'] => (isArea(cityId) ? 'car' : 'transit');
export const defaultOptions = (cityId = ''): DayOptions => ({ start: 600, end: 1320, weekday: new Date().getDay(), budget: 'medium', travel: travelFor(cityId) });
/** Builds a day around the user's favorite home places. A very small town may not have a full day in it. */
export function makeHomeGuide(d: { homeHood: string; favorites: string[]; least: string[]; swipes: Trip['swipes'] }): Trip | null {
  const h = hood(d.homeHood);
  const options = { ...defaultOptions(h.cityId), weekday: 6 };
  const swipes = { ...d.swipes, ...Object.fromEntries(d.favorites.map((f) => [f, 'like' as const])), ...Object.fromEntries(d.least.map((f) => [f, 'dislike' as const])) };
  const favs = d.favorites.filter((id) => place(id)?.hoodId === h.id);
  const attempt = (hoods: (typeof h)[], mustInclude: string[]) => planDay({
    places: placesIn(hoods.map((x) => x.id)).filter((p) => !d.least.includes(p.id)), hoods, scoreOf: (p) => (swipes[p.id] === 'like' ? 95 : 50), options, mustInclude,
  });
  const all = hoodsOf(h.cityId), plan = attempt([h], favs) ?? attempt([h], []) ?? attempt(all, []);
  return plan && { id: 'home-guide', title: `A day ${plan.areas.length > 1 ? inCity(city(h.cityId)) : `in ${h.name}`}`, cityId: h.cityId, hoodIds: plan.areas.includes(h.id) && plan.areas.length === 1 ? [h.id] : plan.areas, mode: 'taste', options, swipes, must: [], later: [], plan, guide: 'private' };
}
