import { CITIES } from '@/data';
import { slug } from '@/data/hash';
import { STATE_NAMES } from '@/data/state-names';
import zones from '@/data/zones.json';
import type { Place, Swipe } from '@/types';
import { km } from './geo';

export const leagues = {
  'baseball/mlb': 195, 'basketball/nba': 165, 'basketball/wnba': 135, 'football/nfl': 210,
  'hockey/nhl': 180, 'soccer/usa.1': 135, 'football/college-football': 225, 'basketball/mens-college-basketball': 150,
};
type League = keyof typeof leagues;
type Window = { start: number; end: number; weekday: number; date?: string };
export type Game = { tour?: boolean; /** Missing on tours and on days saved before this was kept. */ league?: string; name: string; venue: string; date: string; start: number; minutes: number; instant: number };
type GameRow = {
  name?: string; competitions?: {
    date?: string; timeValid?: boolean; status?: { type?: { name?: string; detail?: string } };
    venue?: { fullName?: string; address?: { city?: string; state?: string; country?: string } };
  }[];
};
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const codes = Object.fromEntries(Object.entries(STATE_NAMES).map(([code, name]) => [normalize(name), code]));
/** Names the schedule uses for a venue our map calls something else. */
const ALIASES: Record<string, string> = {
  'SAP Center at San Jose': 'HP Pavilion', 'Alumni Stadium (Chestnut Hill, MA)': 'Alumni Stadium',
  'Tiger Stadium (LA)': 'LSU Tiger Stadium', 'Food City Center': 'Thompson-Boling Arena at Food City Center', 'Schollmaier Arena': 'Ed & Rae Schollmaier Arena',
  'Kinnick Stadium': 'University of Iowa - Kinnick Stadium', 'Kenan Stadium': 'Kenan Memorial Stadium', 'Doak Campbell Stadium': 'Doak S. Campbell Stadium',
};
/** Venues whose address in the schedule doesn't say where they are. */
const PLACED: Record<string, { city: string; state: string }> = { 'Toyota Stadium|Toyota Stadium': { city: 'Frisco', state: 'TX' } };
/** Some arenas are on our map as music venues. */
export const canHost = (p: Place) => p.kind === 'stadium' || p.kind === 'music';
const TOWN_KM = 40;
/** The schedule writes a state as "MA", as "Massachusetts", or only after the city: "Atlanta, Georgia". */
export function whereIs(v: { fullName?: string; address?: { city?: string; state?: string } }) {
  const a = v.address ?? {}, fixed = PLACED[v.fullName + '|' + a.city];
  if (fixed) return fixed;
  const cut = a.state ? -1 : (a.city ?? '').lastIndexOf(','), said = a.state ?? (cut < 0 ? '' : a.city!.slice(cut + 1).trim());
  return { city: cut < 0 ? a.city ?? '' : a.city!.slice(0, cut).trim(), state: STATE_NAMES[said] ? said : codes[normalize(said)] };
}
const town = (s: string) => slug(s.replace(/^St\.? /i, 'Saint '));
/** Every state has a Memorial Stadium, so a shared name only counts in the right town. */
function rightTown(p: Place, at: { city: string; state?: string }, unsure: boolean) {
  const known = CITIES.filter(c => c.state === at.state && town(c.name) === town(at.city));
  if (known.length) return known.some(c => km(c, p) <= TOWN_KM);
  return !unsure || p.hoodId.split(':')[1] === town(at.city);
}
function venueFor(name: string, at: { city: string; state?: string }, venues: Place[], college: boolean) {
  const alias = ALIASES[name], key = normalize(alias ?? name.replace(/\s*\([^)]*\)\s*$/, ''));
  const same = venues.filter(p => canHost(p) && normalize(p.name) === key && rightTown(p, at, college && !alias));
  return same.find(p => p.kind === 'stadium') ?? same[0];
}
export function zoneFor(id: string) { return (zones as Record<string,string>)[id]; }
export function localTime(time: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(time);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return { date: [p.year, p.month, p.day].join('-'), start: Number(p.hour) * 60 + Number(p.minute) };
}
export function todayInCity(cityId: string, now = Date.now()) {
  const zone = cityId === 'shanghai' ? 'Asia/Shanghai' : zoneFor(cityId);
  return zone ? new Date(localTime(now, zone).date + 'T12:00:00Z').getUTCDay() : new Date(now).getDay();
}
export function dateFor(weekday: number, zone: string, now = Date.now()) {
  const d = new Date(localTime(now, zone).date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + (weekday - d.getUTCDay() + 7) % 7);
  return d.toISOString().slice(0, 10);
}
/** A game may run past the finish someone chose, since evening games end late. Whoever shows one has to say so. A tour has to end in time. */
export function fits(g: Game, o: Window) {
  return g.date === o.date && new Date(g.date + 'T12:00:00Z').getUTCDay() === o.weekday &&
    g.start >= o.start && (g.tour ? g.start + g.minutes <= o.end : g.start < o.end);
}
export const runsLate = (g: Game, o: Pick<Window, 'end'>) => !g.tour && g.start + g.minutes > o.end;
export function matchGames(events: GameRow[], league: League, venues: Place[], state: string, date: string, now = Date.now()): Game[] {
  const found: Game[] = [];
  for (const e of events) {
    const c = e.competitions?.[0], v = c?.venue, status = c?.status?.type;
    if (!e.name || !c?.timeValid || !c.date || !v?.fullName || status?.name !== 'STATUS_SCHEDULED' ||
      /\b(TBD|TBA)\b|postpon|cancel/i.test(e.name + ' ' + status.detail)) continue;
    const at = whereIs(v);
    if (at.state !== state) continue;
    const instant = Date.parse(c.date);
    if (!Number.isFinite(instant) || instant <= now) continue;
    const venue = venueFor(v.fullName, at, venues, league.includes('college'));
    if (!venue || !zoneFor(venue.cityId)) continue;
    const local = localTime(instant, zoneFor(venue.cityId));
    if (local.date !== date) continue;
    found.push({ ...local, league, venue: venue.id, name: e.name, instant, minutes: leagues[league] });
  }
  return found;
}
/** `failed` counts the leagues that didn't answer, so a missing game isn't mistaken for no game. */
export async function schedule(venues: Place[], state: string, date: string, signal: AbortSignal) {
  const requests = (Object.keys(leagues) as League[]).map(async league => {
    const response = await fetch('https://site.api.espn.com/apis/site/v2/sports/' + league + '/scoreboard?dates=' + date.replace(/-/g, '') + '&limit=250', { signal });
    if (!response.ok) throw Error('No schedule');
    const data = await response.json();
    return matchGames(data.events ?? [], league, venues, state, date);
  });
  const results = await Promise.allSettled(requests);
  return { games: results.flatMap(r => r.status === 'fulfilled' ? r.value : []), failed: results.filter(r => r.status === 'rejected').length };
}
const teams: Record<string,string> = {
  'Citizens Bank Park': 'phillies', 'Citi Field': 'mets', 'Yankee Stadium': 'yankees', 'Fenway Park': 'redsox',
  'Wrigley Field': 'cubs', 'Dodger Stadium': 'dodgers', 'Oracle Park': 'giants', 'T-Mobile Park': 'mariners',
  'Petco Park': 'padres', 'Busch Stadium': 'cardinals', 'Target Field': 'twins', 'Kauffman Stadium': 'royals',
  'Nationals Park': 'nationals', 'Daikin Park': 'astros', 'Globe Life Field': 'rangers',
};
const tours: Record<string, string> = {
  'Madison Square Garden': 'https://www.msg.com/guided-tours/new-york-city-tours/madison-square-garden-tour',
  'Lincoln Financial Field': 'https://www.lincolnfinancialfield.com/stadium-section-tours/',
  'Lambeau Field': 'https://www.packershofandtours.com/explore/stadium-tours',
  'SoFi Stadium': 'https://www.sofistadium.com/stadium/stadium-tours',
};
export function tourUrl(p: Place) {
  if (p.kind === 'stadium' && typeof tours[p.name] === 'string') return tours[p.name];
  const team = teams[p.name];
  return p.kind === 'stadium' && typeof team === 'string' ? 'https://www.mlb.com/' + team + '/ballpark/tours' : undefined;
}

