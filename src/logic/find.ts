import { tourUrl } from './games';
import { MOOD_LABEL, moodsOf, TAG, tagOf, type Mood, type Tag } from '@/config/tags';
import type { LatLng, Place } from '@/types';
import { NOUN, whatItIs } from './describe';
import { km } from './geo';

/** Searching, filtering and sorting places. Every list of places on the site goes through here. */
export const SORTS = ['best', 'rated', 'known', 'cheap', 'splurge', 'near', 'az'] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABEL: Record<Sort, string> = { best: 'Recommended', rated: 'Top rated', known: 'Most famous', cheap: 'Price, low to high', splurge: 'Price, high to low', near: 'Nearest', az: 'A to Z' };
export type Filters = { q: string; tags: Tag[]; prices: number[]; moods: Mood[]; known: boolean; openNow: boolean; fresh: boolean };
export const NO_FILTERS: Filters = { q: '', tags: [], prices: [], moods: [], known: false, openNow: false, fresh: false };
/** How many of the choices behind the Filters button are on. */
export const filterCount = (f: Filters) => f.prices.length + f.moods.length + Number(f.known) + Number(f.openNow) + Number(f.fresh);
export type FindContext = { scoreOf: (p: Place) => number; hoodName: (id: string) => string; been?: Set<string>; from?: LatLng; /** The cities that count as around here. In a search, places anywhere else come after. */ here?: Set<string>; /** The whole of what was typed, when `q` is only part of it: names that start with it lead. */ lead?: string; /** Take the spelling as it is. */ strict?: boolean; /** Weekday and minutes since midnight, where the places are. */ now?: { day: number; minute: number } };

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'.]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9$]+/g, ' ').trim();
/** Words people type, and the words the data uses for them. */
const SAME: Record<string, string> = {
  cafe: 'coffee', cafes: 'coffee', espresso: 'coffee', bookshop: 'bookstore', bookshops: 'bookstore', books: 'bookstore', book: 'bookstore', vinyl: 'record', film: 'movie', films: 'movie', cinema: 'movie', cinemas: 'movie', hike: 'trail', hikes: 'trail', hiking: 'trail', pub: 'bar', pubs: 'bar', cocktails: 'bar', cocktail: 'bar', beer: 'brewery', wine: 'wine', swim: 'beach', swimming: 'beach', art: 'art', jazz: 'music', concert: 'music', concerts: 'music', gig: 'music',
  bbq: 'barbecue', ramen: 'noodle', pasta: 'italian', trattoria: 'italian', taco: 'taqueria', tacos: 'taqueria', burgers: 'burger', kids: 'kids', children: 'kids', family: 'family', romantic: 'date', pizzeria: 'pizza', pizzerias: 'pizza', pizzaria: 'pizza', theatre: 'theater', theatres: 'theater', caffe: 'coffee', boba: 'bubble tea', gelato: 'ice cream', vegetarian: 'vegetarian', cheap: '$', thrift: 'vintage', icecream: 'dessert', donuts: 'bakery', bagels: 'bagel', play: 'theater', musical: 'theater', broadway: 'broadway', dance: 'nightclub', clubs: 'nightclub', club: 'club', bike: 'bike', biking: 'bike', cycling: 'bike', aquarium: 'aquarium', gardens: 'garden', beaches: 'beach', museums: 'museum', parks: 'park', restaurants: 'restaurant', bars: 'bar', shops: 'shopping', stores: 'shopping', food: 'restaurant', dinner: 'restaurant',
};
/** Thousands of restaurants share the same description, so each is cleaned up once. */
const whats = new Map<string, string>();
const plainOnce = (s: string) => { let x = whats.get(s); if (x === undefined) whats.set(s, (x = plain(s))); return x; };
const texts = new WeakMap<Place, Text>();
function textOf(p: Place, c: Pick<FindContext, 'hoodName'>) {
  let t = texts.get(p);
  if (!t) {
    texts.set(p, (t = {
      name: plain(p.name), what: plainOnce([whatItIs(p), p.kind, tourUrl(p) ? 'stadium tours ballpark tour' : '', p.kind === 'stadium' ? 'sports arena' : '', ...(p.more?.cuisine ?? [])].join(' ')), wide: plainOnce([TAG[tagOf(p)].many, TAG[tagOf(p)].one, ...moodsOf(p).map((m) => MOOD_LABEL[m]), p.price === 1 ? '$' : ''].join(' ')),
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
/** The same, but the word has to end there too. */
const whole = (text: string, w: string) => { for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if ((!i || text[i - 1] === ' ') && (i + w.length === text.length || text[i + w.length] === ' ')) return true; return false; };
export const SMALL = new Set(['in', 'the', 'a', 'an', 'at', 'on', 'of', 'near', 'for', 'and', 'with', 'to', 'by', 'around', 'me', 'nearby', 'best', 'good', 'place', 'places', 'spots', 'spot']);
/** How many letters are wrong, missing, extra or swapped with the next one. 9 once it's more than `most`. */
export function typos(a: string, b: string, most: number) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > most || (a[0] !== b[0] && (a[0] !== b[1] || a[1] !== b[0]))) return 9;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + Number(!same));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > most) return 9;
    before = last; last = row;
  }
  return last[b.length] <= most ? last[b.length] : 9;
}
const one = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
/** The words for kinds of places and food, the likeliest first. Typing one of these, or nearly, is asking for a kind and not a name. */
const MENU = 'pizza sushi ramen taco coffee bakery burger sandwich brunch restaurant library trattoria deli diner bagel donut doughnut noodle dumpling barbecue steakhouse seafood vegan vegetarian breakfast dessert gelato espresso mexican chinese italian american japanese thai indian vietnamese mediterranean korean caribbean greek french cajun creole southern salvadoran peruvian cuban jamaican halal kosher filipino african hawaiian dominican colombian brazilian ethiopian lebanese spanish turkish venezuelan persian german taiwanese nepalese argentine pakistani soup portuguese polish malaysian moroccan burmese falafel kebab poke tapas cocktail cinema bookshop nightclub playground';
const KINDS = new Set([...MENU.split(' '), ...[...Object.values(NOUN), ...Object.keys(NOUN), ...Object.values(TAG).flatMap((x) => [x.many, x.one, ...x.kinds])].flatMap((x) => plain(x).split(' ')).filter((w) => w.length > 2 && !SMALL.has(w))].flatMap((w) => [w, one(w)]));
/** Too common a word to be what a typo meant. */
const LOOSE = new Set('house store site spot show live ride food good soul book sight fast back'.split(' '));
/** Spelled right already, and a letter away from a kind of place. */
const REAL = new Set('green greens vegas stone seoul tampa carry columbia desert branch doner delhi piazza train steam ramon tails taxco brook shore indiana bakers brewers trainer parsi curb'.split(' '));
const KIND_LIST = [...KINDS].filter((w) => w.length > 3 && one(w) === w && !LOOSE.has(w)), fixes = new Map<string, string | undefined>();
/** "piza" is "pizza". Nothing when it's spelled right, still being typed, or not close to any kind of place. */
export function fixWord(typed: string): string | undefined {
  if (typed.length < 4) return undefined;
  if (fixes.has(typed)) return fixes.get(typed);
  const w = one(typed), most = w.length > 7 ? 2 : 1;
  let best: string | undefined, off = 9;
  if (!SAME[typed] && !REAL.has(typed) && !KINDS.has(typed) && !KINDS.has(w) && !KIND_LIST.some((x) => x.startsWith(typed))) for (const x of KIND_LIST) {
    // Four letters are one letter from too many things: "paris" isn't "parks".
    const d = Math.min(...[w, typed].map((y) => (x.length + y.length < 9 ? 9 : typos(y, x, most))));
    if (d < off) { off = d; best = x; }
  }
  if (fixes.size > 500) fixes.clear();
  fixes.set(typed, best);
  return best;
}
/** Asking for a kind of place, whatever the spelling: "coffee", "museums", "sushii". */
export const isKindWord = (w: string) => KINDS.has(w) || KINDS.has(one(w)) || !!SAME[w] || !!fixWord(w);
type Word = { w: string; one: string; same?: string; fix?: string };
type Query = { k: string; /** With any misspelt kind put right. */ right: string; words: Word[]; /** Only asks for a kind, so having the word in its name says little about a place. */ kind: boolean };
function readWords(q: string): Query | null {
  const k = plain(q);
  if (!k) return null;
  const all = k.split(' '), real = all.filter((w) => !SMALL.has(w)), words = (real.length ? real : all).map((w): Word => { const fix = fixWord(w); return { w, one: one(w), fix, same: SAME[w] ?? (fix && SAME[fix]) }; });
  return { k, right: all.map((w) => fixWord(w) ?? w).join(' '), words, kind: words.every(({ w }) => isKindWord(w) || (w.length > 2 && KIND_LIST.some((x) => x.startsWith(w)))) };
}
type Text = { name: string; /** What it is. */ what: string; /** The group it's in and what it suits: a bakery is under "Coffee and sweets", without being a coffee shop. */ wide: string; rest: string };
/** 0 means no match. Every word has to be found somewhere; the name counts most. `loose` holds the words whose spelling may be off by a letter. */
function rate(t: Text, { k, right, words, kind }: Query, loose?: Set<string>): number {
  let total = 0;
  for (const { w, one, same, fix } of words) {
    // With a typo put right, a name that only starts with the typo is the weaker guess: "piza" is pizza before it's Pizano's.
    // "bars" are bars before they're barbecue.
    const hit = kind && starts(t.what, fix ?? one) ? (!KINDS.has(one) || whole(t.what, one) || whole(t.what, `${one}s`) ? 14 : 5) : (fix ? whole(t.name, w) : starts(t.name, w)) ? 12 : starts(t.what, fix ?? one) ? 10 : fix && starts(t.name, fix) ? 9 : starts(t.wide, fix ?? one) ? 5 : starts(t.rest, w) ? 5 : same && (starts(t.what, same) || starts(t.wide, same)) ? 4 : fix && starts(t.rest, fix) ? 4 : fix && starts(t.name, w) ? 2
      : loose?.has(w) && t.name.split(' ').some((x) => x.length > 2 && typos(w, x, 1) < 9) ? 6 : 0;
    if (!hit) return 0;
    total += hit;
  }
  if (t.name === k && !kind) return 100;
  const full = t.name === right || t.name === k ? 90 : (words[words.length - 1].fix ? whole(t.name, k) && t.name.startsWith(k) : t.name.startsWith(k)) || t.name.startsWith(right) ? 60 : whole(t.name, k) || t.name.includes(` ${right}`) ? 35 : 0;
  return total + (kind ? (whole(t.name, right) ? 2 : 0) : full);
}
/** A name counts as being here with the whole of this in it, from the start of a word. */
export const named = (p: Place, phrase: string, c: Pick<FindContext, 'hoodName'>) => starts(textOf(p, c).name, phrase);
/** Whether anything here matches as it's spelled, without putting it all in order. */
export const anyMatch = (places: Place[], q: string, c: Pick<FindContext, 'hoodName'>) => { const x = readWords(q); return !!x && places.some((p) => rate(textOf(p, c), x) > 0); };
/** Few enough that a spelling mistake is a better explanation than that being all there is. */
const FEW = 12;
export function isOpen(p: Place, now: { day: number; minute: number }) {
  const on = (day: number, m: number) => !p.closedDays.includes(day) && m >= p.open && m < p.close;
  return on(now.day, now.minute) || on((now.day + 6) % 7, now.minute + 1440); // still open from last night
}
/** `all` ignores the tag filter, so each tag can show how many it would give. */
export function findPlaces(places: Place[], f: Filters, sort: Sort, c: FindContext) {
  const pass = (p: Place) => (!f.prices.length || f.prices.includes(p.price)) && (!f.known || p.fame > 0) && (!f.fresh || !c.been?.has(p.id)) && (!f.openNow || (!!c.now && !!p.hoursKnown && isOpen(p, c.now))) && (!f.moods.length || (() => { const m = moodsOf(p); return f.moods.every((x) => m.includes(x)); })());
  const base = places.filter(pass), x = readWords(f.q), run = (loose?: Set<string>) => (x ? base.map((p) => ({ p, m: rate(textOf(p, c), x, loose) })).filter((y) => y.m > 0) : base.map((p) => ({ p, m: 1 })));
  let hits = run();
  if (x && !c.strict && hits.length < FEW) {
    // A few names that happen to start with a misspelt word shouldn't hide the one they meant.
    const odd = x.words.filter(({ w, fix }) => w.length > 3 && !fix && !hits.some(({ p }) => { const t = textOf(p, c); return whole(t.name, w) || whole(t.what, w) || whole(t.wide, w) || whole(t.rest, w); }));
    if (odd.length) hits = run(new Set(odd.map((o) => o.w)));
  }
  const counts: Partial<Record<Tag, number>> = {};
  hits.forEach(({ p }) => { const t = tagOf(p); counts[t] = (counts[t] ?? 0) + 1; });
  const shown = f.tags.length ? hits.filter(({ p }) => f.tags.includes(tagOf(p))) : hits, score = new Map(shown.map(({ p }) => [p, c.scoreOf(p)])), name = (a: Place, b: Place) => a.name.localeCompare(b.name);
  const worth = new Map<Place, number>(), asked = !!x, lead = c.lead && plain(c.lead);
  // Places around here come first. Somewhere famous, asked for by its whole name, is close behind.
  const away = (y: { p: Place; m: number }) => (!c.here || c.here.has(y.p.cityId) ? 0 : y.m >= 90 && y.p.fame > 1 ? 10 : 40);
  const best = (x: { p: Place; m: number }) => { let v = worth.get(x.p); if (v === undefined) worth.set(x.p, (v = value(x))); return v; };
  const value = (x: { p: Place; m: number }) => score.get(x.p)! + x.p.fame * 0.5 + (x.p.more?.about ? 0.4 : 0) + (asked ? x.m / 3 - away(x) + (lead && textOf(x.p, c).name.startsWith(lead) ? 12 : 0) : 0), dist = (p: Place) => (c.from ? km(c.from, p) : 0);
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
