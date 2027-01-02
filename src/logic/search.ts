import { CITIES, city, cityData, hood, inCity, loadedCities } from '@/data';
import type { City, Hood, Place } from '@/types';
import { area } from './describe';
import { cityTitle, namedCity, startsCity } from './find-city';
import { anyMatch, findPlaces, fixWord, isKindWord, named, NO_FILTERS, plain, SMALL, typos, type FindContext } from './find';
import { km } from './geo';

/** Making sense of a whole search: "baltimore", "pizza boston", "bars in astoria", "coffee near yonkers". */
export type Area = { cityId: string; /** Left out when it's the whole city. */ hoodIds?: Set<string>; /** "Boston", "Astoria" */ name: string; /** "in Boston", "on Long Island" */ where: string; city?: City; borough?: string; hoods: Hood[] };
export type Scope = { area: Area; /** What's left once the area is taken out. Empty when the area was all they typed. */ rest: string };

const hoodName = (id: string) => { const h = hood(id); return `${h.name} ${h.borough ?? ''}`; };
export const NAMES_ONLY: Pick<FindContext, 'hoodName'> = { hoodName };
/** Every city close enough to count as around here. */
const around = new Map<string, Set<string>>();
export function aroundHere(c: City) { let x = around.get(c.id); if (!x) around.set(c.id, (x = new Set([c.id, ...CITIES.filter((y) => km(c, y) <= 70 /* Long Island's middle is 64 from New York's */).map((y) => y.id)]))); return x; }

const hoodsBy = new WeakMap<object, Map<string, Hood[]>>();
/** The neighborhoods and boroughs of an open city, by the name people would type. */
function hoodsNamed(cityId: string) {
  const data = cityData(cityId)!;
  let by = hoodsBy.get(data);
  if (!by) {
    hoodsBy.set(data, (by = new Map()));
    const put = (name: string, h: Hood) => { const k = name.replace(/^the /, ''), had = by!.get(k); if (had) { if (!had.includes(h)) had.push(h); } else by!.set(k, [h]); };
    // A borough goes in first and alone, so "Brooklyn" is all of it.
    for (const h of data.hoods) if (h.borough) put(plain(h.borough), h);
    const boroughs = new Set(by.keys());
    for (const h of data.hoods) { const k = plain(h.name); if (!boroughs.has(k.replace(/^the /, ''))) put(k, h); }
  }
  return by;
}
/** Bigger than this, a city wins over a neighborhood of the same name. Manhattan, Kansas doesn't. */
const BIG = 3e5;
const inHood = (cityId: string, hoods: Hood[], k: string, near = true): Area => { const b = hoods[0].borough, all = !!b && plain(b).replace(/^the /, '') === k, name = all ? b : near ? hoods[0].name : `${hoods[0].name}, ${city(cityId).name}`; return { cityId, hoodIds: new Set(hoods.map((h) => h.id)), name, where: `in ${area(name)}`, borough: all ? b : undefined, hoods }; };
function areaNamed(s: string, here: Set<string>): { area: Area; fuzzy: boolean } | null {
  const k = s.replace(/^the /, ''), words = k.split(' ');
  if (k.length < 2 || words.every((w) => SMALL.has(w) || isKindWord(w))) return null;
  const local = loadedCities().flatMap((c) => { const hoods = hoodsNamed(c.city.id).get(k); return hoods ? [{ id: c.city.id, hoods }] : []; }).sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id)) || b.hoods.length - a.hoods.length);
  // "Downtown" somewhere far off could be any of a dozen.
  if (local.length > 1 && !here.has(local[0].id)) local.length = 0;
  const c = namedCity(s, here), sure = c && !c.fuzzy ? c : null;
  if (local.length && !(sure && !sure.town && (sure.city.population > BIG || here.has(sure.city.id) || !here.has(local[0].id)))) return { area: inHood(local[0].id, local[0].hoods, k, here.has(local[0].id)), fuzzy: false };
  if (sure) {
    const towns = sure.town && cityData(sure.city.id) ? hoodsNamed(sure.city.id).get(plain(sure.town)) : undefined;
    return { area: towns ? inHood(sure.city.id, towns, k) : { cityId: sure.city.id, name: cityTitle(sure.city), where: inCity({ ...sure.city, name: cityTitle(sure.city) }), city: sure.city, hoods: [] }, fuzzy: false };
  }
  if (k.length > 5) for (const d of loadedCities().filter((x) => here.has(x.city.id))) for (const [name, hoods] of hoodsNamed(d.city.id)) if (name.length > 5 && typos(k, name, 1) < 9) return { area: inHood(d.city.id, hoods, name), fuzzy: true };
  return c ? { area: { cityId: c.city.id, name: cityTitle(c.city), where: inCity({ ...c.city, name: cityTitle(c.city) }), city: c.city, hoods: [] }, fuzzy: true } : null;
}
const LINK = new Set(['in', 'near', 'around', 'at', 'on', 'by']), FILLER = new Set([...SMALL, 'things', 'do', 'see', 'go', 'what', 'where', 'eat', 'fun', 'stuff']);
/**
 * The area someone named, or null to look everywhere as usual. `pool` is what "everywhere" would search: when it already has what
 * they typed, a guess at an area gives way to it. So "brooklyn bridge" stays a bridge, and "zoo san diego" becomes San Diego's zoo.
 */
