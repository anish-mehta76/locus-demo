import { MOOD_LABEL, moodsOf, tagOf, type Mood, type Tag } from '@/config/tags';
import { hash01 } from '@/data/hash';
import type { Category, Hood, Place, Swipe } from '@/types';
import { km } from './geo';

/**
 * Deciding together: what each person can ask for, the dozen places a group swipes, and where they agree.
 * No food-only rules in here. It has to work for a meal, a museum afternoon and a walk alike.
 */
export const OUTINGS = ['any', 'food', 'coffee', 'drinks', 'culture', 'outdoors', 'shows', 'shopping'] as const;
export type Outing = (typeof OUTINGS)[number];
type Look = { title: string; /** "Nothing to eat in Astoria" */ none: string; tags: Tag[]; /** Closest things to fall back on. */ next: Tag[]; kinds?: string[]; moods: Mood[] };
export const OUTING: Record<Outing, Look> = {
  any: { title: 'Anything', none: 'Nothing', tags: ['eat', 'cafe', 'drinks', 'live', 'museums', 'sights', 'aquarium', 'zoo', 'fun', 'outdoors', 'walks', 'movies', 'shopping'], next: [], moods: ['date', 'kids', 'rain', 'group', 'late', 'free'] },
  food: { title: 'Food', none: 'Nowhere to eat', tags: ['eat'], next: ['cafe', 'drinks'], moods: ['date', 'group', 'late', 'outside'] },
  coffee: { title: 'Coffee', none: 'No coffee or sweets', tags: ['cafe'], next: ['eat'], moods: ['outside', 'rain'] },
  drinks: { title: 'Drinks', none: 'Nowhere for a drink', tags: ['drinks'], next: ['live', 'eat'], moods: ['date', 'group', 'late', 'outside'] },
  culture: { title: 'Culture', none: 'No museums or sights', tags: ['museums', 'sights'], next: ['live', 'walks'], moods: ['free', 'rain'] },
  outdoors: { title: 'Outdoors', none: 'Nothing outdoors', tags: ['outdoors', 'walks'], next: ['sights', 'zoo'], moods: ['kids', 'free'] },
  shows: { title: 'Shows', none: 'No shows', tags: ['live', 'movies'], next: ['drinks', 'fun'], moods: ['date', 'late'] },
  shopping: { title: 'Shopping', none: 'No shops', tags: ['shopping'], next: ['walks', 'cafe'], kinds: ['shopping street', 'market hall'], moods: ['rain'] },
};

