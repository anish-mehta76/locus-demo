import { beforeAll, describe, expect, it } from 'vitest';
import { TAG, tagOf, TAGS } from '@/config/tags';
import { cityData, hood, hoodLine, hoodsOf, loadCity, placesIn, searchCities } from '@/data';
import sounds from '@/config/sounds.json';
import { describe as about, pairings, summary } from '@/logic/describe';
import { findPlaces, NO_FILTERS, type FindContext } from '@/logic/find';
import { guideMakers } from '@/logic/friend-guides';
import { isMeal, insertAt, layOut, problems, type DayOptions } from '@/logic/itinerary';
import { choiceMakers, defaultScope, type Choice, type ChoiceInput } from '@/logic/options';
import { canSee, type World } from '@/logic/ratings';
import type { Place, User } from '@/types';

const DEEP = ['new-york-ny', 'westchester-ny', 'long-island-ny'], ALL = [...DEEP, 'philadelphia-pa', 'chicago-il', 'hialeah-fl', 'baltimore-md'];
beforeAll(async () => { await Promise.all(ALL.map(loadCity)); });
const all = (id: string) => cityData(id)!.places, day: DayOptions = { start: 600, end: 1260, weekday: 6, budget: 'medium', travel: 'transit' };
const ctx: FindContext = { scoreOf: (p) => 6 + p.fame, hoodName: (id) => `${hood(id).name} ${hood(id).borough ?? ''}` };
const run = (i: ChoiceInput, seed = 0) => choiceMakers(i, seed).reduce<Choice[]>((out, f) => { const c = f(out); return c ? [...out, c] : out; }, []);
const input = (id: string, options: DayOptions, extra: Partial<ChoiceInput> = {}): ChoiceInput => ({ places: all(id), hoods: hoodsOf(id), scoreOf: (p) => 50 + p.fame * 8, options, picked: [], ...extra });

