import { MOODS, moodsOf, TAG, TAGS, tagOf, type Mood, type Tag } from '@/config/tags';
import { CATEGORIES, CATEGORY_LABEL, type Category, type Collection, type Place } from '@/types';
import { plain } from './find';
import { ordered, rankedAs, type Ranking } from './ranking';

/** Lists people make themselves, of any kinds of place mixed together. Every change returns a new list, and one that can't be made returns the same list. */
export const LIMITS = { title: 60, note: 280, line: 140, lists: 100, places: 200 } as const;
export type ListKind = 'own' | 'been' | 'want' | 'top';
/** A list the app keeps by itself looks the same as one someone made, but can't be edited. */
export type Shown = Collection & { kind: ListKind };

const cut = (s: string, n: number) => [...s].slice(0, n).join('').trim();
export const newList = (o: { title: string; note?: string; ranked?: boolean; placeIds?: string[] }, now = Date.now(), salt = Math.random()): Collection =>
  ({ id: `l${now.toString(36)}${Math.floor(salt * 36 ** 4).toString(36)}`, title: cut(o.title, LIMITS.title), ...(cut(o.note ?? '', LIMITS.note) && { note: cut(o.note!, LIMITS.note) }), placeIds: [...new Set(o.placeIds ?? [])].slice(0, LIMITS.places), ranked: !!o.ranked, notes: {}, at: now });
/** A blank title keeps the old one, so a list always has a name. */
export const retitle = (l: Collection, title: string): Collection => ({ ...l, title: cut(title, LIMITS.title) || l.title });
export function renote(l: Collection, note: string): Collection { const next = { ...l, note: cut(note, LIMITS.note) || undefined }; if (!next.note) delete next.note; return next; }
/** A line about one place on the list. */
export function setLine(l: Collection, id: string, line: string): Collection {
  if (!l.placeIds.includes(id)) return l;
  const notes = { ...l.notes }, text = cut(line, LIMITS.line);
  if (text) notes[id] = text; else delete notes[id];
  return { ...l, notes };
}
export const isFull = (l: Pick<Collection, 'placeIds'>) => l.placeIds.length >= LIMITS.places;
export const add = (l: Collection, id: string): Collection => (l.placeIds.includes(id) || isFull(l) ? l : { ...l, placeIds: [...l.placeIds, id] });
export function drop(l: Collection, id: string): Collection { const notes = { ...l.notes }; delete notes[id]; return { ...l, placeIds: l.placeIds.filter((x) => x !== id), notes }; }
export type Dropped = { id: string; at: number; line?: string };
export const droppedFrom = (l: Collection, id: string): Dropped => ({ id, at: l.placeIds.indexOf(id), line: l.notes[id] });
/** Undo: back where it was, with its line. */
export function putBack(l: Collection, d: Dropped): Collection {
  if (l.placeIds.includes(d.id) || isFull(l)) return l;
  const placeIds = [...l.placeIds]; placeIds.splice(Math.max(0, d.at), 0, d.id);
  return { ...l, placeIds, notes: d.line ? { ...l.notes, [d.id]: d.line } : l.notes };
}
/** One spot up (-1) or down (1). Stays put at either end. */
export function move(l: Collection, id: string, by: -1 | 1): Collection {
  const i = l.placeIds.indexOf(id), to = i + by;
  if (i < 0 || to < 0 || to >= l.placeIds.length) return l;
  const placeIds = [...l.placeIds]; placeIds[i] = placeIds[to]; placeIds[to] = id;
  return { ...l, placeIds };
}
export const newestFirst = (lists: Collection[]) => [...lists].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));

/** Ids no list someone makes can have, since those start with "l". */
export const AUTO = 'auto-', BEEN = 'auto-been', WANT = 'auto-want', TOP_FROM = 3;
export type Kept = { checkins: string[]; wants: string[]; ranking: Ranking; when: Record<string, number>; visits: Record<string, number[]> };
const TOP: Record<Category, string> = { ...CATEGORY_LABEL, movies: 'Movie theaters' };
const auto = (id: string, title: string, kind: ListKind, placeIds: string[]): Shown => ({ id, title, kind, placeIds, ranked: kind === 'top', notes: {}, at: 0 });
/**
 * Been, Want to go, and a top list for each category with enough ranked. Where a category mixes sorts of place, each sort
 * with enough gets its own too: coffee apart from restaurants. Order only means something within a category, so none cross over.
 * Places they wouldn't go back to are left out of a top list.
 */
export function autoLists(d: Kept, find: (id: string) => Place | undefined): Shown[] {
  const last = (id: string) => Math.max(d.when[id] ?? 0, ...(d.visits[id] ?? [])), out = [auto(BEEN, 'Been', 'been', [...d.checkins].sort((a, b) => last(b) - last(a))), auto(WANT, 'Want to go', 'want', d.wants)];
  const liked = ordered({ ...d.ranking, no: [] }).flatMap((id) => find(id) ?? []);
  for (const c of CATEGORIES) {
    const all = liked.filter((p) => rankedAs(p) === c), ids = (ps: Place[]) => ps.map((p) => p.id);
    if (all.length < TOP_FROM) continue;
    out.push(auto(`${AUTO}top-${c}`, `Top ${TOP[c].toLowerCase()}`, 'top', ids(all)));
    for (const t of TAGS) {
      const some = all.filter((p) => tagOf(p) === t);
      if (some.length >= TOP_FROM && some.length < all.length) out.push(auto(`${AUTO}top-${c}-${t}`, `Top ${TAG[t].many.toLowerCase()}`, 'top', ids(some)));
    }
  }
  return out;
}

