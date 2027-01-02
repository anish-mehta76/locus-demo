import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { city, cityData, hoodsOf, loadCity, place, placesIn } from '@/data';
import { LIKED_BONUS } from '@/config/rules';
import { EVENTS } from '@/data/account';
import { eventsOn } from '@/data/live';
import { byVenue, canHost, canShow, fits, gameId, likedGames, matchShows, passedIn, passedOn, priorityGames, schedule, zoneFor, type Game, type GameSwipes } from '@/logic/games';
import type { DayOptions } from '@/logic/itinerary';
import { choiceMakers, type Choice } from '@/logic/options';
import { widen, type Last } from '@/logic/plan-start';
import type { Tone } from '@/logic/plan-words';
import { placeScore } from '@/logic/score';
import { useScoreInput, useStore } from '@/store';
import type { Mode, StartPoint, Swipe } from '@/types';
import { useTrickle } from '@/ui/trickle';
import { useParty } from './party';

export type Question = 'when' | 'who' | 'friends' | 'food' | 'done';
/** Everything someone has said about the day. Going back and forth between the steps never changes it. */
export type Answers = {
  o: DayOptions; /** How each part got its value. What's missing hasn't come up yet. */ tone: Partial<Record<'day' | 'hours' | 'who' | 'food' | 'budget' | 'scope', Tone>>;
  q: Question; /** The question to go back to after changing an earlier one. */ ret: Question | null; /** Kept from their last day, so only asked when. */ last: Last | null;
  mode: Mode; useView: boolean; areas: string[] | null; swipes: Record<string, Swipe>; party: string[]; pickedBy: Record<string, string>; must: string[]; bookings: Record<string, Game | undefined>;
  /** Answers to cards for games, concerts and shows. */ games: GameSwipes; /** Ones added from the calendar, which swiping doesn't touch. */ added: Game[];
  from: StartPoint | null; to: StartPoint | null; seed: number;
};
const NONE: string[] = [];

/** A city's places, read once nothing is moving on screen. */
export function useCityLoad(id: string, now: boolean) {
  const [, bump] = useState(0), [failed, setFailed] = useState(''), [go, setGo] = useState(0);
  useEffect(() => {
    if (!id || !now || cityData(id)) return;
    let on = true;
    // A phone reads the whole city in one go, so the move on screen gets a head start.
    const wait = setTimeout(() => { loadCity(id).then(() => { if (on) { setFailed(''); bump((n) => n + 1); } }, () => { if (on) setFailed(id); }); }, Platform.OS === 'web' ? 0 : 120);
    return () => { on = false; clearTimeout(wait); };
  }, [id, now, go]);
  return { data: id ? cityData(id) : undefined, failed: failed === id && !!id, retry: useCallback(() => { setFailed(''); setGo((n) => n + 1); }, []) };
}

