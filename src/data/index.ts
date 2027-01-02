import { useCallback, useEffect, useState } from 'react';
import { rankedAs } from '@/logic/ranking';
import { suggestWalks } from '@/logic/suggest-walks';
import { details } from '@/config/kinds';
import type { Category, City, Hood, Place, StartPoint } from '@/types';
import indexJson from '../../public/data/index.json';
import type { AboutFile, CityFile, IndexFile, MovedFile, StateFile } from './format';
import { hash01, slug } from './hash';
import { loadAbout, loadMoved as readMoved, loadOutlines, loadState } from './load';
import retiredJson from './retired.json';
import { SHANGHAI } from './shanghai.seed';
import { STATE_NAMES } from './state-names';

/**
 * Real places come from open map data (Overture Maps, OpenStreetMap, Wikidata), one file per state, read when you first go there.
 * To switch to a places API later, change `loadCity`; nothing else knows where places come from.
 */
const index = indexJson as unknown as IndexFile;
export type CityData = { city: City; hoods: Hood[]; places: Place[]; shapes?: number[][][]; parks?: [name: string, ...rings: number[][]][]; starts: StartPoint[] };

const ABROAD: City = { id: 'shanghai', name: 'Shanghai', state: 'China', lat: 31.227, lng: 121.47, population: 24870000, hoodCount: SHANGHAI.length, placeCount: SHANGHAI.reduce((n, h) => n + h.places.length, 1) };
export const CITIES: City[] = [...index.cities.map(([id, name, state, lat, lng, population, hoodCount, placeCount]) => ({ id, name, state, lat, lng, population, hoodCount, placeCount })), ABROAD];
const cityById = new Map(CITIES.map((c) => [c.id, c]));
const hoods = new Map<string, Hood>(), places = new Map<string, Place>(), inHood = new Map<string, Place[]>(), core = new Map<string, number>(), ready = new Map<string, CityData>(), states = new Map<string, Promise<StateFile>>();

export const isUS = (c: City) => c.id !== 'shanghai';
export const stateName = (code: string) => STATE_NAMES[code] ?? code;
/** Westchester and Long Island are areas made of towns, not cities made of neighborhoods. */
const towns = index.towns ?? {}, moved = index.moved ?? {};
export const isArea = (id: string) => id in towns;
export const hoodWord = (id: string, n: number) => (isArea(id) ? (n === 1 ? 'town' : 'towns') : n === 1 ? 'neighborhood' : 'neighborhoods');
export const inCity = (c: City) => `${c.id === 'long-island-ny' ? 'on' : 'in'} ${c.name}`;
export const city = (id: string): City => cityById.get(id) ?? cityById.get(moved[id]) ?? cityById.get('new-york-ny')!;
export const place = (id: string) => places.get(id);
/** Places a map update took off the list, like chains. Not offered anywhere, but still known by id, so what people saved about them stays.
 * These are the first ones. Later ones are in their city's own file, under `x`, so they don't slow down opening the app. */
const retired = retiredJson as unknown as { places: Record<string, CityFile['p']>; moved: Record<string, string> };
/** How many places count toward knowing a neighborhood. The extra restaurants don't, or nobody could be an expert where there are a thousand of them. */
export const coreCount = (hoodId: string) => core.get(hoodId) ?? 0;
/** What a place is ranked against: only others with the same answer. */
export const categoryOf = (id: string) => { const p = places.get(id); return p && rankedAs(p); };
/** Always returns something readable, even before that city has loaded. */
export const hood = (id: string): Hood => hoods.get(id) ?? { id, cityId: id.split(':')[0], name: (id.split(':')[1] ?? id).split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' '), lat: 0, lng: 0, count: 0 };
export const cityOfPlace = (placeId: string) => placeId.split('~')[0];
export const cityData = (id: string) => ready.get(id);
export const hoodsOf = (cityId: string) => ready.get(cityId)?.hoods ?? [];
export const placesIn = (hoodIds: string[]) => hoodIds.flatMap((h) => inHood.get(h) ?? []);
export const loadedCities = () => [...ready.values()];
const heard = new Set<(cityId: string) => void>();
/** Runs each time a city's places have been read. */
export const onCityLoaded = (tell: (cityId: string) => void) => { heard.add(tell); };