/** Something a person can be in the mood for, or rule out. */
export type Option = { id: string; title: string; test: (p: Place) => boolean };
const byTag = (id: string, title: string, ...tags: Tag[]): Option => ({ id, title, test: (p) => tags.includes(tagOf(p)) });
const byKind = (id: string, title: string, ...kinds: string[]): Option => ({ id, title, test: (p) => kinds.includes(p.kind) });
const KINDS: Record<Outing, Option[]> = {
  any: [byTag('eat', 'Something to eat', 'eat'), byTag('cafe', 'Coffee or sweets', 'cafe'), byTag('drinks', 'Drinks', 'drinks'), byTag('live', 'A show', 'live'), byTag('museums', 'Museums and art', 'museums'), byTag('sights', 'Sights', 'sights'), byTag('outdoors', 'Parks and beaches', 'outdoors'),
    byTag('walks', 'A walk or ride', 'walks'), byTag('movies', 'A movie', 'movies'), byTag('shopping', 'Shopping', 'shopping'), byTag('fun', 'Rides and animals', 'fun', 'zoo', 'aquarium')],
  food: [byKind('dinner', 'A proper sit-down', 'dinner'), byKind('pizza', 'Pizza', 'pizza'), byKind('burgers', 'Burgers and sandwiches', 'burger', 'sandwich'), byKind('tacos', 'Tacos', 'tacos'), byKind('noodles', 'Noodles and dumplings', 'noodles', 'dumplings'), byKind('curry', 'Curry', 'curry'),
    byKind('seafood', 'Sushi and seafood', 'sushi', 'seafood'), byKind('steak', 'Steak', 'steak'), byKind('soul', 'Soul food', 'soul food'), byKind('brunch', 'Brunch', 'brunch'), byKind('hall', 'A market hall', 'market hall'), { id: 'veggie', title: 'Vegetarian friendly', test: (p) => p.kind === 'veggie' || !!p.more?.veggie || !!p.more?.vegan }],
  coffee: [byKind('coffee', 'Coffee', 'coffee'), byKind('bakery', 'A bakery', 'bakery'), byKind('dessert', 'Dessert', 'dessert')],
  drinks: [byKind('bar', 'A bar', 'bar'), byKind('wine', 'Wine', 'wine bar'), byKind('beer', 'A brewery', 'brewery'), byKind('club', 'Dancing', 'club')],
  culture: [byKind('museum', 'Museums', 'museum'), byKind('gallery', 'Galleries', 'gallery'), byKind('center', 'Cultural centers', 'cultural center'), byKind('landmark', 'Landmarks', 'landmark', 'bridge'), byKind('historic', 'Historic sites', 'historic site')],
  outdoors: [byKind('park', 'A park', 'park'), byKind('garden', 'Gardens', 'garden'), byKind('beach', 'The beach', 'beach'), byKind('trail', 'A trail', 'trail'), byKind('walk', 'A city walk', 'walk', 'shopping street'), byKind('ride', 'A bike ride', 'bike ride')],
  shows: [byKind('music', 'Live music', 'music'), byKind('theater', 'Theater and opera', 'theater', 'opera house'), byKind('comedy', 'Comedy', 'comedy'), byKind('cinema', 'A movie', 'cinema')],
  shopping: [byKind('books', 'Books', 'books'), byKind('records', 'Records and instruments', 'records', 'music shop'), byKind('vintage', 'Vintage', 'vintage'), byKind('market', 'Markets', 'market', 'market hall'), byKind('boutique', 'Boutiques and gifts', 'boutique', 'gifts'), byKind('big', 'Department stores', 'department store')],
};
const moodOption = (m: Mood): Option => ({ id: `mood-${m}`, title: MOOD_LABEL[m], test: (p) => moodsOf(p).includes(m) });
const optionOf = (o: Outing, id: string) => KINDS[o].find((x) => x.id === id) ?? (id.startsWith('mood-') ? OUTING[o].moods.filter((m) => `mood-${m}` === id).map(moodOption)[0] : undefined);
const suits = (o: Outing, p: Place) => p.kind !== 'stadium' && (OUTING[o].tags.includes(tagOf(p)) || !!OUTING[o].kinds?.includes(p.kind));
/** What there is to ask for here: nobody should pick sushi in a town without any. */
export function offered(outing: Outing, places: Place[]) {
  const here = places.filter((p) => suits(outing, p)), some = (x: Option) => here.some(x.test);
  const kinds = KINDS[outing].filter(some);
  return { wants: [...kinds, ...OUTING[outing].moods.map(moodOption).filter(some)], nos: kinds.length > 1 ? kinds : [] };
}

/** The prices there are to choose between here. One or none, and there's nothing to ask. */
export const pricesIn = (outing: Outing, places: Place[]) => [...new Set(places.filter((p) => suits(outing, p)).map((p) => p.price))].sort();

