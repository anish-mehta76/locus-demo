import { tourUrl } from './games';
import { MOOD_LABEL, moodsOf, TAG, tagOf, type Mood, type Tag } from '@/config/tags';
import type { LatLng, Place } from '@/types';
import { whatItIs } from './describe';
import { km } from './geo';

/** Searching, filtering and sorting places. Every list of places on the site goes through here. */
export const SORTS = ['best', 'rated', 'known', 'cheap', 'splurge', 'near', 'az'] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABEL: Record<Sort, string> = { best: 'Recommended', rated: 'Top rated', known: 'Most famous', cheap: 'Price, low to high', splurge: 'Price, high to low', near: 'Nearest', az: 'A to Z' };
export type Filters = { q: string; tags: Tag[]; prices: number[]; moods: Mood[]; known: boolean; openNow: boolean; fresh: boolean };
export const NO_FILTERS: Filters = { q: '', tags: [], prices: [], moods: [], known: false, openNow: false, fresh: false };
/** How many of the choices behind the Filters button are on. */
export const filterCount = (f: Filters) => f.prices.length + f.moods.length + Number(f.known) + Number(f.openNow) + Number(f.fresh);
export type FindContext = { scoreOf: (p: Place) => number; hoodName: (id: string) => string; been?: Set<string>; from?: LatLng; /** Weekday and minutes since midnight, where the places are. */ now?: { day: number; minute: number } };

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'.]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9$]+/g, ' ').trim();
/** Words people type, and the words the data uses for them. */
const SAME: Record<string, string> = {
  cafe: 'coffee', cafes: 'coffee', espresso: 'coffee', bookshop: 'bookstore', bookshops: 'bookstore', books: 'bookstore', book: 'bookstore', vinyl: 'record', film: 'movie', films: 'movie', cinema: 'movie', cinemas: 'movie', hike: 'trail', hikes: 'trail', hiking: 'trail', pub: 'bar', pubs: 'bar', cocktails: 'bar', cocktail: 'bar', beer: 'brewery', wine: 'wine', swim: 'beach', swimming: 'beach', art: 'art', jazz: 'music', concert: 'music', concerts: 'music', gig: 'music',
  bbq: 'barbecue', ramen: 'noodle', pasta: 'italian', taco: 'taqueria', tacos: 'taqueria', burgers: 'burger', kids: 'kids', children: 'kids', family: 'family', romantic: 'date', cheap: '$', thrift: 'vintage', icecream: 'dessert', donuts: 'bakery', bagels: 'bagel', play: 'theater', musical: 'theater', broadway: 'broadway', dance: 'nightclub', clubs: 'nightclub', club: 'club', bike: 'bike', biking: 'bike', cycling: 'bike', aquarium: 'aquarium', gardens: 'garden', beaches: 'beach', museums: 'museum', parks: 'park', restaurants: 'restaurant', bars: 'bar', shops: 'shopping', stores: 'shopping', food: 'restaurant', dinner: 'restaurant',
};
/** Thousands of restaurants share the same description, so each is cleaned up once. */
const whats = new Map<string, string>();
const plainOnce = (s: string) => { let x = whats.get(s); if (x === undefined) whats.set(s, (x = plain(s))); return x; };
const texts = new WeakMap<Place, { name: string; what: string; rest: string }>();
function textOf(p: Place, c: Pick<FindContext, 'hoodName'>) {
  let t = texts.get(p);
  if (!t) {
    texts.set(p, (t = {
      name: plain(p.name), what: plainOnce([whatItIs(p), p.kind, tourUrl(p) ? 'stadium tours ballpark tour' : '', p.kind === 'stadium' ? 'sports arena' : '', TAG[tagOf(p)].many, TAG[tagOf(p)].one, ...(p.more?.cuisine ?? []), ...moodsOf(p).map((m) => MOOD_LABEL[m]), p.price === 1 ? '$' : ''].join(' ')),
      rest: `${plainOnce(c.hoodName(p.hoodId))} ${plain([p.address, p.more?.about ?? '', ...(p.more?.highlights ?? [])].join(' '))}`.trim(),
    }));
  }
  return t;
}
/** Works through a long list a few milliseconds at a time, so the page never freezes. Returns a way to stop. */
export function inSlices<X>(list: X[], each: (x: X) => void, done?: () => void, slice = 8) {
  let i = 0, on = true;
  const step = () => {
    if (!on) return;
    for (const end = performance.now() + slice; i < list.length && performance.now() < end;) for (const stop = Math.min(i + 20, list.length); i < stop; i++) each(list[i]);
    if (i < list.length) setTimeout(step, 4); else done?.();
  };
  setTimeout(step, 4);
  return () => { on = false; };
}
/** Prepares the text of places before anyone types. */
export const readyToSearch = (places: Place[], hoodName: FindContext['hoodName'], done?: () => void) => inSlices(places, (p) => { textOf(p, { hoodName }); }, done);
const starts = (text: string, w: string) => text.startsWith(w) || text.includes(` ${w}`);
const SMALL = new Set(['in', 'the', 'a', 'an', 'at', 'on', 'of', 'near', 'for', 'and', 'with', 'to', 'best', 'good', 'place', 'places', 'spots', 'spot']);
/** One letter off, dropped or doubled. Enough to forgive a typo without inviting nonsense. */
function close(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0, j = 0, off = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++off > 1) return false;
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) { i += 2; j += 2; } else if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return off + (a.length - i) + (b.length - j) <= 1;
}
/** 0 means no match. Every word has to be found somewhere; the name counts most. */
export function matchScore(p: Place, q: string, c: FindContext, loose = false): number {
  const k = plain(q);
  if (!k) return 1;
  const t = textOf(p, c);
  if (t.name === k) return 100;
  let total = t.name.startsWith(k) ? 60 : t.name.includes(k) ? 35 : 0;
  const all = k.split(' '), words = all.filter((w) => !SMALL.has(w));
  for (const w of words.length ? words : all) {
    const same = SAME[w], one = w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w;
    const hit = starts(t.name, w) ? 12 : starts(t.what, one) ? 10 : starts(t.rest, w) ? 5 : same && starts(t.what, same) ? 4 : loose && w.length > 3 && t.name.split(' ').some((x) => close(w, x)) ? 6 : loose && w.length > 4 && t.what.split(' ').some((x) => close(one, x)) ? 5 : 0;
    if (!hit) return 0;
    total += hit;
  }
  return total;
}
export function isOpen(p: Place, now: { day: number; minute: number }) {
  const on = (day: number, m: number) => !p.closedDays.includes(day) && m >= p.open && m < p.close;
  return on(now.day, now.minute) || on((now.day + 6) % 7, now.minute + 1440); // still open from last night
}
/** `all` ignores the tag filter, so each tag can show how many it would give. */
export function findPlaces(places: Place[], f: Filters, sort: Sort, c: FindContext) {
  const pass = (p: Place) => (!f.prices.length || f.prices.includes(p.price)) && (!f.known || p.fame > 0) && (!f.fresh || !c.been?.has(p.id)) && (!f.openNow || (!!c.now && !!p.hoursKnown && isOpen(p, c.now))) && (!f.moods.length || (() => { const m = moodsOf(p); return f.moods.every((x) => m.includes(x)); })());
  const base = places.filter(pass), run = (loose: boolean) => base.map((p) => ({ p, m: matchScore(p, f.q, c, loose) })).filter((x) => x.m > 0);
  let hits = run(false);
  if (!hits.length && plain(f.q)) hits = run(true);
  const counts: Partial<Record<Tag, number>> = {};
  hits.forEach(({ p }) => { const t = tagOf(p); counts[t] = (counts[t] ?? 0) + 1; });
  const shown = f.tags.length ? hits.filter(({ p }) => f.tags.includes(tagOf(p))) : hits, score = new Map(shown.map(({ p }) => [p, c.scoreOf(p)])), name = (a: Place, b: Place) => a.name.localeCompare(b.name);
  const worth = new Map<Place, number>(), asked = !!plain(f.q);
  const best = (x: { p: Place; m: number }) => { let v = worth.get(x.p); if (v === undefined) worth.set(x.p, (v = value(x))); return v; };
  const value = (x: { p: Place; m: number }) => score.get(x.p)! + x.p.fame * 0.5 + (x.p.more?.about ? 0.4 : 0) + (asked ? x.m / 3 : 0), dist = (p: Place) => (c.from ? km(c.from, p) : 0);
  const order: Record<Sort, (a: { p: Place; m: number }, b: { p: Place; m: number }) => number> = {
    best: (a, b) => best(b) - best(a), rated: (a, b) => score.get(b.p)! - score.get(a.p)!, known: (a, b) => b.p.fame - a.p.fame || Number(!!b.p.more?.about) - Number(!!a.p.more?.about) || best(b) - best(a),
    cheap: (a, b) => a.p.price - b.p.price || best(b) - best(a), splurge: (a, b) => b.p.price - a.p.price || best(b) - best(a), near: (a, b) => dist(a.p) - dist(b.p), az: () => 0,
  };
  return { list: shown.sort((a, b) => order[sort](a, b) || name(a.p, b.p)).map((x) => x.p), counts, total: hits.length };
}
/** What time it is where the places are. Only the New York area has enough confirmed hours to ask. */
export function newYorkNow(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minute: Number(p.hour) * 60 + Number(p.minute) };
}
