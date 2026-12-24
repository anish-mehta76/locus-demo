import type { City, Hood, Place } from '@/types';
import { CITIES, HOODS, PLACES, RATINGS, USERS } from './seed';

/** Swap this object for one backed by a places API; nothing else reads the seed directly. */
export interface PlaceSource {
  cities: City[];
  hoods: Hood[];
  place(id: string): Place | undefined;
  inHoods(hoodIds: string[]): Place[];
  /** Loads a destination. The flight plays while this runs. */
  loadCity(cityId: string): Promise<Place[]>;
}
const byId = new Map(PLACES.map((p) => [p.id, p]));
export const placeSource: PlaceSource = {
  cities: CITIES,
  hoods: HOODS,
  place: (id) => byId.get(id),
  inHoods: (ids) => PLACES.filter((p) => ids.includes(p.hoodId)),
  loadCity: async (cityId) => {
    const found = PLACES.filter((p) => p.cityId === cityId);
    if (!found.length) throw new Error('No places here yet');
    return found;
  },
};
export const city = (id: string) => CITIES.find((c) => c.id === id)!;
export const hood = (id: string) => HOODS.find((h) => h.id === id)!;
export const hoodsOf = (cityId: string) => HOODS.filter((h) => h.cityId === cityId);
export { RATINGS as DEMO_RATINGS, USERS as DEMO_USERS };
