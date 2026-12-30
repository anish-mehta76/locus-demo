import type { MovedFile } from '@/data/format';
import { layOut } from '@/logic/itinerary';
import type { Place } from '@/types';
import type { Data } from '.';

/**
 * When a map update corrects a pin or folds a town into a bigger area, ids change. This moves everything
 * someone saved over to the new ids, and lets go of places that are no longer on the map.
 */
export function carryOver(d: Data, moved: MovedFile, area: (cityId: string) => string, place: (id: string) => Place | undefined): Partial<Data> {
  const now = (id: string) => (place(id) ? id : moved.places[id] ?? id), known = (id: string) => !!place(id);
  const list = (ids: string[]) => [...new Set(ids.map(now))].filter(known);
  const keyed = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [now(k), v]).filter(([k]) => known(k as string))) as Record<string, T>;
  const { great, fine, no } = d.ranking;
  const duels = (d.duels ?? []).map((x) => ({ ...x, win: now(x.win), lose: now(x.lose) })).filter((x) => known(x.win) && known(x.lose) && x.win !== x.lose);
  return {
    homeHood: moved.hoods[d.homeHood] ?? d.homeHood, checkins: list(d.checkins), wants: list(d.wants ?? []), favorites: list(d.favorites), least: list(d.least),
    swipes: keyed(d.swipes), tips: keyed(d.tips), when: keyed(d.when ?? {}), visits: keyed(d.visits ?? {}), duels, ranking: { great: list(great), fine: list(fine), no: list(no) },
    trips: d.trips.flatMap((t) => {
      const all = t.plan.stops.map((s) => ({ ...s, placeId: now(s.placeId) })), left = all.filter((s) => known(s.placeId));
      if (!left.length) return [];
      const stays = t.stays && keyed(t.stays);
      // One stop leaving the map isn't a reason to lose the day. The rest keep their order, with the times worked out again.
      const plan = left.length === all.length ? { ...t.plan, stops: all } : layOut(left.map((s) => place(s.placeId)!), t.options, stays), { stops } = plan;
      const areas = [...new Set(stops.map((s) => place(s.placeId)!.hoodId))];
      return [{ ...t, cityId: area(t.cityId), hoodIds: [...new Set([...t.hoodIds.map((h) => moved.hoods[h] ?? h), ...areas])], swipes: keyed(t.swipes), must: list(t.must), later: list(t.later), ...(stays && { stays }), ...(left.length < all.length && { own: true }), plan: { ...plan, areas } }];
    }),
  };
}
/** Every place id in the saved data. `when` is left out: it keeps dates for places since taken off every list, in cities that may not be loaded. */
export const savedPlaces = (d: Data) => [...d.checkins, ...(d.wants ?? []), ...d.favorites, ...d.least, ...d.ranking.great, ...d.ranking.fine, ...d.ranking.no, ...Object.keys(d.swipes), ...Object.keys(d.tips), ...Object.keys(d.visits ?? {}), ...(d.duels ?? []).flatMap((x) => [x.win, x.lose]), ...d.trips.flatMap((t) => t.plan.stops.map((s) => s.placeId))];