describe('descriptions and types', () => {
  it.each(ALL)('every place in %s has a type and a description', (id) => {
    for (const p of all(id)) {
      expect(TAGS).toContain(tagOf(p));
      const d = about(p, hood(p.hoodId)), text = [d.text, d.tip, summary(p, hood(p.hoodId))].filter(Boolean).join(' ');
      expect(d.text.length, p.name).toBeGreaterThan(20);
      // Real names such as NaNa Thai Street and names ending in ellipses are valid.
      expect(text.replaceAll(p.name, 'Venue'), p.name).not.toMatch(/\b(?:undefined|null|NaN)\b|\[object| {2}|\.\./);
    }
  });
  it('covers the New York area in writing', () => {
    for (const id of DEEP) { expect(all(id).filter((p) => p.more?.about).length).toBeGreaterThan(50); expect(hoodsOf(id).filter((h) => hoodLine(h.id)).length).toBeGreaterThan(10); }
  });
  it('only links to real web addresses and phone numbers', () => {
    for (const p of DEEP.flatMap(all)) { if (p.more?.web) expect(p.more.web).toMatch(/^https?:\/\/[^\s/]+\.[^\s]+$/); if (p.more?.phone) expect(p.more.phone).toMatch(/^\d{10}$/); }
  });
  it('suggests nearby places of other types', () => {
    const p = all('new-york-ny').find((x) => x.fame === 3 && !x.path)!, near = pairings(p, all('new-york-ny'), tagOf);
    expect(near.length).toBeGreaterThan(1);
    expect(near.some((n) => n.place.id === p.id)).toBe(false);
  });
});

describe('finding places', () => {
  const find = (q: string, id = 'new-york-ny') => findPlaces(all(id), { ...NO_FILTERS, q }, 'best', ctx).list;
  it('filters by type, and counts add up', () => {
    const r = findPlaces(all('new-york-ny'), { ...NO_FILTERS, tags: ['drinks'] }, 'best', ctx);
    expect(r.list.length).toBe(r.counts.drinks);
    expect(r.list.every((p) => tagOf(p) === 'drinks')).toBe(true);
    expect(Object.values(r.counts).reduce((a, b) => a + b, 0)).toBe(all('new-york-ny').length);
  });
  it('combines price and type', () => { const l = findPlaces(all('new-york-ny'), { ...NO_FILTERS, tags: ['eat'], prices: [1] }, 'cheap', ctx).list; expect(l.length).toBeGreaterThan(5); expect(l.every((p) => p.price === 1 && tagOf(p) === 'eat')).toBe(true); });
  it('finds by neighborhood, by kind and through a typo', () => {
    const l = find('bars in astoria'); expect(l.length).toBeGreaterThan(0); expect(l.slice(0, 5).every((p) => hood(p.hoodId).name === 'Astoria')).toBe(true);
    expect(find('brooklyn brige')[0].name).toMatch(/Brooklyn Bridge/);
    expect(find('ramen').slice(0, 5).every((p) => /ramen/i.test(p.name) || p.more?.cuisine?.includes('Ramen'))).toBe(true);
    expect(find('zzzzqqq')).toEqual([]);
  });
  it('sorts', () => {
    const l = all('westchester-ny'), prices = (s: 'cheap' | 'splurge') => findPlaces(l, NO_FILTERS, s, ctx).list.map((p) => p.price), names = findPlaces(l, NO_FILTERS, 'az', ctx).list.map((p) => p.name);
    expect(prices('cheap')).toEqual([...prices('cheap')].sort((a, b) => a - b)); expect(prices('splurge')).toEqual([...prices('splurge')].sort((a, b) => b - a));
    expect(names[0].localeCompare(names[names.length - 1])).toBeLessThan(0);
  });
  it('only says open when the hours are confirmed', () => { const l = findPlaces(all('new-york-ny'), { ...NO_FILTERS, openNow: true }, 'best', { ...ctx, now: { day: 6, minute: 840 } }).list; expect(l.length).toBeGreaterThan(0); expect(l.every((p) => p.hoursKnown && !p.closedDays.includes(6) && p.open <= 840)).toBe(true); });
});

describe('several days to choose from', () => {
  it('offers different days across a city on a first visit', () => {
    const c = run(input('philadelphia-pa', { ...day, scope: 'city' }));
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...c.map((x) => x.plan.areas.length))).toBeGreaterThan(1);
    for (const a of c) for (const b of c) if (a !== b) expect(a.plan.stops.filter((s) => b.plan.stops.some((x) => x.placeId === s.placeId)).length).toBeLessThan(a.plan.stops.length);
  });
  it('covers Baltimore and the other cities that are their own county', async () => {
    const ids = ['baltimore-md', 'san-francisco-ca', 'denver-co', 'saint-louis-mo', 'richmond-va'];
    for (const c of await Promise.all(ids.map(loadCity))) { expect(c.places.length, c.city.name).toBeGreaterThan(100); expect(c.hoods.length).toBeGreaterThan(5); expect(c.shapes?.length).toBe(c.hoods.length); }
    const plan = run(input('baltimore-md', { ...day, scope: 'city' }));
    expect(plan.flatMap((c) => c.plan.stops).some((s) => all('baltimore-md').find((p) => p.id === s.placeId)!.kind === 'stadium')).toBe(false);
    expect(plan.length).toBeGreaterThanOrEqual(3); expect(plan.find((c) => c.id.startsWith('icons'))!.plan.stops.filter((s) => all('baltimore-md').find((p) => p.id === s.placeId)!.fame).length).toBeGreaterThanOrEqual(2);
  });
  it('finds cities by the names people use', () => { for (const [q, id] of [['St. Louis', 'saint-louis-mo'], ['sf', 'san-francisco-ca'], ['baltimore', 'baltimore-md'], ['the strip', 'paradise-nv']]) expect(searchCities(q)[0]?.id, q).toBe(id); });
  it('only promises famous places where it knows them', () => {
    const ids = (id: string) => run(input(id, { ...day, scope: 'city' })).map((c) => c.id);
    expect(ids('hialeah-fl').some((x) => x.startsWith('icons'))).toBe(false); expect(ids('new-york-ny').some((x) => x.startsWith('icons'))).toBe(true);
  });
  it('stays in one town when asked', () => {
    const wp = hoodsOf('westchester-ny').find((h) => h.name === 'White Plains')!;
    const c = run(input('westchester-ny', { ...day, travel: 'car', scope: 'one' }, { hoods: [wp], places: placesIn([wp.id]), picked: [wp.id] }));
    expect(c.length).toBeGreaterThanOrEqual(2);
    expect(c.every((x) => x.plan.areas.length === 1 && x.plan.areas[0] === wp.id)).toBe(true);
  });
  it('gives each neighborhood its own day when none is picked', () => {
    const c = run(input('chicago-il', { ...day, scope: 'one' })), at = c.map((x) => x.plan.areas);
    expect(c.length).toBeGreaterThanOrEqual(3); expect(at.every((a) => a.length === 1)).toBe(true); expect(new Set(at.flat()).size).toBe(c.length);
  });
  it('keeps a must-see in every option', () => {
    const p = all('chicago-il').find((x) => x.category === 'museums' && !x.closedDays.includes(6))!, c = run(input('chicago-il', { ...day, scope: 'near' }, { must: [p.id] }));
    expect(c.length).toBeGreaterThan(0); expect(c.every((x) => x.plan.stops.some((s) => s.placeId === p.id))).toBe(true);
  });
  it('picks a sensible start: nearby is relaxed, far away is the whole city', () => { expect(defaultScope(8, 50)).toBe('near'); expect(defaultScope(280, 40)).toBe('city'); expect(defaultScope(280, 2)).toBe('near'); });
});