/** Budget is the most someone would pay, 0 (free) to 3. Null is any. No areas means anywhere. */
export type Answer = { budget: number | null; areas: string[]; wants: string[]; nos: string[] };
export const LIMITS = { areas: 5, wants: 3, nos: 6, people: 10, rounds: 5, title: 60 };
export const NO_ANSWER: Answer = { budget: null, areas: [], wants: [], nos: [] };
/** Everyone's answers added together, with nobody's name on any of it. `decision_mix` in the database does the same sum. */
export type Mix = { people: number; budget: number | null; areas: Record<string, number>; wants: Record<string, number>; nos: string[] };
export function mixOf(answers: Answer[]): Mix {
  const areas: Mix['areas'] = {}, wants: Mix['wants'] = {}, caps = answers.flatMap((a) => a.budget ?? []);
  for (const a of answers) {
    a.areas.forEach((x) => { areas[x] = (areas[x] ?? 0) + 1; });
    a.wants.forEach((x) => { wants[x] = (wants[x] ?? 0) + 1 / a.wants.length; });
  }
  return { people: answers.length, budget: caps.length ? Math.min(...caps) : null, areas, wants, nos: [...new Set(answers.flatMap((a) => a.nos))].sort() };
}

/** What gave, for telling the group. The first says how things stood before: nothing fit, only a few did, or some wants had no match. "dear" gave nothing: a want was left out because every match costs more than the lowest budget. */
export const GAVE = ['none', 'few', 'some', 'near', 'city', 'price', 'any', 'kind', 'dear'] as const;
export type Gave = (typeof GAVE)[number];
export type Dealt = { ids: string[]; gave: Gave[] };
export const DECK = { size: 12, enough: 8, least: 2, nearKm: 3, wishKm: 6, carry: 4 };
const nameKey = (p: Place) => p.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
type Dealing = {
  places: Place[]; hoods: Hood[]; outing: Outing; mix: Mix; scoreOf: (p: Place) => number; seed: string;
  /** 0 is Sunday. Places closed that day are left out. */ weekday?: number;
  /** Already swiped in an earlier round. */ seen?: string[]; /** The closest of those, worth another look. */ again?: string[];
};
/**
 * The places everyone swipes. Hard no's and closed days always hold. The rest gives way in this order, only as far as it must:
 * the areas chosen (first what's nearby), a price level, the rest of the city, any price, and last the kind of outing.
 */
