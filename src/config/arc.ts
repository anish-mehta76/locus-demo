import type { Company } from '@/types';
/**
 * The shape of a good day: somewhere comfortable first and something to remember it by at the end. Somewhere you wouldn't
 * have picked yourself is a kind of day people ask for, never part of a standard one. Points are on the planner's scale, where a minute of travel costs 1.6, so shape wins close calls
 * and never sends anyone across town.
 */
export const ARC = {
  /** Only a day that starts by then gets a morning opening, and only a stop reached by then is one. */
  morningStart: 11 * 60, morningStop: 12 * 60,
  open: 50, explore: 24, finish: 24,
  /** In a day of the unexpected: what each such place gains, and what a place loses per step of fame. */
  surprise: 30, known: 16, /** Fewer than this and it isn't that kind of day. */ minSurprises: 2,
  /** The last stop has to run into the evening to count as an ending. */
  eveningFrom: 18 * 60 + 30,
  /** Shorter than this and there is no middle to speak of. */
  minStops: 3,
};
/** What comes after dinner. Points are on the same scale as ARC. */
export const EVENING = {
  /** Only a day that runs at least this late has an evening. A stop from `from` on is part of it. */
  endsBy: 20 * 60 + 30, from: 18 * 60, /** When a show might start. */ shows: 19 * 60,
  /** Dinner aims for this on a long day, sooner if that wouldn't leave `afterDinner` from when it starts. Each minute sooner costs `earlyDinner`. */
  dinner: 19 * 60, afterDinner: 210, earlyDinner: 1.5,
  /** Stops after dinner, and how many of them can go past the usual number for the day. */
  most: 2, extra: 1,
  /** What each sort of evening gains. */
  fit: { show: 34, drinks: 28, sweet: 20, sight: 20, movie: 10 },
  /** For hours someone wrote down, over our guesses. */ listed: 8,
  /** What a park at night loses, and a drink or a movie in the afternoon that would have made a good evening. */ odd: 80, early: 25,
};
export const COMFORTABLE = new Set(['coffee', 'bakery']);
/** Kinds of place people rarely plan a trip around, and are glad they found. Only the ones that aren't famous count. */
export const UNEXPECTED = new Set(['books', 'records', 'gallery', 'garden', 'vintage', 'market', 'market hall', 'cultural center', 'historic site', 'boutique', 'gifts']);
/** Endings, besides dinner. */
export const MEMORABLE = new Set(['bar', 'wine bar', 'brewery', 'club', 'music', 'theater', 'comedy', 'opera house', 'walk', 'garden', 'bridge', 'beach', 'landmark', 'dessert']);
/** How full the day is: minutes of day per stop, and breathing room left after each one. */
export const PACE: Record<Company, { minutesPerStop: number; linger: number }> = {
  solo: { minutesPerStop: 80, linger: 5 },
  date: { minutesPerStop: 100, linger: 10 },
  group: { minutesPerStop: 100, linger: 10 },
  easy: { minutesPerStop: 115, linger: 20 },
};
