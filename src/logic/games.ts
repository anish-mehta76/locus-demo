import zones from '@/data/zones.json';
import type { Place } from '@/types';

export const leagues = {
  'baseball/mlb': 195, 'basketball/nba': 165, 'basketball/wnba': 135, 'football/nfl': 210,
  'hockey/nhl': 180, 'soccer/usa.1': 135, 'football/college-football': 225, 'basketball/mens-college-basketball': 150,
};
type League = keyof typeof leagues;
type Window = { start: number; end: number; weekday: number; date?: string };
export type Game = { tour?: boolean; name: string; venue: string; date: string; start: number; minutes: number; instant: number };
type GameRow = {
  name?: string; competitions?: {
    date?: string; timeValid?: boolean; status?: { type?: { name?: string; detail?: string } };
    venue?: { fullName?: string; address?: { city?: string; state?: string } };
  }[];
};
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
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
export function fits(g: Game, o: Window) {
  return g.date === o.date && new Date(g.date + 'T12:00:00Z').getUTCDay() === o.weekday &&
    g.start >= o.start && g.start + g.minutes <= o.end;
}
export function matchGames(events: GameRow[], league: League, venues: Place[], state: string, date: string, now = Date.now()): Game[] {
  const found: Game[] = [];
  for (const e of events) {
    const c = e.competitions?.[0], v = c?.venue, status = c?.status?.type;
    if (!e.name || !c?.timeValid || !c.date || !v?.fullName || status?.name !== 'STATUS_SCHEDULED' ||
      /TBD|TBA|postpon|cancel/i.test(e.name + ' ' + status.detail) || state !== v.address?.state) continue;
    const instant = Date.parse(c.date);
    if (!Number.isFinite(instant) || instant <= now) continue;
    const venue = venues.find(p => p.kind === 'stadium' && normalize(p.name) === normalize(v.fullName!));
    if (!venue || !zoneFor(venue.cityId)) continue;
    const local = localTime(instant, zoneFor(venue.cityId));
    if (local.date !== date) continue;
    found.push({ ...local, venue: venue.id, name: e.name, instant, minutes: leagues[league] });
  }
  return found;
}
export async function schedule(venues: Place[], state: string, date: string, signal: AbortSignal) {
  const requests = (Object.keys(leagues) as League[]).map(async league => {
    const response = await fetch('https://site.api.espn.com/apis/site/v2/sports/' + league + '/scoreboard?dates=' + date.replace(/-/g, '') + '&limit=250', { signal });
    if (!response.ok) throw Error('No schedule');
    const data = await response.json();
    return matchGames(data.events ?? [], league, venues, state, date);
  });
  const results = await Promise.allSettled(requests);
  return results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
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

// A swipe is saved by venue, so also check which fixture was actually shown.
export function likedGame(game: Game | undefined, games: Record<string, Game>, swipes: Record<string, string>) {
  return game && swipes[game.venue] === 'like' && games[game.venue]?.instant === game.instant
    ? { [game.venue]: game } : {};
}

/** Put games early, with other activities between them. Respect learned dislikes. */
export function priorityGames(games: Record<string, Game>, pinned: string[], history: Record<string, string>, stadiumTaste = 0) {
  if (stadiumTaste < 0) return [];
  return Object.values(games)
    .filter(g => !pinned.includes(g.venue) && history[g.venue] !== 'dislike')
    .sort((a, b) => Number(history[b.venue] === 'like') - Number(history[a.venue] === 'like') || a.start - b.start)
    .slice(0, 3);
}

// Vary the lead-in once per deck, leaving room for two more games in a 12-card deck.
export function gameSlots(random = Math.random) {
  const first = Math.floor(random() * 5);
  return [first, first + 3 + Math.floor(random() * 2), 11];
}