export function dealPlaces({ places, hoods, outing, mix, scoreOf, seed, weekday, seen = [], again = [] }: Dealing): Dealt {
  const nos = mix.nos.flatMap((x) => optionOf(outing, x) ?? []), wants = Object.entries(mix.wants).flatMap(([id, weight]) => { const o = optionOf(outing, id); return o ? [{ ...o, weight }] : []; });
  const chosen = hoods.filter((h) => mix.areas[h.id]), anywhere = !chosen.length, close = new Set(hoods.filter((h) => chosen.some((c) => km(c, h) <= DECK.nearKm)).map((h) => h.id));
  // One person's wish can pull the group a bit further out, but not to the other end of town.
  const reach = new Set(hoods.filter((h) => chosen.some((c) => km(c, h) <= DECK.wishKm)).map((h) => h.id));
  const skip = new Set(seen.filter((x) => !again.includes(x)));
  type Card = { p: Place; area: 0 | 1 | 2; over: number; kind: 0 | 1 | 2 };
  const cards: Card[] = places.filter((p) => p.kind !== 'stadium' && !skip.has(p.id) && !nos.some((n) => n.test(p)) && (weekday === undefined || !p.closedDays.includes(weekday))).map((p) => ({
    p, area: anywhere || mix.areas[p.hoodId] ? 0 : close.has(p.hoodId) ? 1 : 2, over: mix.budget === null ? 0 : Math.max(0, p.price - mix.budget), kind: suits(outing, p) ? 0 : OUTING[outing].next.includes(tagOf(p)) ? 1 : 2,
  }));
  // Each step lets in everything the one before did, and a little more.
  const STEPS: [area: number, over: number, kind: number][] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [2, 1, 0], [2, 4, 0], [2, 4, 1], [2, 4, 2]];
  const fits = (c: Card, [a, o, k]: (typeof STEPS)[number]) => c.area <= a && c.over <= o && c.kind <= k;
  const strict = cards.filter((c) => fits(c, STEPS[0])), enough = (list: Card[]) => new Set(list.map((c) => nameKey(c.p))).size >= DECK.enough;
  let pool = strict;
  for (const s of STEPS) { pool = cards.filter((c) => fits(c, s)); if (enough(pool)) break; }
  // Someone's wish may exist only a little further off. Look for it there rather than leave them with nothing, but never past the budget.
  const inPool = new Set(pool), unmet = wants.filter((w) => !pool.some((c) => w.test(c.p)));
  for (const w of unmet) {
    const more = cards.filter((c) => !inPool.has(c) && c.over === 0 && c.kind === 0 && (c.area < 2 || reach.has(c.p.hoodId)) && w.test(c.p)), nearest = Math.min(...more.map((c) => c.area));
    more.filter((c) => c.area === nearest).map((c) => ({ c, v: scoreOf(c.p) })).sort((a, b) => b.v - a.v || a.c.p.id.localeCompare(b.c.p.id)).slice(0, 2).forEach(({ c }) => inPool.add(c));
  }
  const worth = new Map([...inPool].map((c) => [c, scoreOf(c.p) * 0.5 + ((mix.areas[c.p.hoodId] ?? 0) / Math.max(1, mix.people)) * 10 - (c.area + c.over + c.kind) * 14 + (again.includes(c.p.id) ? 60 : 0) + hash01(seed + c.p.id) * 4]));
  const total = wants.reduce((n, w) => n + w.weight, 0), got = new Map(wants.map((w) => [w.id, 0])), out: Card[] = [];
  const kinds = new Map<string,number>(), areas = new Map<string,number>(), tags = new Map<string,number>();
  const chains = new Map<string, Card[]>();
  for (const c of inPool) {
    const key = nameKey(c.p);
    if (!chains.has(key)) chains.set(key, []);
    chains.get(key)!.push(c);
  }
  const bump = (map: Map<string,number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  while (out.length < DECK.size && inPool.size) {
    let best: Card | undefined, top = -Infinity;
    for (const c of inPool) {
      let v = worth.get(c)!;
      // Whoever's wants have had the least so far pull hardest, so no one person's taste fills the deck.
      let pull = 0;
      for (const w of wants) if (w.test(c.p)) pull = Math.max(pull, 34 * Math.max(0.15, Math.min(1, ((w.weight / total) * DECK.size * 0.85 - got.get(w.id)!) / 2)) + (got.get(w.id) ? 0 : 20));
      v += pull - 7 * (kinds.get(c.p.kind) ?? 0) - 3 * (areas.get(c.p.hoodId) ?? 0) - (outing === 'any' ? 9 * (tags.get(tagOf(c.p)) ?? 0) : 0);
      if (v > top || (v === top && best && c.p.id < best.p.id)) { top = v; best = c; }
    }
    out.push(best!); inPool.delete(best!);
    wants.forEach((w) => { if (w.test(best!.p)) got.set(w.id, got.get(w.id)! + 1); });
    bump(kinds, best!.p.kind); bump(areas, best!.p.hoodId); bump(tags, tagOf(best!.p));
    for (const c of chains.get(nameKey(best!.p))!) inPool.delete(c); // one of a chain is plenty
  }
  const has = (f: (c: Card) => boolean, g: Gave): Gave[] => (out.some(f) ? [g] : []);
  const gave = [...has((c) => c.area === 1 || (c.area === 2 && reach.has(c.p.hoodId)), 'near'), ...has((c) => c.area === 2 && !reach.has(c.p.hoodId), 'city'), ...has((c) => c.over === 1, 'price'), ...has((c) => c.over > 1, 'any'), ...has((c) => c.kind > 0, 'kind'),
    ...(wants.some((w) => !out.some((c) => w.test(c.p)) && cards.some((c) => c.over > 0 && c.kind === 0 && w.test(c.p))) ? ['dear' as const] : [])];
  return { ids: out.map((c) => c.p.id), gave: gave.length ? [strict.length ? (enough(strict) ? 'some' : 'few') : 'none', ...gave] : [] };
}
const or = (list: string[]) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);
export const joined = (list: string[]) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** "Nothing at $$ or less in Astoria, so we looked a little further." */
export function gaveLine(gave: Gave[], outing: Outing, limits: { budget?: number | null; areas?: string[] }, hoodName: (id: string) => string): string | null {
  const [how, ...rest] = gave, what = rest.filter((x) => x !== 'dear'), dear = rest.includes('dear') ? 'Some of what you asked for costs more than the lowest budget, so we left it out.' : null;
  // A couple from just outside, when there was plenty inside, is nothing to stop anyone for.
  if (!what.length || (how === 'some' && what.every((x) => x === 'near'))) return dear;
  const areas = limits.areas ?? [], where = !areas.length ? '' : areas.length > 2 ? ' in the areas you picked' : ` in ${or(areas.map(hoodName))}`, b = limits.budget, capped = b !== null && b !== undefined;
  const cost = !capped ? '' : b === 0 ? ' for free' : ` at ${'$'.repeat(b)} or less`;
  const start = how === 'none' ? `${OUTING[outing].none}${cost}${where || (cost ? '' : ' here to suit everyone')}` : how === 'some' ? `Not everything you asked for is${where || ' here'}`
    : capped ? `Only a few places${where} are ${b === 0 ? 'free' : `${'$'.repeat(b)} or less`}` : `Only a few places fit${where}`;
  const did: Partial<Record<Gave, string>> = { near: 'looked a little further', city: 'looked across the city', price: 'let a few cost a bit more', any: 'included pricier places', kind: 'added some other kinds of place' };
  const said = what.filter((x) => !(x === 'near' && what.includes('city')) && !(x === 'price' && what.includes('any')));
  return [`${start}, so we ${joined(said.flatMap((x) => did[x] ?? []))}.`, dear].filter(Boolean).join(' ');
}

