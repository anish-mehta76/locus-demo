import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity } from '@/data';
import { looksLikePhoto, lookUp, nameKey, PACE, photoFrom, photoOf, pickFile, pickPage, sameName, worthAsking } from '@/data/photos';
import { discoveries, markLabel, markShape, tally } from '@/logic/taste-mark';
import { CATEGORIES, type Place, type Taste } from '@/types';

const NYC = ['New York City', 'New York', 'Brooklyn'];
const spot = (name: string, more: Partial<Place> = {}): Place => ({ id: `t~${name}`, name, category: 'museums', kind: 'museum', hoodId: 'new-york-ny:x', cityId: 'new-york-ny', address: '', lat: 40.67, lng: -73.96, fame: 2, price: 0, open: 600, close: 1020, closedDays: [], minutes: 60, blurb: '', demo: false, ...more });
const near = [{ lat: 40.671, lon: -73.961 }];
// Shapes recorded from the live API in December 2026, trimmed.
const meta = { Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:X">ajay_suresh</a>' }, LicenseShortName: { value: 'CC BY 2.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/2.0' } };
const info = { url: 'https://upload.wikimedia.org/a.jpg', thumburl: 'https://thumb.wikimedia.org/960px-a.jpg', thumbwidth: 960, thumbheight: 640, descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', extmetadata: meta };

describe('matching a photo to a place', () => {
  it('sees through brackets, spelling and city names', () => {
    expect(sameName('Neue Galerie', { title: 'Neue Galerie New York' }, NYC)).toBe(2);
    expect(sameName('Chicago Theatre', { title: 'Chicago Theater' }, ['Chicago'])).toBe(2);
    expect(sameName('Brooklyn Children’s Museum', { title: "Brooklyn Children's Museum" }, NYC)).toBe(2);
    expect(sameName('Jewish Museum', { title: 'Jewish Museum (Manhattan)' }, NYC)).toBe(2);
    expect(sameName('Brooklyn Paramount Theater', { title: 'Brooklyn Paramount', redirects: [{ title: 'Brooklyn Paramount Theatre' }] }, NYC)).toBe(1);
  });
  it('turns down near misses', () => {
    for (const [a, b] of [['Brooklyn Museum', "Brooklyn Children's Museum"], ['Central Park', 'Central Park Zoo'], ['Washington Square Park', 'Washington Square Arch'], ['Tompkins Square Park', '1988 Tompkins Square Park riot'], ['Times Square', 'One Times Square'], ['Museum of Modern Art', 'Museum of Modern Art Department of Film'], ['Museum of the City of New York', 'The Museum'], ['Empire', 'Empire (film)']]) expect(sameName(a, { title: b }, NYC), `${a} / ${b}`).toBe(0);
  });
  it('never empties a name of its meaning', () => expect(nameKey('Museum of the City of New York', NYC).local).toBe('museum city new york'));
  it('needs the article to be nearby, and trusts other names only for well-known places', () => {
    const p = spot('Brooklyn Museum'), page = { title: 'Brooklyn Museum', pageimage: 'A.jpg', coordinates: near };
    expect(pickPage(p, [page], NYC)).toBe(page);
    expect(pickPage(p, [{ ...page, coordinates: [{ lat: 40.8, lon: -73.96 }] }], NYC)).toBeUndefined();
    expect(pickPage(p, [{ ...page, coordinates: undefined }], NYC)).toBeUndefined();
    const other = { title: 'Big Building', redirects: [{ title: 'Tiny Room' }], coordinates: near };
    expect(pickPage(spot('Tiny Room', { fame: 0 }), [other], NYC)).toBeUndefined();
    expect(pickPage(spot('Tiny Room', { fame: 2 }), [other], NYC)).toBe(other);
  });
  it('skips logos and archive prints, and finds a named photo instead', () => {
    expect(looksLikePhoto('Museum_of_the_City_of_New_York_logo.svg')).toBe(false);
    expect(looksLikePhoto('Mt_St_Vincent_1863.jpg')).toBe(false);
    expect(looksLikePhoto('MCA_Chicago_060930.jpg')).toBe(true);
    expect(pickFile('Museum of the City of New York', ['Commons-logo.svg', 'Elsewhere in New York.jpg', 'Museum of the City of New York 1220 Fifth Avenue.jpg'])).toBe('Museum of the City of New York 1220 Fifth Avenue.jpg');
  });
});
describe('licenses and credit', () => {
  it('reads the author and license', () => expect(photoFrom('A', info)).toMatchObject({ author: 'ajay_suresh', license: 'CC BY 2.0', licenseUrl: meta.LicenseUrl.value, page: info.descriptionurl }));
  it('refuses anything without a free license or a name to credit', () => {
    expect(photoFrom('A', { ...info, extmetadata: {} })).toBeNull();
    expect(photoFrom('A', { ...info, extmetadata: { ...meta, LicenseShortName: { value: 'Fair use' } } })).toBeNull();
    expect(photoFrom('A', { ...info, extmetadata: { ...meta, LicenseShortName: { value: 'CC BY-NC 2.0' } } })).toBeNull();
    expect(photoFrom('A', { ...info, extmetadata: { ...meta, Artist: undefined } })).toBeNull();
    expect(photoFrom('A', { ...info, extmetadata: { LicenseShortName: { value: 'Public domain' } } })).toMatchObject({ author: 'Unknown' });
  });
  it('refuses links that aren’t https', () => expect(photoFrom('A', { ...info, descriptionurl: 'javascript:alert(1)' })).toBeNull());
});
describe('asking', () => {
  beforeAll(async () => { PACE.gap = 0; PACE.hold = 5; await loadCity('new-york-ny'); await loadCity('shanghai'); });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const found = (name: string) => reply({ query: { pages: [{ title: name, index: 1, pageimage: 'A.jpg', coordinates: near }] } });
  it('never asks about demo places or an ordinary restaurant', async () => {
    let n = 0;
    const get = (async () => { n++; return reply({}); }) as typeof fetch;
    expect(cityData('shanghai')!.places.some(worthAsking)).toBe(false);
    expect(await photoOf(spot('Corner Pizza', { category: 'food', kind: 'pizza', fame: 0 }), get)).toBeNull();
    expect(n).toBe(0);
  });
  it('asks once for a place shown twice, and waits when told to', async () => {
    const calls: string[] = [], p = spot('Brooklyn Museum', { id: 'once' });
    const get = (async (u: string) => { calls.push(u); return calls.length === 1 ? reply({}, 429) : u.includes('commons') ? reply({ query: { pages: [{ imageinfo: [info] }] } }) : found(p.name); }) as unknown as typeof fetch;
    const [a, b] = await Promise.all([photoOf(p, get), photoOf(p, get)]);
    expect(a?.author).toBe('ajay_suresh'); expect(b).toBe(a);
    expect(await photoOf(p, get)).toBe(a);
    expect(calls.length).toBe(3);
    expect(calls.every((u) => u.includes('origin=*'))).toBe(true);
  });
  it('tries again later after a failure, but remembers a plain no', async () => {
    let up = false, n = 0;
    const p = spot('Quiet Museum', { id: 'later' }), get = (async () => { n++; if (!up) throw new Error('offline'); return reply({ query: { pages: [] } }); }) as unknown as typeof fetch;
    expect(await photoOf(p, get)).toBeNull();
    const before = n; up = true;
    await photoOf(p, get); expect(n).toBe(before + 1);
    await photoOf(p, get); expect(n).toBe(before + 1);
    await expect(lookUp(p, [], (async () => reply({ error: { code: 'x' } })) as unknown as typeof fetch)).rejects.toThrow();
  });
});
describe('the taste mark', () => {
  const taste = { ...Object.fromEntries(CATEGORIES.map((c) => [c, 50])), food: 90, movies: 10 } as Taste, a = spot('A', { category: 'food', kind: 'pizza' }), b = spot('B', { category: 'food', kind: 'tacos', cityId: 'chicago-il', hoodId: 'chicago-il:x' });
  it('draws the same shape every time, and a different one for a different taste', () => {
    const one = markShape(taste);
    expect(markShape(taste)).toEqual(one);
    expect(markShape({ ...taste, parks: 95 }).rings).not.toEqual(one.rings);
    expect(one.labels.filter((l) => l.top).map((l) => l.c)).toEqual(['food']);
    expect(one.rings.join()).not.toContain('NaN');
  });
  it('stays on the sheet and says what it shows', () => {
    // Even someone who loves one thing and nothing else stays inside the ring of symbols, with each line inside the one before.
    const only = { ...Object.fromEntries(CATEGORIES.map((c) => [c, 0])), food: 100 } as Taste, far = (d: string) => Math.max(...[...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Math.hypot(+m[1], +m[2])));
    for (const x of [taste, only]) { const r = markShape(x).rings.map(far); expect(r[0]).toBeLessThan(84); r.slice(1).forEach((n, i) => expect(n).toBeLessThan(r[i])); }
    expect(markLabel(taste)).toContain('Highest for food, 90 out of 100. Lowest for movies, 10');
  });
  it('counts what is behind each direction', () => {
    expect(tally('food', [a, b], [a])).toBe('2 places, 1 you loved');
    expect(tally('food', [a], [a])).toBe('1 place, and you loved it');
    expect(tally('movies', [a, b], [])).toBe('No places yet');
  });
  it('only claims a most-loved kind when there is one', () => {
    expect(discoveries([a, b], [a, b])).toEqual({ places: 2, hoods: 2, cities: 2, kind: 'Restaurants' });
    expect(discoveries([a], [a]).kind).toBeNull();
  });
});
