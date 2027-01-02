import { useEffect, useMemo, useState } from 'react';
import { cityData } from '@/data';
import type { Place } from '@/types';
import { canHost, gameId, leagues, localTime, matchGames, whereIs, zoneFor, type Game } from './games';

/**
 * Every home game in a city for a whole month, for the dots on the calendar. The schedule turns down a range of dates
 * but answers for a month ("202701"). Nothing here runs until a calendar is open, and each league's month is asked for once.
 */
type League = keyof typeof leagues;
type Row = Parameters<typeof matchGames>[0][number];
export type MonthGames = { games: Game[]; /** Leagues that didn't answer, so a missing dot isn't mistaken for no game. */ failed: number };

/** Months each league can play in, 1 to 12, preseason and playoffs included. A little generous, since seasons shift. */
export const SEASON: Record<League, number[]> = {
  'baseball/mlb': [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'basketball/nba': [9, 10, 11, 12, 1, 2, 3, 4, 5, 6], 'basketball/wnba': [4, 5, 6, 7, 8, 9, 10, 11],
  'football/nfl': [8, 9, 10, 11, 12, 1, 2], 'hockey/nhl': [9, 10, 11, 12, 1, 2, 3, 4, 5, 6], 'soccer/usa.1': [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  'football/college-football': [8, 9, 10, 11, 12, 1], 'basketball/mens-college-basketball': [11, 12, 1, 2, 3, 4],
};
/** How long a month's answer is good for, how long to leave a league alone after it fails, and how many to ask at once. */
const FRESH = 30 * 60000, REST = 60000, AT_ONCE = 3, PATIENCE = 12000, KEEP = 60;

export const monthOf = (date: string) => date.slice(0, 7);
/** The month `by` months from this one. Both are "2027-01". */
export function addMonths(month: string, by: number) {
  const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}
export const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** 0 is Sunday. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** Today where the city is, not where the phone is. */
export function todayIn(cityId: string, now = Date.now()) {
  return localTime(now, zoneFor(cityId) ?? (cityId === 'shanghai' ? 'Asia/Shanghai' : Intl.DateTimeFormat().resolvedOptions().timeZone)).date;
}

const DAY = 864e5, noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
/** Which week of the college season a date is in. Week 1 ends on Labor Day, and each one after runs Monday to Sunday. */
export function collegeWeek(date: string) {
  const first = `${date.slice(0, 4)}-09-01`, labor = noon(first) + ((8 - weekdayOf(first)) % 7) * DAY, days = Math.round((noon(date) - labor) / DAY);
  return days <= 0 ? 1 : Math.floor(days / 7) + 2;
}
/**
 * What to ask one league for. College football answers a month with whatever it's playing now, so there it's asked by week, which
 * takes in the Tuesday to Friday games too. The bowls and playoff are one question. Group 90 is every Division I school, not only the ranked ones.
 */
export function asks(league: League, month: string, today: string): string[] {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  if (month < monthOf(today) || !SEASON[league].includes(m)) return [];
  if (league !== 'football/college-football') return [month.replace('-', '')];
  const bowls = (year: number) => `${year}&seasontype=3`;
  if (m === 1) return [bowls(y - 1)];
  // After week 1 nobody plays on a Sunday or Monday, so those alone aren't worth a question. The regular season is over by December 14.
  const days = Array.from({ length: m === 12 ? 14 : daysIn(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).filter((d) => d >= today && (collegeWeek(d) === 1 || weekdayOf(d) > 1));
  return [...[...new Set(days.map(collegeWeek))].map((w) => `${y}&seasontype=2&week=${w}&groups=90`), ...(m === 12 ? [bowls(y)] : [])];
}
/** ESPN ignores a limit over 500 for college football and sends 25 games. */
const MOST = 500;

type Kept = { at: number; rows: Promise<Row[] | null> };
const kept = new Map<string, Kept>();
export const forgetMonths = () => kept.clear();
let busy = 0;
const line: (() => void)[] = [];
/** A few at a time, so opening a calendar doesn't hold up everything else on a slow connection. */
async function inTurn<X>(run: () => Promise<X>): Promise<X> {
  if (busy >= AT_ONCE) await new Promise<void>((go) => line.push(go)); else busy++;
  try { return await run(); } finally { const next = line.shift(); if (next) next(); else busy--; }
}
/** A month of basketball is three megabytes, so only what a match is made from is kept. */
const slim = (e: Row): Row => {
  const c = e.competitions?.[0], v = c?.venue, s = c?.status?.type;
  return { name: e.name, competitions: c && [{ date: c.date, timeValid: c.timeValid, status: { type: { name: s?.name, detail: s?.detail } }, venue: v && { fullName: v.fullName, address: { city: v.address?.city, state: v.address?.state, country: v.address?.country } } }] };
};
function rowsFor(league: League, dates: string, now: number): Promise<Row[] | null> {
  const key = `${league}|${dates}`, have = kept.get(key);
  if (have && now - have.at < FRESH) return have.rows;
  const rows = inTurn(async () => {
    const stop = new AbortController(), id = setTimeout(() => stop.abort(), PATIENCE);
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?dates=${dates}&limit=${MOST}`, { signal: stop.signal });
      if (!r.ok) throw Error('No schedule');
      return (((await r.json()) as { events?: Row[] }).events ?? []).map(slim);
    } catch {
      // Worth another go soon, but not on every tap of an arrow.
      const mine = kept.get(key);
      if (mine) mine.at = Date.now() - FRESH + REST;
      return null;
    } finally { clearTimeout(id); }
  });
  kept.delete(key);
  kept.set(key, { at: now, rows });
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return rows;
}

/** Games at these venues from a pile of schedule rows, whatever day they're on. The matching itself is `matchGames`. */
export function gamesFrom(rows: Row[], league: League, venues: Place[], state: string, now = Date.now()): Game[] {
  const zone = venues[0] && zoneFor(venues[0].cityId);
  if (!zone) return [];
  return rows.flatMap((e) => {
    const c = e.competitions?.[0], at = Date.parse(c?.date ?? '');
    if (!c?.venue || !Number.isFinite(at) || whereIs(c.venue).state !== state) return [];
    return matchGames([e], league, venues, state, localTime(at, zone).date, now);
  });
}
/** Never throws: a league that doesn't answer is counted in `failed`, and the rest still show. */
export async function monthGames(venues: Place[], state: string, month: string, tell?: (soFar: MonthGames) => void, now = Date.now()): Promise<MonthGames> {
  const hosts = venues.filter(canHost), found = new Map<string, Game>(), zone = hosts[0] && zoneFor(hosts[0].cityId);
  if (!zone) return { games: [], failed: 0 };
  const today = localTime(now, zone).date, down = new Set<League>();
  const all = (): MonthGames => ({ games: [...found.values()].sort((a, b) => a.instant - b.instant), failed: down.size });
  await Promise.all((Object.keys(leagues) as League[]).flatMap((league) => asks(league, month, today).map(async (dates) => {
    const rows = await rowsFor(league, dates, now);
    if (!rows) { down.add(league); return; }
    const fresh = gamesFrom(rows, league, hosts, state, now).filter((g) => monthOf(g.date) === month);
    fresh.forEach((g) => found.set(gameId(g), g));
    if (fresh.length) tell?.(all());
  })));
  return all();
}

const NONE: Game[] = [];
/** Games for the month on show. Pass `open` false while the calendar is closed and nothing is asked for. */
export function useMonthGames(cityId: string, month: string, open = true): MonthGames & { loading: boolean } {
  const data = cityData(cityId), key = `${cityId}|${month}`;
  const venues = useMemo(() => data?.places.filter(canHost) ?? [], [data]), state = data?.city.state;
  const [got, setGot] = useState<MonthGames & { key: string; done: boolean }>({ key: '', games: NONE, failed: 0, done: false });
  useEffect(() => {
    if (!open || !state || !venues.length || !zoneFor(cityId)) return;
    let live = true;
    const show = (x: MonthGames, done: boolean) => { if (live) setGot({ ...x, key, done }); };
    // Someone flicking through the months only wants the one they stop on.
    const id = setTimeout(() => { monthGames(venues, state, month, (x) => show(x, false)).then((x) => show(x, true), () => show({ games: NONE, failed: 1 }, true)); }, 200);
    return () => { live = false; clearTimeout(id); };
  }, [open, state, venues, cityId, month, key]);
  const mine = got.key === key;
  return { games: mine ? got.games : NONE, failed: mine ? got.failed : 0, loading: open && !!venues.length && !!zoneFor(cityId) && !(mine && got.done) };
}
