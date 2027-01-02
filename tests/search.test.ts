import { beforeAll, describe, expect, it } from 'vitest';
import { city, cityData, hood, loadCity, loadedCities, place } from '@/data';
import { describe as say, summary } from '@/logic/describe';
import { findPlaces, fixWord, isKindWord, NO_FILTERS, plain } from '@/logic/find';
import { cityChoices, cityTitle, findCities, POPULAR, startsCity } from '@/logic/find-city';
import { searchPlaces, searchPoints } from '@/logic/place-search';
import { aroundHere, NAMES_ONLY, namesakes, placesInArea, readSearch, searchLoaded } from '@/logic/search';
import type { Place } from '@/types';

const NY = 'new-york-ny', CHI = 'chicago-il', OPEN = [NY, 'westchester-ny', 'long-island-ny', CHI];
let pool: Place[] = [];
beforeAll(async () => { for (const id of [...OPEN, 'baltimore-md', 'boston-ma', 'san-diego-ca']) await loadCity(id); pool = OPEN.flatMap((id) => cityData(id)!.places); }, 60000);
/** What someone at home in `from` sees, with New York and Chicago open. */
function search(q: string, from = NY) {
  const here = aroundHere(city(from)), scope = readSearch(q, pool, here);
  const list = findPlaces(scope ? placesInArea(scope.area) : pool, { ...NO_FILTERS, q: scope ? scope.rest : q }, 'best', { scoreOf: () => 6, ...NAMES_ONLY, here, lead: scope?.rest ? q : undefined, strict: startsCity(q) }).list;
  return { scope, list, top: list.slice(0, 10), also: scope ? namesakes(q, pool, scope.area, here) : [] };
}
const about = (p: Place) => say(p, hood(p.hoodId)).text, near = (p: Place) => aroundHere(city(NY)).has(p.cityId);

describe('misspelt searches', () => {
  it('"piza" finds pizza around home, and keeps Pizano’s findable by name', () => {
    const { top } = search('piza');
    expect(top.every((p) => p.kind === 'pizza' && near(p))).toBe(true);
    expect(top.slice(0, 5)).toEqual(search('pizza').list.slice(0, 5));
    expect(search('pizanos').list[0]).toMatchObject({ name: expect.stringMatching(/^Pizano/), cityId: CHI });
    expect(search('piza', CHI).top.every((p) => p.cityId === CHI)).toBe(true);
  });
  it.each([['sushii', 'sushi'], ['cofee', 'coffee'], ['musuem', 'museum'], ['libary', 'library'], ['resturant', 'restaurant'], ['bakary', 'bakery'], ['expresso', 'espresso'], ['sandwhich', 'sandwich'], ['tacco', 'taco'], ['barbaque', 'barbecue']])('%s means %s', (typed, meant) => {
    expect(fixWord(typed)).toBe(meant); expect(isKindWord(typed)).toBe(true); expect(search(typed).list.length).toBeGreaterThan(5); expect(search(typed).top.every(near)).toBe(true);
  });
  it('leaves real words and half-typed ones alone', () => { for (const w of ['paris', 'green', 'dante', 'katz', 'sush', 'coff', 'diner', 'delhi', 'vegas', 'ridge', 'pho']) expect(fixWord(w), w).toBeUndefined(); });
  it('forgives a letter in a name', () => { expect(search('balthasar').list[0].name).toBe('Balthazar'); expect(search('guggenhiem').list[0].name).toMatch(/Guggenheim/); expect(search('joes piza').top.every((p) => /joe.?s pizza/i.test(p.name) && near(p))).toBe(true); });
  it('"bars" are bars before they are barbecue', () => { for (const q of ['bars', 'bars in astoria']) for (const p of search(q).top) expect(p.kind, p.name).not.toMatch(/barbecue|steak/); });
  it('ignores accents', () => expect(search('café').list.slice(0, 20)).toEqual(search('cafe').list.slice(0, 20)));
});

