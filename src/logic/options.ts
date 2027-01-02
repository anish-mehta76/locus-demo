import { ARC } from '@/config/arc';
import { CITY_FAME } from '@/config/rules';
import { tagOf, type Tag } from '@/config/tags';
import type { Hood, Place } from '@/types';
import { gameId, runsLate, type Game } from './games';
import { clock, gamesIn, isUnexpected, planDay, strongAreas, type DayOptions, type Plan } from './itinerary';

/** Several different days to choose from, rather than one answer. */
export type Choice = { id: string; title: string; line: string; plan: Plan; /** Goes into the day's options, so later changes keep to it. */ surprise?: boolean };
type Theme = { id: string; title: string; line: string; lift?: Partial<Record<Tag, number>>; fame?: number; surprise?: boolean };
const THEMES: Theme[] = [
  { id: 'best', title: 'Best all-round', line: 'A bit of everything, picked for you.', lift: { cafe: 8, movies: -14 } },
  { id: 'icons', title: 'The big names', line: 'The places everyone comes to see.', fame: 14, lift: { sights: 10, museums: 6 } },
  { id: 'food', title: 'Eat and drink', line: 'Built around meals, with short walks between them.', lift: { eat: 14, cafe: 34, drinks: 30, shopping: 4, museums: -14, movies: -20 } },
  { id: 'air', title: 'Out in the open', line: 'Parks, walks and water, indoors only to eat.', lift: { outdoors: 36, walks: 40, sights: 10, museums: -24, movies: -40, shopping: -12 } },
  { id: 'art', title: 'Art and shows', line: 'Museums and galleries by day, a show at night.', lift: { museums: 34, live: 36, movies: 6, shopping: -10, outdoors: -8 } },
  { id: 'surprise', title: 'Something unexpected', line: 'Bookshops, markets, small galleries: places you might not think to look for.', surprise: true },
];
/** The kinds of day on offer. With one neighborhood allowed but none chosen, each is a different neighborhood instead. */
export type ChoiceInput = { places: Place[]; hoods: Hood[]; scoreOf: (p: Place) => number; options: DayOptions; /** Neighborhoods someone picked themselves. */ picked: string[]; /** Places every day has to include. */ must?: string[] };
/** A stadium is only a stop with a ticket in hand, so days don't suggest one. Anyone can still add it. */
const needsTicket = (p: Place) => p.kind === 'stadium';
export function choiceMakers(i: ChoiceInput, seed = 0): ((earlier: Choice[]) => Choice | null)[] {
  const { options: o } = i, city = o.scope === 'city', scores = new Map<Place, number>();
  // Every day is built around these, so they don't count as repeats of each other.
  const fixed = new Set([...(i.must ?? []), ...gamesIn(i.places, o).map(g => g.venue)]);
  // Community and preference scores are identical across a day's themes.
  const base = (p: Place) => {
    if (!scores.has(p)) scores.set(p, i.scoreOf(p) + (city ? CITY_FAME[p.fame] : 0));
    return scores.get(p)!;
  };
  const make = (th: Theme, hoods: Hood[], title: string) => (earlier: Choice[]): Choice | null => {
    const used = new Map<string, number>();
    earlier.forEach((c) => c.plan.stops.forEach((s) => used.set(s.placeId, (used.get(s.placeId) ?? 0) + 1)));
    const ids = new Set(hoods.map((h) => h.id));
    const plan = planDay({ hoods, places: i.places.filter((p) => ids.has(p.hoodId) && (!needsTicket(p) || i.must?.includes(p.id) || !!o.games?.[p.id])), options: th.surprise ? { ...o, surprise: true } : o, mustInclude: i.must, tasteOf: base, scoreOf: (p) => base(p) + (th.lift?.[tagOf(p)] ?? 0) + (th.fame ?? 0) * p.fame - (fixed.has(p.id) ? 0 : (used.get(p.id) ?? 0) * 30) });
    if (plan && i.must?.some((m) => !plan.stops.some((s) => s.placeId === m))) return null;
    if (plan && th.surprise && plan.stops.filter((s) => isUnexpected(i.places.find((p) => p.id === s.placeId)!)).length < ARC.minSurprises) return null;
    // A near copy of a day already on the list is not a choice.
    if (!plan || earlier.some((c) => plan.stops.filter((s) => !fixed.has(s.placeId) && c.plan.stops.some((x) => x.placeId === s.placeId)).length > plan.stops.length * 0.6)) return null;
    return { id: `${th.id}-${hoods.length === 1 ? hoods[0].id : 'all'}`, title, line: th.line, plan, ...(th.surprise && { surprise: true }) };
  };
  if (o.scope === 'one' && i.picked.length !== 1 && !fixed.size) {
    const pool = i.picked.length ? i.hoods.filter((h) => i.picked.includes(h.id)) : i.hoods;
    return strongAreas(i.places, pool, base, seed + 8).slice(seed).map((h) => make({ ...THEMES[0], line: `All in ${h.name}, mostly on foot.` }, [h], `A day in ${h.name}`));
  }
  // Small cities have few places anyone has heard of. Promising the big names there would be a letdown.
  const known = i.places.filter((p) => p.fame > 1).length >= 6, themes = known ? THEMES : THEMES.filter((t) => !t.fame);
  return themes.map((t) => make(t, i.hoods, t.title));
}
/** Someone new to a big city wants to see it. Someone who lives nearby is out for one part of it. */
export function defaultScope(kmFromHome: number, hoodCount: number): NonNullable<DayOptions['scope']> {
  return kmFromHome < 70 ? 'near' : hoodCount < 4 ? 'near' : 'city';
}

