import { city, loadCity, loadMoved, place as placeNow } from '@/data';
import type { MovedFile } from '@/data/format';
import type { Place } from '@/types';
import { citiesInUse, type Data } from '.';

/**
 * When a map update corrects a pin or folds a town into a bigger area, ids change. This moves everything
 * someone saved over to the new ids, and lets go of places that are no longer on the map.
 */
export function carryOver(d: Data, moved: MovedFile, area: (cityId: string) => string, place: (id: string) => Place | undefined): Partial<Data> {
  const now = (id: string) => (place(id) ? id : moved.places[id] ?? id), known = (id: string) => !!place(id);
  const list = (ids: string[]) => [...new Set(ids.map(now))].filter(known);
  const keyed = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [now(k), v]).filter(([k]) => known(k as string))) as Record<string, T>;
  const { great, fine, no } = d.ranking;
  return {
    homeHood: moved.hoods[d.homeHood] ?? d.homeHood, checkins: list(d.checkins), wants: list(d.wants ?? []), favorites: list(d.favorites), least: list(d.least),
    swipes: keyed(d.swipes), tips: keyed(d.tips), ranking: { great: list(great), fine: list(fine), no: list(no) },
    trips: d.trips.flatMap((t) => {
      const stops = t.plan.stops.map((s) => ({ ...s, placeId: now(s.placeId) }));
      if (!stops.every((s) => known(s.placeId))) return [];
      const areas = [...new Set(stops.map((s) => place(s.placeId)!.hoodId))];
      return [{ ...t, cityId: area(t.cityId), hoodIds: [...new Set([...t.hoodIds.map((h) => moved.hoods[h] ?? h), ...areas])], swipes: keyed(t.swipes), must: list(t.must), later: list(t.later), ...(t.stays && { stays: keyed(t.stays) }), plan: { ...t.plan, stops, areas } }];
    }),
  };
}
/** Every place id in the saved data. */
export const savedPlaces = (d: Data) => [...d.checkins, ...(d.wants ?? []), ...d.favorites, ...d.least, ...d.ranking.great, ...d.ranking.fine, ...d.ranking.no, ...Object.keys(d.swipes), ...Object.keys(d.tips), ...d.trips.flatMap((t) => t.plan.stops.map((s) => s.placeId))];
/** Loads every city the data mentions. If the map has been updated since, returns the changes that follow places to their new ids. */
export async function getReady(d: Data): Promise<Partial<Data>> {
  await Promise.all(citiesInUse(d).map(loadCity));
  const home = d.homeHood.split(':')[0], stale = savedPlaces(d).some((i) => !placeNow(i)) || city(home).id !== home;
  return stale ? carryOver(d, await loadMoved(), (id) => city(id).id, placeNow) : {};
}