/** Concerts and shows on one date at a city's venues. Nothing is asked while they're switched off. */
export function useShows(cityId: string, date: string) {
  const data = cityData(cityId), key = `${cityId}|${date}`, [got, setGot] = useState<{ key: string; shows: Game[]; failed: boolean }>({ key: '', shows: [], failed: false });
  useEffect(() => {
    if (!EVENTS || !data || !zoneFor(cityId)) return;
    let live = true;
    // Someone tapping through the calendar only wants the day they stop on.
    const id = setTimeout(() => { eventsOn(cityId, date).then((x) => { if (live) setGot({ key, shows: matchShows(x.shows, data.places, date), failed: x.failed }); }); }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [cityId, date, data, key]);
  return got.key === key ? got : null;
}
/** The games and shows, the scoring and the days, worked out from the answers. */
export function useDays(dest: string, loaded: boolean, a: Answers, /** Ask for the day's games. */ wantGames: boolean, /** Work out days. */ working: boolean) {
  const { o, areas, must, swipes, party, mode, from, to, seed } = a, view = useStore((s) => s.view), history = useStore((s) => s.swipes), c = city(dest), date = o.date;
  const hoods = useMemo(() => (loaded ? hoodsOf(dest) : []), [loaded, dest]), here = useCallback((g: Game) => fits(g, { ...o, date }) && g.instant > Date.now(), [o, date]);
  const score = useScoreInput(mode, swipes, a.useView ? view : undefined, { cuisines: o.cuisines, company: o.company, party: useParty(party) });
  const added = useMemo(() => a.added.filter(here), [a.added, here]), addedKey = added.map(gameId).join();
  // Wherever a game is, the day has to be able to go there.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says which games they are
  const reach = useMemo(() => widen(areas, o.scope ?? 'near', added.flatMap((g) => place(g.venue)?.hoodId ?? []), hoods.length), [areas, o.scope, addedKey, hoods]);
  const chosen = useMemo(() => (reach.areas?.length ? reach.areas : hoods.map((h) => h.id)), [reach.areas, hoods]);
  const venues = useMemo(() => (loaded ? placesIn(chosen).filter(EVENTS ? canShow : canHost) : []), [loaded, chosen]);

  const [fixtures, setFixtures] = useState<{ games: Game[]; failed: number }>({ games: [], failed: 0 }), [checking, setChecking] = useState(false), zone = zoneFor(dest);
  useEffect(() => {
    if (!wantGames || !date || !zone || !venues.length) return;
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 7500);
    let live = true;
    setChecking(true);
    Promise.all([schedule(venues, c.state, date, stop.signal), eventsOn(dest, date)]).then(([rows, x]) => { if (live) { setFixtures({ games: [...rows.games, ...matchShows(x.shows, venues, date)], failed: rows.failed + Number(x.failed) }); setChecking(false); } });
    return () => { live = false; setChecking(false); clearTimeout(late); stop.abort(); };
  }, [date, venues, c.state, dest, wantGames, zone]);
  const games = useMemo(() => fixtures.games.filter((g) => venues.some((v) => v.id === g.venue) && here(g)), [fixtures, venues, here]);
  // A pass is for that one game. It's left out for the rest of this plan, and of later ones once a day is picked.
  const trips = useStore((s) => s.trips), draft = useStore((s) => s.draft), before = useMemo(() => passedIn(draft ? [draft, ...trips] : trips), [trips, draft]), passed = new Set([...before, ...Object.keys(passedOn(a.games))]);
  const taken = useMemo(() => [...must, ...added.map((g) => g.venue)], [must, added]), dealt = priorityGames(games, taken, history, score.kinds?.stadium, passed, score.kinds);
  const liked = [...added, ...likedGames(a.games, games).filter((g) => !taken.includes(g.venue))];
  const planned: Record<string, Game> = byVenue(liked);
  for (const id of must) { const b = a.bookings[id]; if (b?.tour && here(b)) planned[id] = b; }

  const options: DayOptions = { ...o, scope: reach.scope, games: planned, startPoint: from ?? undefined, endPoint: to ?? undefined };
  const key = JSON.stringify([dest, options, chosen, reach.areas, swipes, must, seed]);
  // Worked out again only when something it rests on has changed, so coming back to a step shows the same days at once.
  const [kept, setKept] = useState<{ key: string; score: unknown; jobs: ((earlier: Choice[]) => Choice | null)[] | null }>({ key: '', score: null, jobs: null });
  if (working && loaded && (kept.key !== key || kept.score !== score)) {
    // Staying in one neighborhood still needs that neighborhood, even when it's the one a must-see is in.
    const only = must.length && reach.scope === 'one' ? [place(must[0])!.hoodId] : chosen, inside = new Set([...only, ...[...must, ...Object.keys(planned)].flatMap((m) => place(m)?.hoodId ?? [])]);
    setKept({ key, score, jobs: choiceMakers({ places: placesIn([...inside]).filter((p) => swipes[p.id] !== 'dislike' || !!planned[p.id]), hoods: hoods.filter((h) => inside.has(h.id)), scoreOf: (p) => placeScore(score, p) + (swipes[p.id] === 'like' ? LIKED_BONUS : 0), options, picked: reach.areas ?? NONE, must }, seed) });
  }
  const { out: choices, done } = useTrickle<Choice>(kept.jobs);
  return { score, hoods, chosen, areas: reach.areas, scope: reach.scope, added, liked, planned, games, dealt, checking, failed: fixtures.failed > 0, venues, options, choices, done };
}