const weekday = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const late = (g: Game, o: DayOptions) => runsLate(g, o) ? `, past your ${clock(o.end)} finish` : '';
/** A game, concert or show as a card to swipe. It has its own id, because one arena can have two games in a day. */
export const gameCard = (g: Game, venue: Place, o: DayOptions): Place => ({
  ...venue, id: gameId(g), name: g.name, ...(!g.show ? { category: 'landmarks', kind: 'stadium' } : { category: 'stage', kind: g.show === 'concert' ? 'music' : 'theater' }), minutes: g.minutes,
  more: { about: `${clock(g.start)} at ${venue.name.replace(/\./g, '')}, ${weekday(g.date)}. Ends around ${clock(g.start + g.minutes)}${late(g, o)}. Times are local. Tickets are separate, so check them first.` },
});
/** What to say before the swiping starts, so nobody has to find out that games are in there. */
export function gamesAhead(games: Game[], failed: boolean, /** Concerts and shows are switched on. */ shows = false) {
  const [first] = games;
  if (!first) return failed ? (shows ? 'Some schedules didn’t load, so a game or show could be missing.' : 'Some game schedules didn’t load, so a game could be missing.') : '';
  return games.length === 1 ? `${first.name} is on that day at ${clock(first.start)}. Start swiping to add it.` : `${games.length} ${!games.some(g => g.show) ? 'games' : games.every(g => g.show) ? 'shows' : 'games and shows'} are on that day, including ${first.name} at ${clock(first.start)}. Start swiping to add one.`;
}
/** What saying yes to a game did to the days on offer: a later finish, or no room for it. */
export function gameNotes(liked: Game[], plans: Plan[], done: boolean, o: DayOptions): string[] {
  return liked.flatMap(g => {
    const has = plans.filter(p => p.stops.some(s => s.game?.instant === g.instant && s.placeId === g.venue)).length;
    if (has) return runsLate(g, o) ? [`${g.name} ends around ${clock(g.start + g.minutes)}${late(g, o)}.`] : [];
    return done && plans.length ? [`We couldn’t fit ${g.name} at ${clock(g.start)} into these days.`] : [];
  });
}
