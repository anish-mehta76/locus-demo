import { cityData, hood, isArea } from '@/data';
import type { Hood, LatLng, Place, StartPoint } from '@/types';
import { fixWord, plain, typos } from './find';
import { tourUrl } from './games';
import { km } from './geo';
import { searchLoaded } from './search';

/** Search inside one city, quick enough to run on every letter in New York's 35,000 places. */
export const clean = (s: string) => (/[^\x00-\x7f]/.test(s) ? s.normalize('NFD').replace(/[\u0300-\u036f’‘]/g, '') : s).replace(/'/g, '').toLowerCase().trim();

type Entry = { p: Place; name: string; text: string };
const entries = new WeakMap<Place[], Entry[]>(), hoodNames = new Map<string, string>(), about = new Map<string, string>();
const once = (m: Map<string, string>, key: string, make: () => string) => { let x = m.get(key); if (x === undefined) m.set(key, (x = make())); return x; };
function entriesOf(places: Place[]) {
  let all = entries.get(places);
  if (!all) {
    entries.set(places, all = places.map((p) => {
      const name = clean(p.name), cuisine = p.more?.cuisine;
      // Thousands of places share a kind and a neighborhood, so those are only cleaned up once.
      const what = p.kind === 'coffee' ? 'coffee shop cafe' : p.kind === 'books' ? 'books bookstore bookshop' : p.kind;
      return { p, name, text: ` ${name} ${what}${tourUrl(p) ? ' stadium tours ballpark' : ''}${cuisine?.length ? ` ${once(about, cuisine.join(' '), () => clean(cuisine.join(' ')))}` : ''} ${once(hoodNames, p.hoodId, () => clean(hood(p.hoodId).name))} ${clean(p.address)}`.replace(/[-/(.,&]/g, ' ') };
    }));
  }
  return all;
}
/** Getting a big city ready takes a moment, so it's done when the search opens and not on the first letter. */
export function warmSearch(cityId: string) {
  const places = cityData(cityId)?.places;
  if (!places || (entries.has(places) && streets.has(places))) return () => {};
  let next: ReturnType<typeof setTimeout>;
  const first = setTimeout(() => { entriesOf(places); next = setTimeout(() => streetsOf(places), 30); }, 350);
  return () => { clearTimeout(first); clearTimeout(next); };
}
/** Places matching every word, best first. Names count most, then how well known a place is. */
export function searchPlaces(cityId: string, q: string, { limit = 6, skip, nameOnly }: { limit?: number; skip?: Set<string>; /** Leave out places that only match by address or kind. */ nameOnly?: boolean } = {}): { list: Place[]; total: number } {
  const key = clean(q).replace(/\s+/g, ' ').replace(/\b(zoos|aquariums)\b/g, (s) => s.slice(0, -1)), places = cityData(cityId)?.places;
  if (!key || !places) return { list: [], total: 0 };
  // "piza" looks for pizza. A name that only starts with the typo still counts, but less.
  const words = key.split(' ').map((w) => [w, fixWord(plain(w))].filter((x) => x !== undefined)), right = words.map((w) => w[1] ?? w[0]).join(' '), fixed = right !== key, hits: { e: Entry; rank: number }[] = [];
  for (const e of entriesOf(places)) {
    const typed = fixed ? e.name.indexOf(key) : -1, at = e.name.indexOf(right);
    if (at < 0 && typed < 0 && (nameOnly || !words.every((w) => w.some((x) => e.text.includes(` ${x}`)) /* only from the start of a word, so "sta" isn't "restaurant" */))) continue;
    if (skip?.has(e.p.id)) continue;
    hits.push({ e, rank: (typed >= 0 && ` ${e.name} `.includes(` ${key} `) ? 40 : at < 0 ? (fixed && !e.text.includes(` ${right}`) ? -12 : 0) : e.name === right ? 40 : at === 0 ? 20 : e.name[at - 1] === ' ' ? 12 : 5) + e.p.fame * 3 });
  }
  // Nothing as typed: forgive a letter in a name, and take out "in Boston" when that's where they already are.
  if (!hits.length && !nameOnly && key.length > 2) { const list = searchLoaded(places, q).filter((p) => !skip?.has(p.id)); return { list: list.slice(0, limit), total: list.length }; }
  hits.sort((a, b) => b.rank - a.rank || a.e.name.length - b.e.name.length || (a.e.name < b.e.name ? -1 : 1));
  return { list: hits.slice(0, limit).map((x) => x.e.p), total: hits.length };
}

const TYPES: Record<string, string> = {
  street: 'st', saint: 'st', avenue: 'ave', av: 'ave', boulevard: 'blvd', road: 'rd', place: 'pl', drive: 'dr', parkway: 'pkwy', highway: 'hwy', square: 'sq', lane: 'ln', court: 'ct', terrace: 'ter', turnpike: 'tpke', plaza: 'plz', alley: 'aly', expressway: 'expy', mount: 'mt', fort: 'ft',
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10', eleventh: '11', twelfth: '12',
};
const SIDES: Record<string, string> = { e: 'east', w: 'west', n: 'north', s: 'south', east: 'east', west: 'west', north: 'north', south: 'south' };
/** "East 6th Street" and "E 6th St" come out the same. */
export function streetKey(s: string) {
  const words = clean(s).replace(/[.]/g, '').replace(/[,#(].*$/, '').replace(/\b(ste|suite|apt|unit|fl|floor|rm)\b.*$/, '').split(/\s+/).filter(Boolean);
  return words.map((w, i) => (words.length > 1 && (i === 0 || i === words.length - 1) && SIDES[w]) || (TYPES[w] ?? w.replace(/^(\d+)(st|nd|rd|th)$/, '$1'))).join(' ');
}
/** "240 Newbury St" in two parts, or null when it doesn't start with a house number. Queens writes 133-35, our map 13335. */
export function readAddress(s: string): { number: number; street: string } | null {
  const m = /^\s*(\d{1,6})(?:-(\d{1,4}))?[a-z]?(?:\s*[;,/&-]\s*\d+[a-z]?)*\s+(\S.*)$/i.exec(s);
  const street = m && streetKey(m[3]);
  return m && street ? { number: Number(m[1] + (m[2] ?? '')), street } : null;
}
type Door = { p: Place; number: number };
const streets = new WeakMap<Place[], Map<string, Door[]>>();
function streetsOf(places: Place[]) {
  let by = streets.get(places);
  if (!by) {
    streets.set(places, by = new Map());
    for (const p of places) {
      const a = p.address && !p.path ? readAddress(p.address) : null;
      if (!a) continue;
      const row = by.get(a.street);
      if (row) row.push({ p, number: a.number }); else by.set(a.street, [{ p, number: a.number }]);
    }
  }
  return by;
}
export type AddressHit = { p: Place; /** The number asked for is one we have. */ exact: boolean };
/** Further along the street than this isn't "near". Queens numbers run ten times higher, so there it stretches. */
const NEAR = (n: number) => Math.max(200, n * 0.04);
/**
 * There is no address service here, only the addresses of places on our map. So this finds that address if a place is there,
 * or the closest one we have on that street, and says which. Null when it wasn't an address at all.
 */
export function findAddress(cityId: string, q: string, limit = 3): AddressHit[] | null {
  const a = readAddress(q), places = cityData(cityId)?.places;
  if (!a || !places || a.street.length < 2) return null;
  const by = streetsOf(places), town = isArea(cityId), doors: Door[] = [];
  const take = (fits: (street: string) => boolean) => { for (const [street, row] of by) if (fits(street)) doors.push(...row); };
  take((s) => s === a.street);
  // Still typing, or left out "East" or "St".
  if (!doors.length) take((s) => s.startsWith(a.street) || s.replace(/^(east|west|north|south) /, '').startsWith(a.street));
  // The same street name can turn up in every borough or town, so each gets its own answer.
  const best = new Map<string, Door & { off: number }>();
  for (const d of doors) {
    const off = Math.abs(d.number - a.number), h = hood(d.p.hoodId), group = off && !town && h.borough ? h.borough : d.p.hoodId, had = best.get(group);
    if (off <= NEAR(a.number) && (!had || off < had.off || (off === had.off && d.p.fame > had.p.fame))) best.set(group, { ...d, off });
  }
  const list = [...best.values()].sort((x, y) => x.off - y.off || y.p.fame - x.p.fame), exact = list.filter((x) => !x.off);
  // Two guesses a short walk apart are one guess.
  const apart = list.filter((x, i) => !list.slice(0, i).some((y) => km(x.p, y.p) < 1.5));
  return (exact.length ? exact : apart).slice(0, limit).map((x) => ({ p: x.p, exact: !x.off }));
}

export type Found = { point: StartPoint; title: string; line: string; icon: 'area' | 'station' | 'address' | 'place'; place?: Place };
const at = (id: string, name: string, p: LatLng): StartPoint => ({ id, name, lat: p.lat, lng: p.lng });
/** Without the floor or the suite. */
const doorOnly = (s: string) => s.replace(/[,#].*$/, '').replace(/\s+\b(ste|suite|apt|unit|\d+(st|nd|rd|th) (floor|fl)|fl|floor|rm)\b.*$/i, '');
export const areaLine = (h: Hood) => (isArea(h.cityId) ? 'Town' : h.borough ? `Neighborhood, ${h.borough}` : 'Neighborhood');
/** A house number becomes "near" the place there: a typed address could be someone's home, and a plan is saved and shared. */
export const placePoint = (p: Place, near = false) => at(`p:${p.id}`, near ? `near ${p.name}` : p.name, p);
export const areaPoint = (h: Hood) => at(`h:${h.id}`, h.name, h);
/** Everything a day can start or end at: neighborhoods, stations, addresses we know and places. */
export function searchPoints(cityId: string, q: string, limit = 7): { list: Found[]; /** They typed an address we have nothing near. */ lost: boolean } {
  const data = cityData(cityId), key = clean(q);
  if (!data || !key) return { list: [], lost: false };
  const has = (name: string) => { const n = clean(name), i = n.indexOf(key); return i === 0 || (i > 0 && /[^a-z0-9]/.test(n[i - 1])); };
  const areas = (data.hoods.some((h) => has(h.name)) ? data.hoods.filter((h) => has(h.name)) : key.length > 5 ? data.hoods.filter((h) => typos(plain(h.name), plain(q), 1) < 9) : []).sort((a, b) => a.name.length - b.name.length || b.count - a.count).slice(0, 3).map((h): Found => ({ point: areaPoint(h), title: h.name, line: areaLine(h), icon: 'area' }));
  const stations = data.starts.filter((s) => has(s.name)).slice(0, 4).map((s): Found => ({ point: s, title: s.name, line: 'Starting point', icon: 'station' }));
  const doors = findAddress(cityId, q);
  const addresses = (doors ?? []).map(({ p, exact }): Found => ({ point: placePoint(p, true), title: `${exact ? '' : 'Near '}${doorOnly(p.address)}`, line: `${exact ? 'Address' : 'The closest address we know'}, ${hood(p.hoodId).name}`, icon: 'address', place: p }));
  const room = Math.max(3, limit - areas.length - stations.length - addresses.length);
  const places = searchPlaces(cityId, q, { limit: room, nameOnly: !!doors }).list.map((p): Found => ({ point: placePoint(p), title: p.name, line: [hood(p.hoodId).name, p.address].filter(Boolean).join(', '), icon: 'place', place: p }));
  return { list: [...addresses, ...areas, ...stations, ...places], lost: !!doors && !doors.length };
}