const placeId = (cityId: string, name: string, lat: number, lng: number) => `${cityId}~${Math.floor(hash01(name + lat + lng) * 36 ** 6).toString(36)}`;
/** The areas with write-ups and contact details of their own. */
const DEEP = ['new-york-ny', 'westchester-ny', 'long-island-ny'], lines = new Map<string, string>();
/** One line on what a neighborhood is like, where we have one. */
export const hoodLine = (id: string) => lines.get(id);
function build(c: City, f: CityFile, demo = false, about?: AboutFile | null): CityData {
  const taken = new Set<string>();
  const hs = f.h.map(([name, lat, lng, borough, count]): Hood => {
    let key = slug(name);
    if (taken.has(key)) key += `-${slug(borough || 'b')}`;
    taken.add(key);
    return { id: `${c.id}:${key}`, cityId: c.id, name, lat, lng, borough: borough || undefined, count };
  });
  const read = ([name, kind, lat, lng, h, address, fame = 0, hours]: CityFile['p'][number]): Place => {
    const [category, sourceKind] = index.kinds[kind];
    // Older catalog files use one code for both kinds of animal attraction.
    const k = sourceKind === 'zoo' && /aquarium|oceanarium/i.test(name) ? 'aquarium' : sourceKind;
    return { id: placeId(c.id, name, lat, lng), name, category: category as Category, kind: k, lat, lng, hoodId: hs[h].id, cityId: c.id, address, demo, fame: fame as Place['fame'], ...details(k), ...(hours && { open: hours[0], close: hours[1], closedDays: hours[2], hoursKnown: true }) };
  };
  const ps = f.p.map(read);
  f.w?.forEach(([name, kind, h, minutes, length, line, flat, fame]) => {
    const path = Array.from({ length: flat.length / 2 }, (_, i) => ({ lat: flat[i * 2] / 1e5, lng: flat[i * 2 + 1] / 1e5 })), { lat, lng } = path[0], [category, k] = index.kinds[kind];
    ps.push({ ...details(k), id: placeId(c.id, name, lat, lng), name, category: category as Category, kind: k, lat, lng, hoodId: hs[h].id, cityId: c.id, address: '', demo, fame: fame as Place['fame'], minutes, blurb: line, path, end: path[path.length - 1], km: length });
  });
  if (!demo) {
    const walks = suggestWalks(hs, ps);
    const byId = new Map(hs.map(h => [h.id, h]));
    for (const walk of walks) byId.get(walk.hoodId)!.count++;
    ps.push(...walks);
  }
  if (about) {
    Object.entries(about.h).forEach(([id, line]) => lines.set(id, line));
    for (const p of ps) { const x = about.p[p.id]; if (x) p.more = { about: x.b, highlights: x.h, tip: x.t, cuisine: x.c, web: x.w, phone: x.n, year: x.y, outdoor: !!x.o, vegan: !!x.v, veggie: !!x.g, reserve: !!x.r, access: !!x.a }; }
  }
  for (const [i, cuisine] of Object.entries(f.cuisines ?? {})) {
    const p = ps[Number(i)];
    if (!p.more?.cuisine?.length) p.more = { ...p.more, cuisine: [cuisine] };
  }
  hs.forEach((h) => core.set(h.id, 0));
  ps.forEach((p) => core.set(p.hoodId, core.get(p.hoodId)! + 1));
  for (const [name, kind, lat, lng, h, address, cuisine] of f.r ?? []) {
    const [category, k] = index.kinds[kind];
    hs[h].count++;
    ps.push({ id: placeId(c.id, name, lat, lng), name, category: category as Category, kind: k, lat, lng,
      hoodId: hs[h].id, cityId: c.id, address, demo, fame: 0, ...details(k), ...(cuisine && { more: { cuisine: [cuisine] } }) });
  }
  hs.forEach((h) => hoods.set(h.id, h));
  hs.forEach((h) => inHood.set(h.id, []));
  for (const row of [...(retired.places[c.id] ?? []), ...(f.x ?? []).map((gone): CityFile['p'][number] => [...gone, ''])]) { const p = read(row); places.set(p.id, p); }
  ps.forEach((p) => { places.set(p.id, p); inHood.get(p.hoodId)!.push(p); });
  const data = { city: c, hoods: hs, places: ps, shapes: f.b, parks: f.g, starts: f.s.map(([name, lat, lng], i) => ({ id: `s${i}`, name, lat, lng })) };
  ready.set(c.id, data);
  heard.forEach((tell) => tell(c.id));
  return data;
}
function buildShanghai(): CityData {
  const p = SHANGHAI.flatMap((h, i) => h.places.map(([name, category, kind], j): CityFile['p'][number] => {
    const a = j * 2.4 + i, r = 0.0035 + j * 0.0012;
    return [name, index.kinds.findIndex(([c, k]) => c === category && k === kind), +(h.lat + r * Math.sin(a)).toFixed(5), +(h.lng + r * Math.cos(a)).toFixed(5), i, ''];
  }));
  // Approximate waypoints from Jing’an Temple past Plaza 66 to West Nanjing Road station.
  const shopping = index.kinds.findIndex(([c, k]) => c === 'walks' && k === 'shopping street');
  const start = SHANGHAI.findIndex(h => h.hood === 'Jing’an');
  const w: CityFile['w'] = [[
    'West Nanjing Road window walk', shopping, start, 60, 1.9,
    'Start at Jing’an Temple and head east along West Nanjing Road. Take your time with the window displays around Plaza 66, then keep going to West Nanjing Road station.',
    [3122492, 12144392, 3122680, 12144570, 3122870, 12144900, 3122960, 12145350, 3122985, 12145997], 2,
  ]];
  const d = build(ABROAD, { h: SHANGHAI.map((h, i) => [h.hood, h.lat, h.lng, 0, h.places.length + Number(i === start)]), p, w, o: [], s: [['People’s Square', 31.2323, 121.4737], ['Jing’an Temple metro', 31.2236, 121.4451]] }, true);
  const lines = SHANGHAI.flatMap((h) => h.places.map((x) => x[3]));
  lines.forEach((line, i) => { d.places[i].blurb = line; });
  return d;
}
export { loadOutlines };
export const loadMoved = async (): Promise<MovedFile> => { const m = await readMoved(); return { ...m, places: { ...retired.moved, ...m.places } }; };
/** Starts fetching a city without reading it in yet, which is the part that can hold up an animation. */
export function warmCity(id: string) {
  const c = cityById.get(id);
  if (!c || ready.has(id) || !isUS(c)) return;
  if (!states.has(c.state)) states.set(c.state, loadState(c.state).catch((e) => { states.delete(c.state); throw e; }));
  states.get(c.state)!.catch(() => {}); // whoever opens the city hears about it
}
export async function loadCity(asked: string): Promise<CityData> {
  const id = moved[asked] ?? asked;
  const have = ready.get(id);
  if (have) return have;
  if (id === 'shanghai') return buildShanghai();
  const c = cityById.get(id);
  if (!c) throw new Error('No such city');
  if (!states.has(c.state)) states.set(c.state, loadState(c.state).catch((e) => { states.delete(c.state); throw e; }));
  // The write-ups are a bonus: without them the city still opens.
  const [file, about] = await Promise.all([states.get(c.state)!, DEEP.includes(id) ? loadAbout(id).catch(() => null) : null]);
  return ready.get(id) ?? build(c, file[id], false, about);
}
/** Loads a city for a screen, with a retry for bad connections. */
export function useCity(id: string) {
  const [, bump] = useState(0), [failed, setFailed] = useState(false);
  const retry = useCallback(() => { setFailed(false); loadCity(id).then(() => bump((n) => n + 1), () => setFailed(true)); }, [id]);
  useEffect(() => { if (!ready.has(id)) retry(); }, [id, retry]);
  return { data: ready.get(id), failed, retry };
}
/** The town inside this area that a search was probably after: "Yonkers" finds Westchester. */
export function townFor(q: string, c: City) {
  const k = q.trim().toLowerCase(), all = towns[c.id] ?? [];
  if (k.length < 2 || c.name.toLowerCase().startsWith(k)) return undefined;
  return all.find((t) => t.toLowerCase() === k) ?? all.find((t) => t.toLowerCase().startsWith(k));
}
/** What people type, and what the map calls it. The Strip isn't legally in Las Vegas, but in a town called Paradise. */
const SHORT: Record<string, string> = { nyc: 'new york', sf: 'san francisco', 'san fran': 'san francisco', la: 'los angeles', dc: 'washington', 'washington dc': 'washington', philly: 'philadelphia', nola: 'new orleans', vegas: 'las vegas', 'las vegas strip': 'paradise', 'the strip': 'paradise', bmore: 'baltimore', stl: 'saint louis', villanova: 'radnor' };
const spelled = (s: string) => s.toLowerCase().replace(/^st\.? /, 'saint ').replace(/^ft\.? /, 'fort ');
export function searchCities(q: string, limit = 8) {
  const typed = q.trim().toLowerCase().replace(/,.*$/, ''), k = SHORT[typed.replace(/\./g, '')] ?? spelled(typed);
  if (!k) return [];
  const score = (c: City) => { const n = spelled(c.name); return n === k ? 3 : n.startsWith(k) ? 2 : n.includes(k) || stateName(c.state).toLowerCase().startsWith(k) ? 1 : 0; };
  const viaTown = (c: City) => { const n = townFor(q, c)?.toLowerCase(); return !n ? 0 : n === k ? 2.5 : 1.5; };
  return CITIES.map((c) => ({ c, s: Math.max(score(c), viaTown(c)) })).filter((x) => x.s).sort((a, b) => b.s - a.s || b.c.population - a.c.population).slice(0, limit).map((x) => x.c);
}
