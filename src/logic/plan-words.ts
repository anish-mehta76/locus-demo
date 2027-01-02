import type { Company, Mode, StartPoint } from '@/types';
import { foodWord } from './cuisine';
import { dateName, shortClock, type Hours } from './day-hours';
import { addDays } from './plan-start';
import type { Game } from './games';
import type { DayOptions, Scope } from './itinerary';

/** Chosen, kept from last time, or our guess. */
export type Tone = 'set' | 'kept' | 'guess';
export type WordKey = 'day' | 'who' | 'food' | 'game' | 'hours' | 'start' | 'end' | 'must' | 'budget' | 'travel' | 'scope' | 'taste';
/** A run of plain words, or with a `key`, a phrase that can be tapped to change it. `tail` is the comma or full stop that stays with it. */
export type Bit = { say: string; key?: WordKey; tone?: Tone; tail?: string };
export type Said = {
  /** "in Boston" */ where: string; today: string; date?: string; day?: Tone; /** Everything has been asked, so the guesses show too. */ all: boolean;
  friends: string[]; company?: Company; who?: Tone; cuisines: string[]; food?: Tone; games: Game[]; cityName: string;
  hours: Hours; hoursTone?: Tone; start?: StartPoint | null; end?: StartPoint | null; must: number; /** Names of the neighborhoods they picked. */ areas: string[];
  budget: DayOptions['budget']; budgetTone?: Tone; travel: DayOptions['travel']; usualTravel: DayOptions['travel']; scope?: Scope; scopeTone?: Tone; mode: Mode;
};
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const list = (a: string[]) => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** "Today", "Saturday" for the week ahead, "Sat, Jan 30" after that. */
export function dayWord(date: string, today: string) {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return date > today && date < addDays(today, 7) ? DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] : dateName(date, true);
}
/** "the Bruins at 7 pm". The home side is the one whose city this is, so its city can go unsaid. */
export function gameWord(g: Game, cityName: string) {
  if (g.show) return `${g.name} at ${shortClock(g.start)}`;
  const home = g.name.split(' at ').pop()!, short = home.startsWith(`${cityName} `) && !g.league?.includes('college') && !g.league?.startsWith('soccer') ? home.slice(cityName.length + 1) : home;
  return `${g.league?.startsWith('soccer') || g.tour ? '' : 'the '}${short} at ${shortClock(g.start)}`;
}
const placed = (p: StartPoint) => (p.name.startsWith('near ') ? '' : p.id.startsWith('h:') ? 'in ' : 'at ') + p.name;
const COST = { low: 'about $60 each', medium: 'about $160 each', high: 'about $320 each' }, BY = { walk: 'on foot', transit: 'by transit', car: 'by car' };
const SEEING: Record<Scope, string> = { one: 'one neighborhood', near: 'a few places close together', city: 'the whole city' };
const FOR: Record<Company, string> = { solo: 'just me', date: 'a date', group: 'a group', easy: 'taking it easy' };

/** The day as one sentence, in pieces. It only says what's been answered, and once everything has been asked, what we'd guess. */
export function sentence(s: Said): Bit[] {
  const parts: Bit[][] = [], add = (lead: string, key: WordKey, say: string, tone: Tone = 'set') => parts.push([...(lead ? [{ say: lead }] : []), { say, key, tone }]);
  if (s.friends.length) add(s.company && s.company !== 'group' ? (s.company === 'easy' ? 'taking it easy with' : s.company === 'date' ? 'for a date with' : 'with') : 'with', 'who', list(s.friends), s.who);
  else if (s.company) add(s.company === 'easy' ? '' : 'for', 'who', FOR[s.company], s.who);
  if (s.cuisines.length) add('in the mood for', 'food', s.cuisines.length > 2 ? `${s.cuisines.length} kinds of food` : list(s.cuisines.map(foodWord)), s.food);
  s.games.forEach((g) => add('plus', 'game', gameWord(g, s.cityName)));
  if (s.all || s.hoursTone === 'set') add('', 'hours', `${shortClock(s.hours.start)} to ${shortClock(s.hours.end)}`, s.hoursTone ?? 'guess');
  if (s.start) add('starting', 'start', placed(s.start));
  if (s.end) add('ending', 'end', placed(s.end));
  if (s.must) add('with', 'must', `${s.must} must-see${s.must === 1 ? '' : 's'}`);
  if (s.budgetTone) add('', 'budget', COST[s.budget], s.budgetTone);
  if (s.travel !== s.usualTravel) add('', 'travel', BY[s.travel]);
  if (s.areas.length) add('around', 'scope', s.areas.length > 2 ? `${s.areas.length} neighborhoods` : list(s.areas));
  else if (s.scope && s.scopeTone) add('seeing', 'scope', SEEING[s.scope], s.scopeTone);
  if (s.mode !== 'mix') add('picked by', 'taste', s.mode === 'local' ? 'locals' : 'my taste');
  const day: Bit[] = s.date && s.day ? [{ say: dayWord(s.date, s.today), key: 'day', tone: s.day }, { say: s.where }] : [{ say: 'A day' }, { say: s.where }];
  return [day, ...parts].flatMap((part, i, all) => {
    const tail = i === all.length - 1 ? '.' : ',';
    return part.map((b, k) => (k === part.length - 1 ? { ...b, tail } : b));
  });
}
export const spoken = (bits: Bit[]) => bits.map((b) => b.say + (b.tail ?? '')).join(' ');
