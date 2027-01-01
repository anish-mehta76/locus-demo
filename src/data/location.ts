import * as Location from 'expo-location';
import { create } from 'zustand';
import { km } from '@/logic/geo';
import type { City, LatLng, Place, StartPoint } from '@/types';
import { CITIES, cityData, loadCity } from '.';

/** Where the phone is, for as long as the app is open. It lives in memory only: never saved, never sent. */
type Here = { at: LatLng | null; state: 'idle' | 'asking' | 'ready' | 'refused' | 'failed'; ask: () => Promise<LatLng | null>; forget: () => void };
const late = <X,>(p: Promise<X>, ms: number) => new Promise<X>((yes, no) => { const id = setTimeout(() => no(new Error('late')), ms); p.then((x) => { clearTimeout(id); yes(x); }, (e) => { clearTimeout(id); no(e); }); });
/** `ask` brings up the system's question. Call it from a tap, or from Explore, which starts where the person is. */
export const useHere = create<Here>((set) => ({
  at: null, state: 'idle', forget: () => set({ at: null, state: 'idle' }),
  ask: async () => {
    set({ state: 'asking' });
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) { set({ at: null, state: 'refused' }); return null; }
      const { coords } = await late(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 15000);
      const at = { lat: coords.latitude, lng: coords.longitude };
      set({ at, state: 'ready' });
      return at;
    } catch { set({ at: null, state: 'failed' }); return null; }
  },
}));
export const WHY_NOT = {
  refused: 'Location is off for this app. You can turn it on in your browser or phone settings, or search for a place instead.',
  failed: 'We couldn’t work out where you are. Try again outside, or search for a place instead.',
};
/** Cities whose center is within reach, closest first. Long Island and other wide areas need a generous radius. */
export function citiesNear(at: LatLng, within = 60, limit = 3): City[] {
  return CITIES.map((c) => ({ c, d: km(at, c) })).filter((x) => x.d <= within).sort((a, b) => a.d - b.d).slice(0, limit).map((x) => x.c);
}
export function closest(at: LatLng, places: Place[]) {
  let best: { p: Place; d: number } | null = null;
  for (const p of places) { if (p.path) continue; const d = km(at, p); if (!best || d < best.d) best = { p, d }; }
  return best;
}
/** The closest place to someone, so which city and neighborhood they're in. A city's center can be nearer than the one they're really in, so this looks at places. */
export async function whereabouts(at: LatLng, within = 10): Promise<Place | null> {
  const near = citiesNear(at);
  await Promise.allSettled(near.map((c) => loadCity(c.id)));
  const best = closest(at, near.flatMap((c) => cityData(c.id)?.places ?? []));
  return best && best.d <= within ? best.p : null;
}
/**
 * "Where I am" as a start for a plan. A saved plan keeps its start, so this gives the closest place on our map, not the
 * position itself. Null when they're nowhere near the city.
 */
export function startNear(at: LatLng, cityId: string): StartPoint | null {
  const near = closest(at, cityData(cityId)?.places ?? []);
  return near && near.d <= 2.5 ? { id: 'here', name: `near ${near.p.name}`, lat: near.p.lat, lng: near.p.lng } : null;
}
/** For the plan screen: `ask` on tap, then `point` or a `note` saying why there isn't one. */
export function useStartHere(cityId: string): { point: StartPoint | null; note: string; asking: boolean; ask: () => Promise<StartPoint | null> } {
  const { at, state, ask } = useHere(), point = at && startNear(at, cityId);
  return {
    point, asking: state === 'asking', ask: async () => { const x = await ask(); return x && startNear(x, cityId); },
    note: state === 'refused' || state === 'failed' ? WHY_NOT[state] : at && !point ? 'You’re not close to anything on this map, so the day will start wherever’s best.' : '',
  };
}