export type Votes = Record<string, Swipe>;
export type Results = { matches: string[]; almost: string[]; close: string[] };
/** Where a finished round came out. Which places, never whose vote. The same sum as `finish_decision_round` in the database. */
export function tally(deck: string[], votes: Votes[]): Results {
  const n = votes.length, rows = deck.map((id, at) => ({ id, at, likes: votes.filter((v) => v[id] === 'like').length })), ids = (r: typeof rows) => r.map((x) => x.id);
  return {
    matches: n < 2 ? [] : ids(rows.filter((r) => r.likes === n)),
    // With two people, "all but one" would name the one.
    almost: n > 2 ? ids(rows.filter((r) => r.likes === n - 1)) : [],
    close: ids(rows.filter((r) => r.likes < n && r.likes * 2 >= n).sort((a, b) => b.likes - a.likes || a.at - b.at).slice(0, DECK.carry).sort((a, b) => a.at - b.at)),
  };
}
/** "Pick for us": one of the group's favorites. Ties are settled by chance, not by order. */
export function drawOne(options: string[], favorites: string[], roll = Math.random()): string | undefined {
  const n = (id: string) => favorites.filter((x) => x === id).length, most = Math.max(...options.map(n)), top = options.filter((x) => n(x) === most);
  return top[Math.min(top.length - 1, Math.floor(roll * top.length))];
}

