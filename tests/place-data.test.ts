import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CITIES, cityData, coreCount, hoodsOf, isUS, loadCity, loadMoved, place, placesIn } from '@/data';
import type { CityFile, IndexFile, StateFile } from '@/data/format';
import { hash01 } from '@/data/hash';
import retired from '@/data/retired.json';
import { matchGames } from '@/logic/games';
import { km } from '@/logic/geo';
import { searchPlaces } from '@/logic/place-search';

const folder = new URL('../public/data/', import.meta.url);
const states = readdirSync(folder).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => JSON.parse(readFileSync(new URL(f, folder), 'utf8')) as StateFile);
const index = JSON.parse(readFileSync(new URL('index.json', folder), 'utf8')) as IndexFile;
const files = Object.fromEntries(states.flatMap((s) => Object.entries(s)));
const idOf = (c: string, name: string, lat: number, lng: number) => `${c}~${Math.floor(hash01(`${name}${lat}${lng}`) * 36 ** 6).toString(36)}`;
const named = (c: string, name: string) => cityData(c)!.places.filter((p) => p.name === name);

/** As ESPN's feed writes them, with the town and state it gives. */
const VENUES: [name: string, city: string, town: string, state: string, lat: number, lng: number][] = [
  ['Gillette Stadium', 'boston-ma', 'Foxborough', 'MA', 42.0909, -71.2643], ['MetLife Stadium', 'jersey-city-nj', 'East Rutherford', 'NJ', 40.8135, -74.0744],
  ['State Farm Stadium', 'glendale-az', 'Glendale', 'AZ', 33.5276, -112.2626], ['Highmark Stadium', 'buffalo-ny', 'Orchard Park', 'NY', 42.773, -78.7922],
  ['Northwest Stadium', 'college-park-md', 'Landover', 'MD', 38.9078, -76.8645], ['Spectrum Center', 'charlotte-nc', 'Charlotte', 'NC', 35.2251, -80.8392],
  ['Gateway Center', 'atlanta-ga', 'College Park', 'GA', 33.6467, -84.4597], ['Mohegan Sun Arena', 'storrs-ct', 'Uncasville', 'CT', 41.4911, -72.0897],
  ['Michelob Ultra Arena', 'paradise-nv', 'Las Vegas', 'NV', 36.0906, -115.179], ['Sutter Health Park', 'sacramento-ca', 'Sacramento', 'CA', 38.5805, -121.5135],
  ['Dick\'s Sporting Goods Park', 'denver-co', 'Commerce City', 'CO', 39.8058, -104.8918], ['Subaru Park', 'philadelphia-pa', 'Chester', 'PA', 39.8328, -75.3785],
];
beforeAll(async () => { await Promise.all([...new Set(VENUES.map((v) => v[1])), 'chicago-il', 'cambridge-ma', 'new-york-ny'].map(loadCity)); });

it('lists places by the name over the door, not the company behind them', () => {
  const left = Object.values(files).flatMap((f) => [...f.p, ...(f.r ?? [])]).map((p) => p[0]).filter((n) => /[\s,.](l\.?\s?l\.?\s?c|inc|corp|corporation|incorporated|ltd|llp)\.?$/i.test(n));
  expect(left).toEqual([]);
});

it('tidies a restaurant’s registered name, and knows one that’s only paperwork', () => {
  const code = `import sys; sys.path.insert(0, 'scripts/places')
from chains import paperwork, tidy_name
keep = ['Sunsplash Caribbean restaurant LLC', 'Splash Cafe & Restaurant Inc', '44 Taphouse Inc', 'Real Dim Sum Llc', 'The Tequila Gastropub Llc']
gone = ['Lucas Restaurant Group Llc', 'Jtp Restaurants Inc', 'Uptown Hospitality Group, Inc', 'Davida Wireless 4 Inc', 'Jem Pizza Group Three, Llc']
assert not any(map(paperwork, keep)) and all(map(paperwork, gone))
assert paperwork('44 Taphouse Inc', company=True) and not paperwork('El Arriero, Inc', alone=True)
assert tidy_name("Cir Rancho Inc Dba Carino's Llc") == "Carino's" and tidy_name('Splash Cafe &amp Restaurant, Inc.') == 'Splash Cafe & Restaurant'`;
  execFileSync('python3', ['-B', '-c', code], { cwd: new URL('..', import.meta.url).pathname });
});