// Convert the local time on a tour ticket to an instant, rejecting skipped DST times.
export function bookedTour(p: Place, day: Window, start: number, minutes: number, now = Date.now()): Game | undefined {
  const zone = zoneFor(p.cityId), date = day.date;
  if (!tourUrl(p) || !zone || !date || minutes <= 0 || start < day.start || start + minutes > day.end) return;
  const midnight = Date.parse(date + 'T00:00Z');
  const probe = midnight + start * 60000;
  const local = localTime(probe, zone);
  const instant = probe + midnight - Date.parse(local.date + 'T00:00Z') + (start - local.start) * 60000;
  const actual = localTime(instant, zone);
  if (instant <= now || actual.date !== date || actual.start !== start) return;
  const tour = { tour: true, name: 'Booked stadium tour', venue: p.id, date, start, minutes, instant };
  if (fits(tour, day)) return tour;
}

/** Answers to game cards. One arena can have two games in a day, so these are kept by game and not by venue. */
export type GameSwipes = Record<string, { game: Game; swipe: Swipe }>;
export const gameId = (g: Game) => g.venue + '@' + g.instant;
/** What the answers say about the venue itself, which is what gets remembered. A yes to either game counts. */
export function venueSwipe(answers: GameSwipes, venue: string): Swipe | undefined {
  const said = Object.values(answers).filter(x => x.game.venue === venue).map(x => x.swipe);
  return (['like', 'dislike', 'unseen'] as const).find(x => said.includes(x));
}
/** The games to build the day around: liked, and still on offer for this date. A day visits a venue once, so the first of two is kept. */
export function likedGames(answers: GameSwipes, offered: Game[]): Game[] {
  const now = new Set(offered.map(gameId));
  return Object.values(answers).filter(x => x.swipe === 'like' && now.has(gameId(x.game))).map(x => x.game).sort((a, b) => a.start - b.start);
}
export const byVenue = (games: Game[]) => games.reduce<Record<string, Game>>((all, g) => ({ [g.venue]: g, ...all }), {});

const college = (g: Game) => !!g.league?.includes('college');
/** The games worth a card: venues they've liked, then the big leagues, then the earliest. Respect learned dislikes. */
export function priorityGames(games: Game[], pinned: string[], history: Record<string, string>, stadiumTaste = 0) {
  if (stadiumTaste < 0) return [];
  return games
    .filter(g => !pinned.includes(g.venue) && history[g.venue] !== 'dislike')
    .sort((a, b) => Number(history[b.venue] === 'like') - Number(history[a.venue] === 'like') || Number(college(a)) - Number(college(b)) || a.start - b.start)
    .slice(0, 3);
}

// Vary the lead-in once per deck, leaving room for two more games in a 12-card deck.
export function gameSlots(random = Math.random) {
  const first = Math.floor(random() * 5);
  return [first, first + 3 + Math.floor(random() * 2), 11];
}