describe('searches that name an area', () => {
  it('"Baltimore" gives places in Baltimore and nothing from elsewhere', () => {
    expect(findCities('Baltimore')[0].id).toBe('baltimore-md');
    for (const q of ['Baltimore', 'baltimore md', 'baltimroe', 'things to do in baltimore']) { const r = search(q); expect(r.scope, q).toMatchObject({ rest: '', area: { cityId: 'baltimore-md', where: 'in Baltimore' } }); expect(r.list.length).toBeGreaterThan(50); expect(r.list.every((p) => p.cityId === 'baltimore-md')).toBe(true); }
  });
  it.each([['pizza boston', 'boston-ma', 'pizza'], ['boston pizza', 'boston-ma', 'pizza'], ['coffee in baltimore', 'baltimore-md', 'coffee'], ['zoo san diego', 'san-diego-ca', 'zoo'], ['piza in chicago', CHI, 'piza'], ['musuem chicago', CHI, 'musuem']])('%s looks there', (q, id, rest) => {
    const r = search(q); expect(r.scope).toMatchObject({ rest, area: { cityId: id } }); expect(r.list.length).toBeGreaterThan(1); expect(r.list.every((p) => p.cityId === id)).toBe(true);
  });
  it('knows neighborhoods, towns and boroughs', () => {
    expect(search('bars in astoria').list.every((p) => hood(p.hoodId).name === 'Astoria')).toBe(true); expect(search('Yonkers').top.every((p) => hood(p.hoodId).name === 'Yonkers')).toBe(true);
    expect(search('brooklyn').top.every((p) => hood(p.hoodId).borough === 'Brooklyn')).toBe(true); expect(search('manhattan').scope!.area.cityId).toBe(NY);
    expect(search('the bronx').scope!.area.where).toBe('in the Bronx');
  });
  it('picks the one around here when cities share a name for a neighborhood', () => {
    expect(search('chinatown').top.every((p) => p.cityId === NY)).toBe(true); expect(search('chinatown', CHI).top.every((p) => p.cityId === CHI)).toBe(true);
  });
  it('doesn’t mistake a name for an area', () => {
    for (const q of ['brooklyn bridge', 'bronx zoo', 'madison square garden', 'new york public library', 'central park']) { const r = search(q); expect(r.scope, q).toBeNull(); expect(plain(r.list[0].name), q).toBe(q); }
  });
  it('lists namesakes apart, and only ones around here', () => { const { also } = search('astoria'); expect(also.length).toBeGreaterThan(0); expect(also.every((p) => near(p) && /astoria/i.test(p.name) && hood(p.hoodId).name !== 'Astoria')).toBe(true); });
  it('puts around here first, with famous places elsewhere still found', () => { expect(search('millennium park').list.some((p) => p.cityId === CHI && p.fame > 1)).toBe(true); expect(search('lou malnatis').list[0].cityId).toBe(CHI); expect(search('pizza').list.findIndex((p) => !near(p))).toBeGreaterThan(1000); });
  it('works inside lists of one city', () => { const boston = cityData('boston-ma')!.places; expect(searchLoaded(boston, 'pizza in boston').length).toBeGreaterThan(50); expect(searchPlaces('boston-ma', 'pizza in boston').total).toBeGreaterThan(50); expect(searchPlaces(NY, 'piza').list.every((p) => p.kind === 'pizza' || /pizza/i.test(p.name))).toBe(true); expect(searchPoints(NY, 'astorya').list[0]).toMatchObject({ icon: 'area', title: 'Astoria' }); });
  it('stays quick over every open city', () => {
    for (const q of ['warm', 'up']) search(q);
    const took = ['pizza', 'piza', 'zzzzqq', 'pizza boston', 'brookl', 'restaurants'].map((q) => { const t = performance.now(); search(q); return performance.now() - t; }).sort((a, b) => a - b);
    expect(took[3]).toBeLessThan(process.env.CI ? 1500 : 400); // about 30 on a laptop
  });
});

describe('choosing a city', () => {
  const ids = (q: string, n = 3) => findCities(q).slice(0, n).map((c) => c.id);
  it('starts with home, then recent ones, then popular ones, once each and without the made-up one', () => {
    const list = cityChoices('denver-co', ['shanghai', 'boston-ma', 'denver-co', 'boston-ma', 'omaha-ne']).map((c) => c.id);
    expect(list.slice(0, 4)).toEqual(['denver-co', 'boston-ma', 'omaha-ne', NY]); expect(new Set(list).size).toBe(list.length); expect(list).not.toContain('shanghai');
    expect(cityChoices(undefined).map((c) => c.id)).toEqual(POPULAR.slice(0, 9)); expect(POPULAR.every((id) => city(id).id === id)).toBe(true);
  });
  it('only brings up Shanghai when it’s asked for', () => { expect(ids('s', 8)).not.toContain('shanghai'); expect(ids('shanghai')).toEqual(['shanghai']); expect(ids('china')).toContain('shanghai'); });
  it('knows nicknames, states, typos and accents', () => {
    for (const [q, id] of [['philly', 'philadelphia-pa'], ['nyc', NY], ['la', 'los-angeles-ca'], ['St. Louis', 'saint-louis-mo'], ['portland, me', 'portland-me'], ['Portland Maine', 'portland-me'], ['bostn', 'boston-ma'], ['cincinatti', 'cincinnati-oh'], ['pittsburg', 'pittsburgh-pa'], ['San José', 'san-jose-ca'], ['yonkers', 'westchester-ny'], ['p', 'phoenix-az']]) expect(ids(q)[0], q).toBe(id);
    expect(cityTitle(city('portland-me'))).toBe('Portland, ME'); expect(cityTitle(city('boston-ma'))).toBe('Boston');
  });
  it('isn’t fooled by a word inside a name', () => { for (const q of ['ramen', 'pizza', 'piza', 'zzzz']) expect(ids(q), q).toEqual([]); });
  it('puts the closer of two first', () => expect(findCities('portland', { here: aroundHere(city('portland-me')) })[0].id).toBe('portland-me'));
});

describe('what a place says about itself', () => {
  it('never says the same thing about lots of places', () => {
    const said = new Map<string, number>();
    for (const p of loadedCities().flatMap((c) => c.places)) if (!p.demo && !p.path) for (const s of [summary(p, hood(p.hoodId)), ...about(p).split(/(?<=[.!?])\s+/).slice(1)]) if (s.length > 25) said.set(s, (said.get(s) ?? 0) + 1);
    const often = [...said].filter(([s, n]) => n > 30 && !/minutes on foot from|^Also |^Vegetarian|^Vegan|^Outdoor|^Dates from/.test(s));
    expect(often).toEqual([]);
  });
  it('says nothing on a card when there’s nothing to add, and keeps what was written', () => {
    const plainOne = pool.find((p) => p.kind === 'pizza' && !p.more?.about && p.more?.cuisine?.length === 1 && !p.more.year && !p.more.outdoor && !p.more.vegan && !p.more.veggie)!;
    expect(summary(plainOne)).toBe(''); expect(about(plainOne)).toContain(plainOne.name); expect(about(plainOne)).not.toMatch(/Expect/);
    expect(summary(pool.find((p) => p.name === 'Di Fara Pizza')!)).toMatch(/Midwood/);
    expect(place(plainOne.id)!.blurb).toBe('');
  });
});
