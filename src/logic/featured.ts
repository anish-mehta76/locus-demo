import { tagOf, type Tag } from '@/config/tags';
import type { Category, Hood, Place } from '@/types';
import { km } from './geo';

/**
 * Lists made from the map itself. All we know about how known a place is comes from `fame`, so that's all a title may claim:
 * "best-known" is everything at the top level of fame, and where nothing is famous the list is simply what's closest.
 */
type Group = { key: string; many: string; tag: Tag; /** For the picture. */ art: Category; kind: string; fits: (p: Place) => boolean };
const of = (...kinds: string[]) => (p: Place) => kinds.includes(p.kind), tagged = (t: Tag) => (p: Place) => tagOf(p) === t;
const GROUPS: Group[] = [
  { key: 'museums', art: 'museums', many: 'museums', tag: 'museums', kind: 'museum', fits: of('museum') },
  { key: 'parks', art: 'parks', many: 'parks and gardens', tag: 'outdoors', kind: 'park', fits: of('park', 'garden') },
  { key: 'coffee', art: 'food', many: 'coffee shops', tag: 'cafe', kind: 'coffee', fits: of('coffee') },
  { key: 'sights', art: 'landmarks', many: 'sights', tag: 'sights', kind: 'landmark', fits: tagged('sights') },
  { key: 'eat', art: 'food', many: 'places to eat', tag: 'eat', kind: 'noodles', fits: tagged('eat') },
  { key: 'walks', art: 'walks', many: 'walks and rides', tag: 'walks', kind: 'walk', fits: tagged('walks') },
  { key: 'live', art: 'stage', many: 'music and theater', tag: 'live', kind: 'theater', fits: tagged('live') },
  { key: 'sweets', art: 'food', many: 'bakeries and sweets', tag: 'cafe', kind: 'dessert', fits: of('bakery', 'dessert') },
  { key: 'drinks', art: 'drinks', many: 'bars', tag: 'drinks', kind: 'bar', fits: of('bar', 'wine bar', 'brewery') },
  { key: 'shops', art: 'shopping', many: 'shops', tag: 'shopping', kind: 'boutique', fits: tagged('shopping') },
];
export type Featured = { key: string; title: string; /** How it was made. */ line: string; tag: Tag; art: Category; kind: string; places: Place[] };
const FEW = 5, NEAR = 12, MOST = 24;
/** `where` finishes a title: "in New York". */
export function featured(places: Place[], home: Pick<Hood, 'lat' | 'lng' | 'name'>, where: string): Featured[] {
  return GROUPS.flatMap(({ key, many, tag, art, kind, fits }): Featured[] => {
    const pool = places.filter(fits), out = (title: string, line: string, list: Place[]) => [{ key, title, line, tag, art, kind, places: list }];
    const near = (list: Place[]) => { const d = new Map(list.map((p) => [p.id, km(home, p)])); return [...list].sort((a, b) => d.get(a.id)! - d.get(b.id)!); };
    const level = ([3, 2, 1] as const).find((f) => pool.filter((p) => p.fame >= f).length >= FEW), known = level ? pool.filter((p) => p.fame >= level) : [];
    if (known.length && known.length <= MOST) return out(`Best-known ${many} ${where}`, 'The most famous ones on our map.', (home.lat ? near(known) : known).sort((a, b) => b.fame - a.fame));
    if (!home.lat) return [];
    if (known.length) return out(`Well-known ${many} near ${home.name}`, `The famous ones closest to ${home.name}.`, near(known).slice(0, NEAR));
    return pool.length >= FEW ? out(`${many[0].toUpperCase()}${many.slice(1)} near ${home.name}`, `The ones on our map closest to ${home.name}.`, near(pool).slice(0, NEAR)) : [];
  });
}
export const beenOn = (l: Pick<Featured, 'places'>, been: ReadonlySet<string>) => l.places.filter((p) => been.has(p.id)).length;