describe('Boston', () => {
  it('has the library on Copley Square', async () => {
    const [library, ...more] = named('boston-ma', 'Boston Public Library');
    expect(more).toEqual([]);
    expect(km(library, { lat: 42.3493, lng: -71.0783 })).toBeLessThan(0.1);
    expect(library).toMatchObject({ hoodId: 'boston-ma:back-bay', address: '700 Boylston St' });
    expect((await loadMoved()).places[idOf('boston-ma', 'Boston Public Library', 42.36008, -71.05888)]).toBe(library.id);
  });
  it('has one TD Garden, as an arena', () => {
    expect(named('boston-ma', 'TD Garden').map((p) => p.kind)).toEqual(['stadium']);
    expect(named('cambridge-ma', 'TD Garden').map((p) => p.kind)).toEqual(['stadium']);
  });
  it('doesn’t call a jeweler a beach', () => {
    expect(named('boston-ma', 'Butterfly Beach Jewelers')).toEqual([]);
  });
});

describe('New York', () => {
  it('no longer offers Fort George Amusement Park, which burned down in 1913', () => {
    expect(named('new-york-ny', 'Fort George Amusement Park')).toEqual([]);
    const old = files['new-york-ny'].x!.find((p) => p[0] === 'Fort George Amusement Park')!;
    expect(place(idOf('new-york-ny', old[0], old[2], old[3]))?.name).toBe('Fort George Amusement Park');
  });
  it('has the Grey Art Museum under its new name, address and hours', () => {
    expect(named('new-york-ny', 'Grey Art Gallery')).toEqual([]);
    expect(named('new-york-ny', 'Grey Art Museum')).toMatchObject([{ kind: 'museum', hoodId: 'new-york-ny:noho', address: '18 Cooper Sq', hoursKnown: true, open: 660, close: 1020, closedDays: [0, 1] }]);
  });
  it('knows every Joe’s Pizza is a pizzeria', () => {
    const joes = Object.values(files).flatMap((f) => [...f.p, ...(f.r ?? [])]).filter((p) => /^joe.?s pizza/i.test(p[0]) && !/pasta|italian/i.test(p[0]));
    expect(joes.length).toBeGreaterThan(5);
    expect(joes.filter((p) => index.kinds[p[1]][1] !== 'pizza').map((p) => p[0])).toEqual([]);
  });
});

it('leaves out places whose own name says they closed', () => {
  const shut = Object.values(files).flatMap((f) => [...f.p, ...(f.r ?? [])]).map((p) => p[0]).filter((n) => /^closed$|\(closed\)|- closed$|(temporarily|permanently|now) closed/i.test(n));
  expect(shut).toEqual([]);
});

it.each(VENUES)('has %s, where its games find it', (name, c, town, state, lat, lng) => {
  const found = named(c, name);
  expect(found.map((p) => p.kind)).toEqual(['stadium']);
  expect(km(found[0], { lat, lng })).toBeLessThan(0.3);
  const competition = { date: '2099-06-13T00:07:00Z', timeValid: true, venue: { fullName: name, address: { city: town, state } }, status: { type: { name: 'STATUS_SCHEDULED' } } };
  expect(matchGames([{ name: 'A at B', competitions: [competition] }], 'football/nfl', cityData(c)!.places, state, '2099-06-12')).toMatchObject([{ venue: found[0].id }]);
});