/** Ideas to start from. What fits each one is worked out from its words, the same as for a title someone types. */
export const IDEAS: { title: string; ranked: boolean }[] = [
  { title: 'Best date nights', ranked: true }, { title: 'Hidden gems', ranked: false }, { title: 'Places to take my parents', ranked: false }, { title: 'Best study cafés', ranked: true },
  { title: 'Weekend walks', ranked: false }, { title: 'Rainy day museums', ranked: false }, { title: 'Favorite parks', ranked: true }, { title: 'Live music and shows', ranked: false },
];
type Rule = [words: RegExp, fits: (p: Place) => boolean];
const mood = (m: Mood) => (p: Place) => moodsOf(p).includes(m), tag = (...t: Tag[]) => (p: Place) => t.includes(tagOf(p)), kind = (...k: string[]) => (p: Place) => k.includes(p.kind);
const MOOD_WORDS: Record<Mood, RegExp> = { date: /\b(dates?|romantic|anniversary)\b/, kids: /\b(kids?|child(ren)?|family|toddlers?)\b/, rain: /\b(rainy?|indoors?)\b/, group: /\b(groups?|friends|party|birthdays?)\b/, late: /\b(late|midnight)\b/, outside: /\b(patios?|terraces?|rooftops?|outdoor seating)\b/, free: /\bfree\b/ };
const RULES: Rule[] = [
  ...MOODS.map((m): Rule => [MOOD_WORDS[m], mood(m)]),
  [/\b(gems?|hidden|secrets?|underrated)\b/, (p) => p.fame === 0],
  [/\b(parents|mom|dad|grandparents|grandma|grandpa|in laws)\b/, (p) => ['museums', 'sights', 'aquarium'].includes(tagOf(p)) || ['garden', 'park', 'theater', 'opera house', 'dinner', 'brunch', 'seafood', 'walk'].includes(p.kind)],
  [/\b(study|studying|work|working|laptop|reading)\b/, kind('coffee', 'books')],
  [/\b(coffee|cafes?|espresso)\b/, kind('coffee', 'bakery')], [/\b(sweets?|desserts?|bakery|bakeries|ice cream)\b/, kind('dessert', 'bakery')],
  [/\b(walks?|strolls?|hikes?|bike|rides?)\b/, (p) => tagOf(p) === 'walks' || p.kind === 'trail'], [/\b(parks?|nature|beach(es)?|picnics?|gardens?|outdoors)\b/, tag('outdoors')],
  [/\b(museums?|art|galler(y|ies))\b/, tag('museums')], [/\b(sights?|landmarks?|views?|history|historic)\b/, tag('sights')], [/\b(music|shows?|theaters?|concerts?|comedy|jazz)\b/, tag('live')], [/\b(movies?|films?|cinemas?)\b/, tag('movies')],
  [/\b(shops?|shopping|gifts?|vintage|books?|bookstores?|records?)\b/, tag('shopping')], [/\b(bars?|drinks?|cocktails?|wine|beers?)\b/, tag('drinks')], [/\b(food|eats?|dinners?|lunch|brunch|restaurants?|pizza|tacos?|noodles?|sushi|burgers?)\b/, tag('eat')],
];
export type Liked = Pick<Kept, 'checkins' | 'ranking' | 'visits'> & { favorites: string[]; least: string[] };
/** Been to and liked: loved, a favorite, or somewhere they've gone back to. */
export function likedPlaces(d: Liked): string[] {
  const been = new Set([...d.checkins, ...ordered(d.ranking)]), not = new Set([...d.ranking.no, ...d.ranking.fine, ...d.least]);
  return [...new Set([...d.ranking.great, ...d.favorites, ...d.checkins.filter((id) => (d.visits[id]?.length ?? 0) > 1)])].filter((id) => been.has(id) && !not.has(id));
}
/**
 * Their own places that suit a list, to offer one at a time. Nothing here is ever added without a yes.
 * "Rainy day museums" wants both words to fit. If nothing suits every word, places that suit any of them do.
 * `sure` is off when the title says nothing we understand, and then it's simply what they've liked.
 */
export function suggest(l: Pick<Collection, 'title' | 'placeIds'>, d: Liked, find: (id: string) => Place | undefined): { places: Place[]; sure: boolean } {
  const words = plain(l.title), rules = RULES.filter(([w]) => w.test(words)).map(([, fits]) => fits), liked = likedPlaces(d).filter((id) => !l.placeIds.includes(id)).flatMap((id) => find(id) ?? []);
  if (!rules.length) return { places: liked, sure: false };
  const all = liked.filter((p) => rules.every((fits) => fits(p)));
  return { places: all.length ? all : liked.filter((p) => rules.some((fits) => fits(p))), sure: true };
}

/** How many places go in a message before it's too long to read. */
export const SHARED = 50;
/** The list as a message anyone can read, without the app. */
export function listText(l: Collection, find: (id: string) => Place | undefined, describe: (p: Place) => string): string {
  const all = l.placeIds.flatMap((id) => find(id) ?? []), rows = all.slice(0, SHARED).map((p, i) => `${l.ranked ? `${i + 1}.` : '•'} ${p.name} (${describe(p)})${l.notes[p.id] ? `\n   ${l.notes[p.id]}` : ''}`);
  return [l.title, l.note, '', ...rows, all.length > SHARED && `And ${all.length - SHARED} more.`].filter((x) => x !== undefined && x !== false).join('\n');
}
