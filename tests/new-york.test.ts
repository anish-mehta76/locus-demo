import { beforeAll, describe, expect, it } from 'vitest';
import { city, cityData, hood, hoodsOf, loadCity, loadMoved, place, placesIn, searchCities, townFor } from '@/data';
import { sampleRatings, sampleUser } from '@/data/people';
import { km } from '@/logic/geo';
import { isMeal, planDay } from '@/logic/itinerary';
import type { World } from '@/logic/ratings';
import { placeScore } from '@/logic/score';
import type { Data } from '@/store';
import { carryOver } from '@/store/carry-over';
import { CATEGORIES, type Place, type Taste } from '@/types';
import index from '../public/data/index.json';

const NY = 'new-york-ny', WCH = 'westchester-ny', LI = 'long-island-ny', AREAS = [NY, WCH, LI];
beforeAll(async () => { await Promise.all(AREAS.map(loadCity)); });

/** Where these really are, looked up apart from the data being tested. */
const ICONS: [string, RegExp, number, number][] = [
  [NY, /^Empire State Building/, 40.7484, -73.9857], [NY, /^Metropolitan Museum of Art/, 40.7794, -73.9632], [NY, /^Museum of Modern Art/, 40.7614, -73.9776],
  [NY, /^American Museum of Natural History/, 40.7813, -73.974], [NY, /Guggenheim/, 40.783, -73.959], [NY, /^Whitney Museum/, 40.7396, -74.0089],
  [NY, /^Statue of Liberty/, 40.6892, -74.0445], [NY, /September 11/, 40.7115, -74.0134], [NY, /^Grand Central/, 40.7527, -73.9772], [NY, /^Brooklyn Bridge$/, 40.7061, -73.9969],
  [NY, /^New York Public Library/, 40.7532, -73.9822], [NY, /^Yankee Stadium/, 40.8296, -73.9262], [NY, /^Bronx Zoo/, 40.8506, -73.877], [NY, /^Katz/, 40.7223, -73.9874],
  [NY, /^Peter Luger/, 40.7098, -73.9626], [NY, /^Lucali/, 40.6818, -74.0004], [NY, /^Joe's Pizza/, 40.7305, -74.0021], [NY, /^Levain/, 40.7799, -73.9803], [NY, /^Village Vanguard/, 40.736, -74.0017],
  [WCH, /^Kykuit/, 41.0897, -73.8445], [WCH, /^Lyndhurst/, 41.054, -73.867], [WCH, /^Untermyer/, 40.967, -73.887], [WCH, /^Playland/, 40.966, -73.674], [WCH, /Croton Dam/, 41.2265, -73.8554],
  [LI, /^Montauk Point Light/, 41.0709, -71.8571], [LI, /^Sagamore Hill/, 40.8855, -73.497], [LI, /^Jones Beach State Park/, 40.596, -73.505], [LI, /^Old Westbury Gardens/, 40.773, -73.595], [LI, /Big Duck/, 40.904, -72.623],
];

describe('New York City, Westchester and Long Island', () => {
  it.each(ICONS)('%s has %s where it really is, marked well known', (c, name, lat, lng) => {
    const near = cityData(c)!.places.filter((p) => name.test(p.name)).sort((a, b) => km(a, { lat, lng }) - km(b, { lat, lng }))[0];
    expect(near).toBeDefined();
    expect(km(near, { lat, lng })).toBeLessThan(0.6);
    expect(near.fame).toBeGreaterThan(0);
  });
  it('has believable hours and a neighborhood for everything, with no repeats', () => {
    for (const c of AREAS) {
      const { places, hoods } = cityData(c)!, ids = new Set(hoods.map((h) => h.id));
      expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
      expect(places.filter((p) => p.hoursKnown).length).toBeGreaterThan(90);
      for (const p of places) if (!ids.has(p.hoodId) || p.close <= p.open || p.close > 2160 || p.closedDays.length > 6 || !p.kind) throw new Error(`${p.name}: ${JSON.stringify(p)}`);
    }
  });
  it('traces every walk and ride along a real, unbroken path', () => {
    for (const [c, least] of [[NY, 30], [WCH, 10], [LI, 12]] as const) {
      const walks = cityData(c)!.places.filter((p) => p.category === 'walks');
      expect(walks.length).toBeGreaterThanOrEqual(least);
      for (const w of walks) {
        const path = w.path!, length = path.slice(1).reduce((s, q, i) => s + km(path[i], q), 0);
        expect(path[0], w.name).toEqual({ lat: w.lat, lng: w.lng });
        expect(w.end, w.name).toEqual(path[path.length - 1]);
        expect(Math.abs(length - w.km!), `${w.name} ${length}`).toBeLessThan(0.15 + w.km! * 0.1);
        expect(w.minutes, w.name).toBeLessThanOrEqual(120);
      }
    }
    expect(cityData(NY)!.places.find((p) => p.name === 'The High Line')?.km).toBeCloseTo(2.3, 0);
  });
  it('finds the towns inside an area by name', () => {
    expect(searchCities('Yonkers')[0].id).toBe(WCH);
    expect(searchCities('montauk')[0].id).toBe(LI);
    expect(townFor('Yonkers', city(WCH))).toBe('Yonkers');
    expect(city('yonkers-ny').id).toBe(WCH);
  });
  it('leaves every other state pointing at the same kinds of places', () => {
    const { kinds } = index;
    for (const [c, k] of kinds) expect(CATEGORIES, k).toContain(c);
    expect(kinds.findIndex(([c]) => c === 'walks')).toBeGreaterThan(30);
  });
});

describe('days out', () => {
  const neutral = Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste;
  const world: World = { viewerId: 'me', user: sampleUser, mine: [], ratings: (id) => sampleRatings(place(id)!), friendIds: new Set(), blockedIds: new Set(), isLocal: (u, h) => u.homeHood === h };
  const day = (c: string, taste: Taste = neutral, must: string[] = []) => {
    const hoods = hoodsOf(c), s = { world, taste, trust: {}, swipes: {}, mode: 'taste' as const };
    return planDay({ places: placesIn(hoods.map((h) => h.id)), hoods, scoreOf: (p: Place) => placeScore(s, p), mustInclude: must, options: { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: c === NY ? 'transit' : 'car' } })!.stops.map((x) => place(x.placeId)!);
  };
  it.each(AREAS)('are not all about food in %s', (c) => {
    const stops = day(c);
    expect(stops.length).toBeGreaterThanOrEqual(5);
    expect(stops.filter((p) => isMeal(p) || ['food', 'drinks'].includes(p.category)).length / stops.length).toBeLessThanOrEqual(0.6);
    expect(stops.some((p) => p.category === 'walks' || p.category === 'parks')).toBe(true);
  });
  it('put a walk in for people who love walking', () => {
    for (const c of AREAS) expect(day(c, { ...neutral, walks: 95 }).some((p) => p.category === 'walks'), c).toBe(true);
  });
  it('can be built around the High Line, carrying on from where it ends', () => {
    const line = cityData(NY)!.places.find((p) => p.name === 'The High Line')!, stops = day(NY, neutral, [line.id]), i = stops.indexOf(line);
    expect(i).toBeGreaterThanOrEqual(0);
    if (stops[i + 1]) expect(km(line.end!, stops[i + 1])).toBeLessThan(6);
  });
});

describe('saved places after a map update', () => {
  it('follow their new ids, and drop only what has gone', async () => {
    const moved = await loadMoved(), [[was, is]] = Object.entries(moved.places).filter(([a, b]) => a.startsWith('yonkers-ny') && place(b));
    const d = { homeHood: Object.keys(moved.hoods).find((h) => h.startsWith('yonkers-ny'))!, checkins: [was, 'yonkers-ny~gone'], favorites: [was], least: [], swipes: { [was]: 'like' }, tips: { [was]: 'Go early' }, ranking: { great: [was], fine: [], no: [] },
      trips: [{ cityId: 'yonkers-ny', hoodIds: [], swipes: {}, must: [], later: [], plan: { stops: [{ placeId: was }], areas: [] } }] } as unknown as Data;
    const now = carryOver(d, moved, (id) => city(id).id, place);
    expect(now.checkins).toEqual([is]);
    expect(now.swipes).toEqual({ [is]: 'like' });
    expect(now.tips).toEqual({ [is]: 'Go early' });
    expect(now.trips![0]).toMatchObject({ cityId: WCH, plan: { stops: [{ placeId: is }], areas: [place(is)!.hoodId] } });
    expect(hoodsOf(WCH).map((h) => h.id)).toContain(now.homeHood);
    expect(hood(now.homeHood!).cityId).toBe(WCH);
  });
  it('all lead somewhere that exists', async () => {
    const moved = await loadMoved();
    expect(Object.values(moved.places).filter((id) => AREAS.includes(id.split('~')[0]) && !place(id))).toEqual([]);
  });
});
