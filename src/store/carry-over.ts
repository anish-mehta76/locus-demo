import { city, loadCity, loadMoved, place as placeNow } from '@/data';
import type { MovedFile } from '@/data/format';
import { layOut } from '@/logic/itinerary';
import type { Place } from '@/types';
import { citiesInUse, type Data, type Trip } from '.';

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
  const follow = (t: Trip): Trip[] => {
    const all = t.plan.stops.map((s) => ({ ...s, placeId: now(s.placeId) })), left = all.filter((s) => known(s.placeId));
    if (!left.length) return [];
    const stays = t.stays && keyed(t.stays);
    // One stop leaving the map isn't a reason to lose the day. The rest keep their order, with the times worked out again.
    const plan = left.length === all.length ? { ...t.plan, stops: all } : layOut(left.map((s) => place(s.placeId)!), t.options, stays), { stops } = plan;
    const areas = [...new Set(stops.map((s) => place(s.placeId)!.hoodId))];
    return [{ ...t, cityId: area(t.cityId), hoodIds: [...new Set([...t.hoodIds.map((h) => moved.hoods[h] ?? h), ...areas])], swipes: keyed(t.swipes), must: list(t.must), later: list(t.later), ...(stays && { stays }), ...(left.length < all.length && { own: true }), plan: { ...plan, areas } }];
  };
  return {
    homeHood: moved.hoods[d.homeHood] ?? d.homeHood, checkins: list(d.checkins), wants: list(d.wants ?? []), favorites: list(d.favorites), least: list(d.least),
    swipes: keyed(d.swipes), tips: keyed(d.tips), when: keyed(d.when ?? {}), visits: keyed(d.visits ?? {}), duels, ranking: { great: list(great), fine: list(fine), no: list(no) },
    journal: Object.fromEntries(Object.entries(d.journal ?? {}).map(([k, e]) => [k, { ...e, placeId: now(e.placeId) }] as const).filter(([, e]) => known(e.placeId))),
    lists: (d.lists ?? []).map((l) => ({ ...l, placeIds: list(l.placeIds), notes: keyed(l.notes) })),
    trips: d.trips.flatMap(follow), ...(d.draft && { draft: follow(d.draft)[0] ?? null }),
  };
}
/** Every place id in the saved data. `when` is left out: it keeps dates for places since taken off every list, in cities that may not be loaded. */
export const savedPlaces = (d: Data) => [...d.checkins, ...(d.wants ?? []), ...d.favorites, ...d.least, ...d.ranking.great, ...d.ranking.fine, ...d.ranking.no, ...Object.keys(d.swipes), ...Object.keys(d.tips), ...Object.keys(d.visits ?? {}), ...(d.duels ?? []).flatMap((x) => [x.win, x.lose]), ...Object.values(d.journal ?? {}).map((e) => e.placeId), ...(d.lists ?? []).flatMap((l) => l.placeIds), ...[...d.trips, ...(d.draft ? [d.draft] : [])].flatMap((t) => t.plan.stops.map((s) => s.placeId))];
/** Loads every city the data mentions. If the map has been updated since, returns the changes that follow places to their new ids. */
export async function getReady(d: Data): Promise<Partial<Data>> {
  await Promise.all(citiesInUse(d).map(loadCity));
  const home = d.homeHood.split(':')[0], stale = savedPlaces(d).some((i) => !placeNow(i)) || city(home).id !== home;
  return stale ? carryOver(d, await loadMoved(), (id) => city(id).id, placeNow) : {};
}
