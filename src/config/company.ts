import type { Company, Place } from '@/types';
import { tagOf, type Tag } from './tags';

/** What changes with who a day is for. `lifts` are points on a 0-100 place score; a kind's own number replaces its tag's. */
type Rule = { title: string; line: string; good: string; tags: Partial<Record<Tag, number>>; kinds: Record<string, number> };
export const COMPANY: Record<Company, Rule> = {
  solo: {
    title: 'Just me', line: 'Good places to be on your own, at your own speed.', good: 'Easy to enjoy on your own',
    tags: { cafe: 7, museums: 8, walks: 6, drinks: -5, fun: -10 },
    kinds: { books: 11, records: 9, gallery: 9, noodles: 7, sushi: 5, sandwich: 5, club: -14, brewery: -8, 'wine bar': -3 },
  },
  date: {
    title: 'A date', line: 'Room to talk, and somewhere good to end up.', good: 'A good one for a date',
    tags: { live: 9, drinks: 5, museums: 3, walks: 4, fun: -6, zoo: -4 },
    kinds: { 'wine bar': 14, garden: 11, sushi: 8, dinner: 7, seafood: 6, gallery: 8, dessert: 6, books: 5, club: -8, burger: -6, sandwich: -8, 'department store': -10, stadium: -8 },
  },
  group: {
    title: 'A group', line: 'Big tables and things everyone can join in on.', good: 'Works well for a group',
    tags: { outdoors: 6, fun: 9, drinks: 5, museums: -4, movies: -6 },
    kinds: { 'market hall': 14, brewery: 13, dumplings: 11, pizza: 9, noodles: 6, tacos: 7, beach: 9, gallery: -8, sushi: -5, 'wine bar': -5, books: -8, records: -6 },
  },
  easy: {
    title: 'Take it easy', line: 'Fewer stops, longer sits, nothing to rush for.', good: 'An easy one to linger at',
    tags: { cafe: 11, outdoors: 9, shopping: 2, fun: -10, live: -3, museums: -3 },
    kinds: { brunch: 10, books: 10, garden: 12, gallery: 4, club: -16, trail: -4, 'bike ride': -5, 'department store': -8 },
  },
};
export function companyLift(p: Pick<Place, 'kind'>, company?: Company) {
  if (!company) return 0;
  const r = COMPANY[company];
  return r.kinds[p.kind] ?? r.tags[tagOf(p)] ?? 0;
}
