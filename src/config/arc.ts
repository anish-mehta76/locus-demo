import type { Company } from '@/types';
/**
 * The shape of a good day: somewhere comfortable first and something to remember it by at the end. Somewhere you wouldn't
 * have picked yourself is a kind of day people ask for, never part of a standard one. Points are on the planner's scale, where a minute of travel costs 1.6, so shape wins close calls
 * and never sends anyone across town.
 */
export const ARC = {
  /** Only a day that starts by then gets a morning opening, and only a stop reached by then is one. */
  morningStart: 11 * 60, morningStop: 12 * 60,
  open: 40, explore: 24, finish: 24,
  /** In a day of the unexpected: what each such place gains, and what a place loses per step of fame. */
  surprise: 30, known: 16, /** Fewer than this and it isn't that kind of day. */ minSurprises: 2,
  /** The last stop has to run into the evening to count as an ending. */
  eveningFrom: 18 * 60 + 30,
  /** Shorter than this and there is no middle to speak of. */
  minStops: 3,
};
export const COMFORTABLE = new Set(['coffee', 'bakery']);
/** Kinds of place people rarely plan a trip around, and are glad they found. Only the ones that aren't famous count. */
export const UNEXPECTED = new Set(['books', 'records', 'gallery', 'garden', 'vintage', 'market', 'market hall', 'cultural center', 'historic site', 'boutique', 'gifts']);
/** Endings, besides dinner. */
export const MEMORABLE = new Set(['bar', 'wine bar', 'brewery', 'club', 'music', 'theater', 'comedy', 'opera house', 'walk', 'garden', 'bridge', 'beach', 'landmark']);
/** How full the day is: minutes of day per stop, and breathing room left after each one. */
export const PACE: Record<Company, { minutesPerStop: number; linger: number }> = {
  solo: { minutesPerStop: 95, linger: 0 },
  date: { minutesPerStop: 115, linger: 5 },
  group: { minutesPerStop: 115, linger: 10 },
  easy: { minutesPerStop: 135, linger: 20 },
};