/** Whose turn it is, said shortly. Nothing about what anyone chose. */
export type Turn = { name: string | null; me: boolean; state: string; answered: boolean; finished: boolean; picked: boolean };
export type Stage = 'asking' | 'swiping' | 'picking' | 'settled';
export const SOMEONE = 'Someone';
export function turnLine(stage: Stage, people: Turn[], starting: boolean): { mine: boolean; line: string } {
  const todo = { asking: (p: Turn) => !p.answered, swiping: (p: Turn) => !p.finished, picking: (p: Turn) => !p.picked, settled: () => false }[stage];
  const me = people.find((p) => p.me), left = people.filter((p) => !p.me && p.state !== 'out' && todo(p)), names = left.map((p) => p.name ?? SOMEONE);
  if (me && todo(me)) return { mine: true, line: { asking: 'Your turn to say what you’re after', swiping: 'Your turn to swipe', picking: 'Your turn to pick a favorite', settled: '' }[stage] };
  if (stage === 'settled') return { mine: false, line: 'Decided' };
  if (left.length) return { mine: false, line: `Waiting for ${names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : joined(names)}` };
  if (people.filter((p) => p.state !== 'out').length < 2) return { mine: false, line: 'Nobody else is in yet' };
  return starting ? { mine: true, line: stage === 'asking' ? 'Ready to swipe' : 'Ready for you to choose' } : { mine: false, line: stage === 'asking' ? 'Everyone has answered' : 'Everyone has picked' };
}
/** How long to wait before asking the database again: quick while things are moving, slow once they aren't. */
export const pollGap = (idleMs: number) => (idleMs < 60_000 ? 4_000 : idleMs < 5 * 60_000 ? 10_000 : 30_000);

/** What a made-up friend would say: led by their made-up taste, and the same every time. */
export function sampleAnswer(u: { id: string; taste: Record<Category, number> }, outing: Outing, places: Place[], seed: string): Answer {
  const { wants, nos } = offered(outing, places), h = (x: string) => hash01(seed + u.id + x), here = places.filter((p) => suits(outing, p));
  const leans = (o: Option) => { const some: Place[] = []; for (const p of here) { if (o.test(p)) some.push(p); if (some.length === 20) break; } return some.reduce((n, p) => n + u.taste[p.category], 0) / some.length; };
  const ranked = wants.map((o) => ({ o, v: leans(o) + 24 * h(o.id) })).sort((a, b) => b.v - a.v), least = nos.map((o) => ({ o, v: leans(o) })).sort((a, b) => a.v - b.v)[0];
  return { budget: [null, null, 3, 2][Math.floor(h('budget') * 4)], areas: [], wants: ranked.slice(0, 2).map((x) => x.o.id), nos: outing === 'any' && least && least.v <= 25 ? [least.o.id] : [] };
}
export const sampleVote = (u: { id: string; taste: Record<Category, number> }, p: Place, seed: string): Swipe => { const h = hash01(seed + u.id + p.id + 'swipe'), yes = 0.3 + u.taste[p.category] / 200; return h < yes ? 'like' : h < yes + 0.05 ? 'unseen' : 'dislike'; };
export const weekdayOf = (day?: string | null) => { if (!day) return undefined; const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
export const isoDay = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
export function dayLabel(day: string, now = new Date()) {
  const [y, m, d] = day.split('-').map(Number), then = new Date(y, m - 1, d), days = Math.round((then.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : then.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Someone with a seat, as the person looking may see them. No name means one of the two has blocked the other. */
export type Person = Turn & { id: string | null; username: string | null; starter: boolean };
export type Decision = {
  id: string; mode: 'real' | 'sample' | 'pass'; cityId: string; outing: Outing; title: string | null; day: string | null; stage: Stage; round: number;
  myState: 'in' | 'invited'; starting: boolean; /** May move things along: whoever started it, or anyone once it has sat for a day. */ canMove: boolean; code?: string;
  people: Person[]; deck: string[]; dealt: string[]; relaxed: Gave[]; limits: { budget?: number | null; areas?: string[] };
  matches: string[]; almost: string[]; close: string[]; /** How many like each best, once you've picked yours. */ tallies: Record<string, number>; place: string | null;
  mine: { answer: Answer | null; favorite: string | null; votes: Votes };
};
/** One line on the Friends page. */
export type Summary = Pick<Decision, 'id' | 'cityId' | 'outing' | 'title' | 'day' | 'stage' | 'myState' | 'starting' | 'place'> & { at: string | number; by: string | null; people: Turn[] };
