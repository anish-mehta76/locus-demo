import type { Category, Place } from '@/types';
import { moodsOf, tagOf, type Tag } from './tags';

/** At most this many going at once, so each one stays a plan and not a chore. */
export const MOST_ACTIVE = 5;
/** What "rated highly" means for a friend's score. */
export const FRIEND_LOVED = 8;

/** Kinds someone can go looking for the best of. All of a choice's kinds share a category, since only those are ranked against each other. */
export type BestOf = { key: string; many: string; category: Category; kinds: string[] };
export const BEST_OF: BestOf[] = [
  { key: 'coffee', many: 'coffee shops', category: 'food', kinds: ['coffee'] }, { key: 'pizza', many: 'pizza places', category: 'food', kinds: ['pizza'] },
  { key: 'tacos', many: 'taco places', category: 'food', kinds: ['tacos'] }, { key: 'bakeries', many: 'bakeries', category: 'food', kinds: ['bakery'] },
  { key: 'bars', many: 'bars', category: 'drinks', kinds: ['bar', 'wine bar', 'brewery'] }, { key: 'museums', many: 'museums', category: 'museums', kinds: ['museum'] },
  { key: 'galleries', many: 'galleries', category: 'museums', kinds: ['gallery'] }, { key: 'parks', many: 'parks and gardens', category: 'parks', kinds: ['park', 'garden'] },
  { key: 'landmarks', many: 'landmarks', category: 'landmarks', kinds: ['landmark', 'bridge', 'historic site'] }, { key: 'walks', many: 'walks', category: 'walks', kinds: ['walk'] },
  { key: 'music', many: 'music venues', category: 'stage', kinds: ['music'] }, { key: 'theaters', many: 'theaters', category: 'stage', kinds: ['theater', 'opera house'] },
  { key: 'cinemas', many: 'movie theaters', category: 'movies', kinds: ['cinema'] }, { key: 'books', many: 'bookstores', category: 'shopping', kinds: ['books'] },
  { key: 'vintage', many: 'vintage shops', category: 'shopping', kinds: ['vintage'] }, { key: 'markets', many: 'markets', category: 'shopping', kinds: ['market'] },
];

/**
 * A challenge. `title` and `what` get the name of the choice, if it has one. `what` finishes "A challenge for you:".
 * The saved id is `id`, or `id:choice`, as in "best:coffee" or "area:new-york-ny:astoria". Never rename one: people have them saved.
 */
export type Def = {
  id: string; goal: number; /** Its color. */ tag: Tag; title: (name: string) => string; what: (name: string) => string;
  choice?: 'best' | 'area' | 'borough';
  /** Which places count. Any, if left out. */ fits?: (p: Place) => boolean;
  /** Only different answers count, such as different cuisines. Otherwise, different places. */ each?: (p: Place) => string[];
  /** ...and only answers they'd never had before taking it on. */ fresh?: boolean;
  /** Everything has to share this, such as one neighborhood. */ together?: (p: Place) => string;
  /** Counts once it's ranked too. */ ranked?: boolean;
  /** Only going back to somewhere they loved. */ back?: boolean;
  /** Only places friends rated highly or saved. */ picks?: boolean;
};
export const CHALLENGES: Def[] = [
  { id: 'kinds', goal: 5, tag: 'sights', title: () => 'Five new kinds of place', what: () => 'go to five kinds of place you’ve never been to before', each: (p) => [p.kind], fresh: true },
  { id: 'cuisines', goal: 5, tag: 'eat', title: () => 'Five cuisines', what: () => 'eat your way through five different cuisines', fits: (p) => tagOf(p) === 'eat', each: (p) => (p.more?.cuisine?.length ? p.more.cuisine : [p.kind]) },
  { id: 'borough', goal: 10, tag: 'fun', choice: 'borough', title: (n) => `Ten places in ${n}`, what: (n) => `go to ten places in ${n}, of any kind` },
  { id: 'area', goal: 10, tag: 'outdoors', choice: 'area', title: (n) => `Ten places in ${n}`, what: (n) => `go to ten places in ${n}, of any kind` },
  { id: 'best', goal: 4, tag: 'cafe', choice: 'best', title: (n) => `The best of four ${n}`, what: (n) => `go to four ${n} and rank them`, ranked: true },
  { id: 'friends', goal: 3, tag: 'drinks', title: () => 'Three from friends', what: () => 'go to three places your friends rated highly or want to go to', picks: true },
  { id: 'crawl', goal: 4, tag: 'walks', title: () => 'Neighborhood crawl', what: () => 'do four different kinds of outing in one neighborhood', each: (p) => [tagOf(p)], together: (p) => p.hoodId },
  { id: 'museums', goal: 3, tag: 'museums', title: () => 'Three museums', what: () => 'go to three museums or galleries', fits: (p) => tagOf(p) === 'museums' },
  { id: 'walks', goal: 3, tag: 'walks', title: () => 'Three walks or rides', what: () => 'take three walks, trails or bike rides', fits: (p) => tagOf(p) === 'walks' || p.kind === 'trail' },
  { id: 'show', goal: 1, tag: 'live', title: () => 'See a show', what: () => 'see something live: music, theater or comedy', fits: (p) => tagOf(p) === 'live' },
  { id: 'rain', goal: 3, tag: 'aquarium', title: () => 'Rainy day trio', what: () => 'go to three different kinds of place that are good in the rain', fits: (p) => moodsOf(p).includes('rain'), each: (p) => [p.kind] },
  { id: 'free', goal: 5, tag: 'zoo', title: () => 'Five for free', what: () => 'go to five places that are usually free', fits: (p) => p.price === 0 && p.category !== 'shopping' },
  { id: 'again', goal: 1, tag: 'fun', title: () => 'Go back', what: () => 'go back to a place you loved', back: true },
  { id: 'fresh', goal: 1, tag: 'shopping', title: () => 'Somewhere new', what: () => 'go somewhere in a neighborhood you’ve never been to', each: (p) => [p.hoodId], fresh: true },
];