describe('starting stations', () => {
  it('include the ones everybody uses', () => {
    const has = (c: string) => files[c].s.map((s) => s[0]);
    expect(has('boston-ma')).toEqual(expect.arrayContaining(['South Station', 'North Station', 'Back Bay Station', 'Logan Airport (BOS)']));
    expect(has('new-york-ny')).toEqual(expect.arrayContaining(['Grand Central Terminal', 'Penn Station', 'Atlantic Terminal', 'JFK Airport (JFK)', 'LaGuardia Airport (LGA)']));
    expect(has('chicago-il')).toEqual(expect.arrayContaining(['Union Station', 'O’Hare Airport (ORD)', 'Midway Airport (MDW)']));
    const south = files['boston-ma'].s.find((s) => s[0] === 'South Station')!;
    expect(km({ lat: south[1], lng: south[2] }, { lat: 42.3519, lng: -71.0553 })).toBeLessThan(0.25);
  });
  it('are many in big cities, named once each, and never far off', () => {
    for (const c of CITIES.filter(isUS)) {
      const { s, h } = files[c.id], far = Math.max(...h.map((x) => km(c, { lat: x[1], lng: x[2] })));
      expect(new Set(s.map((x) => x[0])).size, c.id).toBe(s.length);
      for (const [name, lat, lng] of s) expect(km(c, { lat, lng }), `${name} in ${c.id}`).toBeLessThan(far + 80);
    }
    for (const c of CITIES.filter((x) => isUS(x) && x.population > 2e6)) expect(files[c.id].s.length, c.id).toBeGreaterThanOrEqual(12);
  });
});

describe('a place this update took out', () => {
  it('is still known to whoever saved it, and offered nowhere', () => {
    for (const c of ['boston-ma', 'chicago-il']) {
      const { x, h } = files[c], data = cityData(c)!, offered = new Set(data.places.map((p) => p.id));
      expect(x!.length).toBeGreaterThan(20);
      const gone = x!.map(([name, , lat, lng]) => place(idOf(c, name, lat, lng))!);
      for (const [i, p] of gone.entries()) {
        expect(p).toMatchObject({ name: x![i][0], cityId: c });
        expect(offered.has(p.id), p.name).toBe(false);
        expect(placesIn([p.hoodId])).not.toContain(p);
      }
      for (const p of gone.slice(0, 40)) expect(searchPlaces(c, p.name, { limit: 50 }).list).not.toContain(p);
      // Neither count includes them: what a neighborhood holds, or what it takes to know it.
      for (const [i, hood] of hoodsOf(c).entries()) {
        expect(hood.count).toBe(placesIn([hood.id]).length);
        expect(coreCount(hood.id)).toBe(placesIn([hood.id]).length - (files[c].r ?? []).filter((r) => r[4] === i).length);
      }
      expect(h.length).toBe(hoodsOf(c).length);
    }
  });
  it('keeps its id, or has a new one that is there', async () => {
    const { places } = await loadMoved();
    const ids = new Map(Object.entries(files).map(([c, f]) => [c, new Set([...f.p, ...(f.r ?? []), ...(f.x ?? []), ...((retired.places as unknown as Record<string, CityFile['p']>)[c] ?? [])].map((p) => idOf(c, p[0] as string, p[2] as number, p[3] as number)))]));
    const walks = new Map(Object.entries(files).map(([c, f]) => [c, new Set((f.w ?? []).map((w) => idOf(c, w[0], w[6][0] / 1e5, w[6][1] / 1e5)))]));
    const lost = Object.entries(places).filter(([, to]) => { const c = to.split('~')[0]; return !ids.get(c)?.has(to) && !walks.get(c)?.has(to); });
    expect(lost).toEqual([]);
    for (const [c, set] of ids) for (const id of files[c].x?.map((p) => idOf(c, p[0], p[2], p[3])) ?? []) expect(set.has(id)).toBe(true);
  });
});

it('counts every city’s places right in the index', () => {
  for (const c of CITIES.filter(isUS)) { const f = files[c.id]; expect(c.placeCount, c.id).toBe(f.p.length + (f.w?.length ?? 0) + (f.r?.length ?? 0)); }
});
