import { passingStop } from './walks';
import type { Hood, Place } from '@/types';
import { km } from './geo';

/** What it's called in a sentence. Nothing here says what a visit is like: a line that fits every pizzeria tells nobody anything. */
export const NOUN: Record<string, string> = {
  pizza: 'pizza place', tacos: 'taqueria', noodles: 'Asian restaurant', ramen: 'ramen shop', sushi: 'sushi restaurant', curry: 'curry house', dumplings: 'dumpling house', dinner: 'restaurant', seafood: 'seafood restaurant',
  steak: 'steakhouse', barbecue: 'barbecue place', burger: 'burger place', sandwich: 'sandwich shop', brunch: 'brunch spot', 'soul food': 'soul food kitchen', veggie: 'vegetarian restaurant', coffee: 'coffee shop',
  bakery: 'bakery', dessert: 'dessert shop', bar: 'bar', 'wine bar': 'wine bar', brewery: 'brewery', club: 'nightclub', museum: 'museum', gallery: 'art gallery', 'cultural center': 'cultural center', aquarium: 'aquarium',
  zoo: 'zoo', landmark: 'landmark', bridge: 'bridge', 'historic site': 'historic site', stadium: 'stadium', 'amusement park': 'amusement park', 'market hall': 'food hall', park: 'park', garden: 'garden', trail: 'nature trail',
  beach: 'beach', cinema: 'movie theater', music: 'live music venue', theater: 'theater', comedy: 'comedy club', 'opera house': 'opera house', books: 'bookstore', records: 'record store', 'music shop': 'music shop',
  vintage: 'vintage shop', market: 'market', boutique: 'boutique', gifts: 'gift shop', 'department store': 'department store', walk: 'walk', 'bike ride': 'bike ride', 'shopping street': 'shopping street',
};
const of = (p: Place) => (p.kind === 'noodles' && (p.more?.cuisine?.includes('Ramen') || /\bramen\b/i.test(p.name)) ? NOUN.ramen : p.kind === 'steak' && /\bb\.?b\.?q\b|\bbar-?b-?q|barbe[cq]ue|smokehouse/i.test(p.name) ? NOUN.barbecue : NOUN[p.kind] ?? NOUN.landmark);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const an = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
/** People say "in the East Village" but "in Astoria". */
export const area = (name: string) => (/^The /.test(name) ? name.replace('The', 'the') : /^((Upper|Lower) (East|West) Side|(East|West) Village|.+ District)$/.test(name) ? `the ${name}` : name);
const PLAIN = ['dinner', 'brunch', 'noodles', 'curry', 'soul food', 'veggie'];
/** "Italian restaurant", "Record store". The short answer to what a place is. */
export function whatItIs(p: Place) {
  const c = p.more?.cuisine?.[0];
  if (c && p.category === 'food' && PLAIN.includes(p.kind) && !['Diner', 'Steakhouse', 'Bagels', 'Bubble tea', 'Ice cream', 'Donuts'].includes(c)) return `${c} restaurant`;
  return cap(of(p));
}
/** The same, for the middle of a sentence: "restaurant", but still "Italian restaurant". */
const noun = (p: Place) => { const w = whatItIs(p); return w === cap(of(p)) ? of(p) : w; };
/** "27 West 24th Street" to "West 24th Street", when there is a street name worth saying. */
const street = (address: string) => { const m = /^\d[\d-]*[a-z]?\s+(.{4,40})$/i.exec(address.split(',')[0].replace(/\s+/g, ' ').trim()); return m && !/\b(ste|suite|fl|floor|unit|apt|fr?nt)\b|#/i.test(m[1]) ? m[1] : ''; };
const minutesOnFoot = (d: number) => Math.max(1, Math.round((d * 1.25) / 0.08));
/** The best-known place within a short walk, to help someone picture where this is. */
export function nearestKnown(p: Place, around: Place[]) {
  return around.filter((x) => x !== p && x.fame >= 2 && !x.path && x.name !== p.name).map((x) => ({ x, d: km(p, x) })).filter((x) => x.d < 1.1).sort((a, b) => a.d - b.d)[0];
}
/** What we know about this one place that the line under its name doesn't already say. Empty for most places nobody has written up. */
function known(p: Place) {
  const m = p.more, also = m?.cuisine?.slice(1) ?? [];
  return [also.length ? `Also ${also.join(' and ')}.` : '', m?.year ? `Dates from ${m.year}.` : '', m?.outdoor ? 'Outdoor seating.' : '', m?.vegan ? 'Vegan dishes.' : m?.veggie ? 'Vegetarian dishes.' : ''].filter(Boolean).join(' ');
}
/** "Italian restaurant in SoHo". Always true, for when there's no better reason to give. */
export const plainFact = (p: Place, hoodName: string) => `${whatItIs(p)} in ${area(hoodName)}`;
/** `tip` is empty unless someone wrote one for this place. */
export function describe(p: Place, hood: Hood, around: Place[] = []): { text: string; tip: string; written: boolean } {
  const m = p.more, tip = m?.tip ?? '';
  if (m?.about) return { text: m.about, tip, written: true };
  if (p.demo || p.path) return { text: p.blurb, tip, written: false };
  const st = street(p.address), near = nearestKnown(p, around);
  const where = `${st ? `on ${st} ` : ''}in ${area(hood.name)}${hood.borough && !hood.name.includes(hood.borough) ? `, ${hood.borough}` : ''}`;
  return { text: [`${p.name} is ${an(noun(p))} ${where}.`, known(p), near ? `It’s about ${minutesOnFoot(near.d)} minutes on foot from ${/^(the|a) /i.test(near.x.name) ? near.x.name.replace(/^The /, 'the ') : near.x.name}.` : ''].filter(Boolean).join(' '), tip, written: false };
}
/** One or two sentences for a card, or nothing when we'd only be repeating what it is and where. */
export function summary(p: Place, _hood?: Hood) {
  if (p.more?.about && !(p.path && p.blurb)) { const s = p.more.about.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [p.more.about]; return (s[0].length < 70 && s[1] ? s[0] + s[1] : s[0]).trim(); }
  return p.demo || p.path ? p.blurb : known(p);
}
/** Two or three things close by of a different sort, to turn one stop into an outing. */
export function pairings(p: Place, around: Place[], tag: (p: Place) => string, n = 4) {
  const from = p.end ?? p, used = new Set([tag(p)]);
  return around.filter(x => x !== p && !x.path && !p.waypoints?.includes(x.id))
    .map(x => {
      const pause = passingStop(p, x);
      const distance = km(pause?.point ?? from, x);
      return { x, distance, along: !!pause, v: distance - x.fame * .12 - (x.more?.about ? .15 : 0) - (pause ? .3 : 0) };
    }).filter(x => x.distance < 1.2).sort((a, b) => a.v - b.v)
    .flatMap(({ x, distance, along }) => (used.has(tag(x)) || used.size > n ? [] : (used.add(tag(x)), [{ place: x, minutes: minutesOnFoot(distance), along }])));
}