export function readSearch(q: string, pool: Place[], here: Set<string>): Scope | null {
  const k = plain(q), words = k ? k.split(' ') : [];
  if (k.length < 2) return null;
  const has = (phrase: string) => pool.some((p) => named(p, phrase, NAMES_ONLY)), found = () => anyMatch(pool, q, NAMES_ONLY);
  const all = areaNamed(k, here);
  if (all && (!all.fuzzy || !has(k))) return { area: all.area, rest: '' };
  const left = (w: string[]) => (w.every((x) => FILLER.has(x)) ? '' : w.join(' ')), asks = (w: string[]) => !left(w) || w.every((x) => SMALL.has(x) || isKindWord(x));
  for (let i = 1; i < words.length; i++) {
    const link = LINK.has(words[i - 1]), a = areaNamed(words.slice(i).join(' '), here), rest = words.slice(0, link ? i - 1 : i);
    if (!a || (!rest.length && !link)) continue;
    if (link || asks(rest) ? !a.fuzzy || !has(k) : !found()) return { area: a.area, rest: left(rest) };
  }
  for (let i = words.length - 1; i > 0; i--) {
    const first = words.slice(0, i).join(' '), rest = words.slice(i), a = first.length > 2 ? areaNamed(first, here) : null;
    if (!a) continue;
    // "Boston pizza" is a wish, "Brooklyn Bridge" is a name.
    if (asks(rest) && !a.fuzzy ? !has(k) || (!!a.area.city && !here.has(a.area.cityId)) : !found()) return { area: a.area, rest: left(rest) };
  }
  return null;
}
/** The places in an area, once its city has loaded. */
export const placesInArea = (a: Area): Place[] => { const all = cityData(a.cityId)?.places ?? []; return a.hoodIds ? all.filter((p) => a.hoodIds!.has(p.hoodId)) : all; };
/** Places around here but outside the area with what was typed in their name, like an Astoria Seafood that isn't in Astoria. */
export function namesakes(q: string, pool: Place[], a: Area, here: Set<string>, limit = 3): Place[] {
  const k = plain(q), right = k.split(' ').map((w) => fixWord(w) ?? w).join(' '), whole = (p: Place, x: string) => named(p, x, NAMES_ONLY) && ` ${plain(p.name)} `.includes(` ${x} `);
  return pool.filter((p) => here.has(p.cityId) && (a.hoodIds ? !a.hoodIds.has(p.hoodId) : p.cityId !== a.cityId) && (whole(p, k) || (right !== k && whole(p, right)))).sort((x, y) => y.fame - x.fame || x.name.length - y.name.length || (x.name < y.name ? -1 : 1)).slice(0, limit);
}
/** A search of places that are already loaded, for lists with no room to show areas on their own. */
export function searchLoaded(places: Place[], q: string, c: { scoreOf?: FindContext['scoreOf']; here?: Set<string> } = {}): Place[] {
  const here = c.here ?? new Set(places.length ? [places[0].cityId] : []), s = readSearch(q, places, here), ctx = { scoreOf: c.scoreOf ?? (() => 6), hoodName, here, strict: startsCity(q) };
  const inside = s && places.filter((p) => p.cityId === s.area.cityId && (!s.area.hoodIds || s.area.hoodIds.has(p.hoodId)));
  // Somewhere these places aren't. Look for it as a name instead.
  if (!s || !inside?.length) return findPlaces(places, { ...NO_FILTERS, q }, 'best', ctx).list;
  return [...findPlaces(inside, { ...NO_FILTERS, q: s.rest }, s.rest ? 'best' : 'known', { ...ctx, lead: q }).list, ...namesakes(q, places, s.area, here)];
}
