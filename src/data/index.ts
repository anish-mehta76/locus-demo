import { useCallback, useEffect, useState } from 'react';
import { details } from '@/config/kinds';
import type { Category, City, Hood, Place, StartPoint } from '@/types';
import indexJson from '../../public/data/index.json';
import type { CityFile, IndexFile, StateFile } from './format';
import { hash01, slug } from './hash';
import { loadState } from './load';
import { SHANGHAI } from './shanghai.seed';
import { STATE_NAMES } from './state-names';

/**
 * Real places come from Overture Maps (open data), one file per state, read when you first go there.
 * To switch to a places API later, change `loadCity`; nothing else knows where places come from.
 */
const index = indexJson as unknown as IndexFile;
export type CityData = { city: City; hoods: Hood[]; places: Place[]; outline: number[][]; starts: StartPoint[] };

const ABROAD: City = { id: 'shanghai', name: 'Shanghai', state: 'China', lat: 31.227, lng: 121.47, population: 24870000, hoodCount: 4, placeCount: 20 };
export const CITIES: City[] = [...index.cities.map(([id, name, state, lat, lng, population, hoodCount, placeCount]) => ({ id, name, state, lat, lng, population, hoodCount, placeCount })), ABROAD];
const cityById = new Map(CITIES.map((c) => [c.id, c]));
const hoods = new Map<string, Hood>(), places = new Map<string, Place>(), inHood = new Map<string, Place[]>(), ready = new Map<string, CityData>(), states = new Map<string, Promise<StateFile>>();

export const isUS = (c: City) => c.id !== 'shanghai';
export const stateName = (code: string) => STATE_NAMES[code] ?? code;
export const city = (id: string): City => cityById.get(id) ?? cityById.get('new-york-ny')!;
export const place = (id: string) => places.get(id);
/** Always returns something readable, even before that city has loaded. */
export const hood = (id: string): Hood => hoods.get(id) ?? { id, cityId: id.split(':')[0], name: (id.split(':')[1] ?? id).split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' '), lat: 0, lng: 0, count: 0 };
export const cityOfPlace = (placeId: string) => placeId.split('~')[0];
export const cityData = (id: string) => ready.get(id);
export const hoodsOf = (cityId: string) => ready.get(cityId)?.hoods ?? [];
export const placesIn = (hoodIds: string[]) => hoodIds.flatMap((h) => inHood.get(h) ?? []);
export const loadedCities = () => [...ready.values()];

function build(c: City, f: CityFile, demo = false): CityData {
  const taken = new Set<string>();
  const hs = f.h.map(([name, lat, lng, borough, count]): Hood => {
    let key = slug(name);
    if (taken.has(key)) key += `-${slug(borough || 'b')}`;
    taken.add(key);
    return { id: `${c.id}:${key}`, cityId: c.id, name, lat, lng, borough: borough || undefined, count };
  });
  const ps = f.p.map(([name, kind, lat, lng, h, address]): Place => {
    const [category, k] = index.kinds[kind];
    return { id: `${c.id}~${Math.floor(hash01(name + lat + lng) * 36 ** 6).toString(36)}`, name, category: category as Category, kind: k, lat, lng, hoodId: hs[h].id, cityId: c.id, address, demo, ...details(k) };
  });
  hs.forEach((h) => hoods.set(h.id, h));
  hs.forEach((h) => inHood.set(h.id, []));
  ps.forEach((p) => { places.set(p.id, p); inHood.get(p.hoodId)!.push(p); });
  const data = { city: c, hoods: hs, places: ps, outline: f.o, starts: f.s.map(([name, lat, lng], i) => ({ id: `s${i}`, name, lat, lng })) };
  ready.set(c.id, data);
  return data;
}
function buildShanghai(): CityData {
  const p = SHANGHAI.flatMap((h, i) => h.places.map(([name, category, kind], j): CityFile['p'][number] => {
    const a = j * 2.4 + i, r = 0.0035 + j * 0.0012;
    return [name, index.kinds.findIndex(([c, k]) => c === category && k === kind), +(h.lat + r * Math.sin(a)).toFixed(5), +(h.lng + r * Math.cos(a)).toFixed(5), i, ''];
  }));
  const d = build(ABROAD, { h: SHANGHAI.map((h) => [h.hood, h.lat, h.lng, 0, h.places.length]), p, o: [], s: [['People’s Square', 31.2323, 121.4737], ['Jing’an Temple metro', 31.2236, 121.4451]] }, true);
  const lines = SHANGHAI.flatMap((h) => h.places.map((x) => x[3]));
  d.places.forEach((x, i) => { x.blurb = lines[i]; });
  return d;
}
export async function loadCity(id: string): Promise<CityData> {
  const have = ready.get(id);
  if (have) return have;
  if (id === 'shanghai') return buildShanghai();
  const c = cityById.get(id);
  if (!c) throw new Error('No such city');
  if (!states.has(c.state)) states.set(c.state, loadState(c.state).catch((e) => { states.delete(c.state); throw e; }));
  const file = await states.get(c.state)!;
  return ready.get(id) ?? build(c, file[id]);
}
/** Loads a city for a screen, with a retry for bad connections. */
export function useCity(id: string) {
  const [, bump] = useState(0), [failed, setFailed] = useState(false);
  const retry = useCallback(() => { setFailed(false); loadCity(id).then(() => bump((n) => n + 1), () => setFailed(true)); }, [id]);
  useEffect(() => { if (!ready.has(id)) retry(); }, [id, retry]);
  return { data: ready.get(id), failed, retry };
}
export function searchCities(q: string, limit = 8) {
  const k = q.trim().toLowerCase();
  if (!k) return [];
  const score = (c: City) => { const n = c.name.toLowerCase(); return n === k ? 3 : n.startsWith(k) ? 2 : n.includes(k) || stateName(c.state).toLowerCase().startsWith(k) ? 1 : 0; };
  return CITIES.map((c) => ({ c, s: score(c) })).filter((x) => x.s).sort((a, b) => b.s - a.s || b.c.population - a.c.population).slice(0, limit).map((x) => x.c);
}