describe('arranging a day by hand', () => {
  const base = () => run(input('chicago-il', { ...day, scope: 'near' }))[0].plan.stops.map((s) => all('chicago-il').find((p) => p.id === s.placeId)!);
  it('keeps the order given and never overlaps', () => {
    const l = base().reverse(), plan = layOut(l, day);
    expect(plan.stops.map((s) => s.placeId)).toEqual(l.map((p) => p.id));
    plan.stops.forEach((s, i) => { expect(s.leave).toBeGreaterThan(s.arrive); if (i) expect(s.arrive).toBeGreaterThanOrEqual(plan.stops[i - 1].leave); });
  });
  it('keeps dinner at dinnertime when an earlier stop goes', () => {
    const eat = { ...base().find(isMeal)!, open: 660, close: 1380, closedDays: [] } as Place, walk = { ...base()[0], id: 'w', category: 'parks', kind: 'park', minutes: 330, open: 0, close: 1440 } as Place;
    expect(layOut([walk, eat], day).stops[1].arrive).toBeGreaterThanOrEqual(1020);
  });
  it('respects how long someone wants to stay', () => { const l = base(), s = layOut(l, day, { [l[0].id]: 200 }).stops[0]; expect(s.leave - s.arrive).toBe(200); });
  it('warns instead of refusing', () => {
    const p = { ...base()[0], open: 1000, close: 1100, closedDays: [6], hoursKnown: true } as Place, shut = layOut([p], day).stops[0];
    expect(problems(shut, p, day)[0]).toMatch(/Closed that day/);
    expect(problems({ ...shut, leave: 1300 }, { ...p, closedDays: [], open: 0, close: 1440 }, day)).toContain('Runs past the end of your day');
  });
  it('puts an added stop somewhere valid', () => { const l = base(), extra = all('chicago-il').find((p) => !l.includes(p))!, i = insertAt(l, extra, day); expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThanOrEqual(l.length); });
});

describe('friends’ guides', () => {
  const pal = { id: 'pal', name: 'Pal', cityId: 'new-york-ny', bio: '' } as unknown as User;
  const world = (privacy: User['privacy']) => ({ viewerId: 'me', friendIds: new Set(['pal']), blockedIds: new Set(), user: (id: string) => (id === 'pal' ? { ...pal, privacy } : undefined), ratings: (id: string) => id.charCodeAt(id.length - 1) % 3 === 0 ? [{ userId: 'pal', score: 8.4 }] : [] }) as unknown as World;
  it('only uses places the friend rated well', () => {
    const w = world('friends');
    expect(canSee(w, 'pal')).toBe(true);
    const g = guideMakers(w, 'New York', all('new-york-ny'), hoodsOf('new-york-ny'), 'transit').flatMap((f) => f() ?? []);
    expect(g).toHaveLength(1); expect(g[0].plan.stops.length).toBeGreaterThanOrEqual(3); expect(g[0].plan.stops.every((s) => w.ratings(s.placeId).length)).toBe(true);
  });
  it('never shows a private friend’s', () => { expect(guideMakers(world('me'), 'New York', all('new-york-ny'), hoodsOf('new-york-ny'), 'transit')).toEqual([]); });
});

describe('sounds', () => { it('are short and quiet', () => { for (const notes of Object.values(sounds)) { expect(Math.max(...notes.map((n) => n.at + n.len))).toBeLessThan(0.75); expect(Math.max(...notes.map((n) => n.vol))).toBeLessThanOrEqual(0.4); } }); });

describe('group picks', () => {
  it('fits the aquarium and two different cafés into every Shanghai option', async () => {
    const data = await loadCity('shanghai');
    const must = ['Pudong Ocean Aquarium', 'Yongkang Coffee', 'Bund Clocktower Coffee'].map(name => data.places.find(p => p.name === name)!.id);
    const choices = run(input('shanghai', { ...day, scope: 'city' }, { must }));
    expect(choices.length).toBeGreaterThan(0);
    for (const c of choices) for (const id of must) expect(c.plan.stops.filter(s => s.placeId === id)).toHaveLength(1);
    expect(run(input('shanghai', { ...day, end: 645 }, { must }))).toHaveLength(0);
  });
  it('keeps multiple coffee stops in US cities too', () => {
    const cafes = all('chicago-il').filter(p => p.kind === 'coffee');
    const same = cafes.map(cafe => cafes.filter(p => p.hoodId === cafe.hoodId)).find(group => group.length >= 2)!.slice(0, 2);
    const must = same.map(p => p.id);
    expect(must).toHaveLength(2);
    const choices = run(input('chicago-il', { ...day, scope: 'one' }, { must }));
    expect(choices.length).toBeGreaterThan(0);
    for (const c of choices) for (const id of must) expect(c.plan.stops.some(s => s.placeId === id)).toBe(true);
  });
});
