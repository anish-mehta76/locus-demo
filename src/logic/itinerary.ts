import { fits, runsLate, type Game } from './games';
import { ARC, COMFORTABLE, EVENING, MEMORABLE, PACE, UNEXPECTED } from '@/config/arc';
import { BUDGETS, MEALS, PRICE_USD, ROUTE, SCOPES, SEARCH } from '@/config/rules';
import type { Company, Hood, LatLng, Place, TravelMode } from '@/types';
import { isWalk, walkingRoutes, passingStop, type Pause } from './walks';
import { estimateTravel, km, type TravelTime } from './geo';
import { bestTiming, dinnerAt, hasEvening, nightOf, timing } from './timing';

export type DayOptions = {
  start: number; end: number; weekday: number; budget: keyof typeof BUDGETS; travel: TravelMode;
  date?: string; games?: Record<string, Game>; cuisines?: string[];
  startPoint?: LatLng; endPoint?: LatLng;
  /** Stay in one neighborhood, link a few close together, or see the whole city. */ scope?: Scope;
  /** Who it's for. Changes what gets picked and how full the day is. */ company?: Company;
  /** They chose a day of places they wouldn't have picked themselves. */ surprise?: boolean;
};
export type Scope = keyof typeof SCOPES;
const rulesFor = (o: DayOptions) => SCOPES[o.scope ?? 'near'];
export type Stop = { game?: Game; placeId: string; arrive: number; leave: number; travelFromPrev: number; resume?: Pause; meal?: 'lunch' | 'dinner' };
export type Plan = { stops: Stop[]; areas: string[]; travelTotal: number; travelToEnd: number; spend: number };
export type PlanInput = { places: Place[]; hoods: Hood[]; scoreOf: (p: Place) => number; options: DayOptions; mustInclude?: string[]; travelTime?: TravelTime; /** Their own score for a place, when `scoreOf` also leans toward a kind of day. */ tasteOf?: (p: Place) => number };

const SNACKS = ['coffee', 'bakery', 'dessert'];
export const isMeal = (p: Place) => p.category === 'food' && !SNACKS.includes(p.kind);
const isSnack = (p: Place) => p.category === 'food' && SNACKS.includes(p.kind);
/** Something between meals: coffee, cake, a drink. */
const isTreat = (p: Place) => isSnack(p) || p.category === 'drinks';
const isOutdoors = (p: Place) => p.category === 'parks' || p.category === 'walks';
/** Where a visit leaves you. A walk ends somewhere other than where it began. */
export const leavesAt = (p: Place): LatLng => p.end ?? p;
/** The three moments that give a day its shape. Each is about the stop itself; whether it's in the right spot is for the caller. */
export const isComfortable = (p: Place, arrive: number) => COMFORTABLE.has(p.kind) && arrive <= ARC.morningStop;
export const isUnexpected = (p: Place) => p.fame < 2 && UNEXPECTED.has(p.kind);
export const isMemorable = (p: Place, s: Pick<Stop, 'leave' | 'meal'>) => s.leave >= ARC.eveningFrom && (s.meal === 'dinner' || MEMORABLE.has(p.kind));
/** Points for the first two moments, which are settled as soon as they're reached. */
function shape(places: Place[], stops: Stop[], o: DayOptions) {
  if (!places.length) return 0;
  let v = o.start <= ARC.morningStart && isComfortable(places[0], stops[0].arrive) ? ARC.open : 0;
  if (o.surprise) for (let i = 1; i < places.length - 1; i++) if (isUnexpected(places[i])) { v += ARC.explore; break; }
  return v;
}
/** Points for the ending. Only fair once the day is complete. */
const ending = (places: Place[], stops: Stop[]) => (places.length >= ARC.minStops && isMemorable(places[places.length - 1], stops[stops.length - 1]) ? ARC.finish : 0);
/** Breathing room after each stop, for days that shouldn't be rushed. */
const lingerOf = (o: DayOptions) => PACE[o.company ?? 'solo'].linger;
const up5 = (n: number) => Math.ceil(n / 5) * 5;

type State = { t: number; at?: LatLng; stops: Stop[]; places: Place[]; areas: string[]; travel: number; wait: number; spend: number; /** How well each stop's time suits it, added up. */ fit: number };
const budgetOf = (o: DayOptions) => BUDGETS[o.budget];
const travelCap = (o: DayOptions) => (o.end - o.start) * rulesFor(o).maxTravelShare;

const isGame = (p: Place, o: DayOptions) => !!o.games?.[p.id] && !o.games[p.id].tour;
const gameTonight = (s: State, o: DayOptions) => Object.values(o.games ?? {}).some(g => !g.tour && g.start >= MEALS.dinner.from + 45 && s.t <= g.start && !s.stops.some(x => x.placeId === g.venue));
/** Adds a stop if every rule allows it; otherwise returns null. The single source of truth for "is this plan possible". */
function visit(s: State, p: Place, o: DayOptions, tt: TravelTime): State | null {
  const previous = s.places[s.places.length - 1];
  // Nobody breaks off a walk for a three-hour game and then picks it up again.
  const pause = isGame(p, o) ? null : passingStop(previous, p);
  return (pause && schedule(s, p, o, tt, pause)) || schedule(s, p, o, tt);
}
function schedule(s: State, p: Place, o: DayOptions, tt: TravelTime, resume?: Pause): State | null {
  const game = o.games?.[p.id];
  if (s.places.includes(p) || (!game && p.closedDays.includes(o.weekday))) return null;
  // The waypoints form one experience. Do not schedule them again as separate visits.
  if (s.places.some(x => x.waypoints?.includes(p.id) || p.waypoints?.includes(x.id))) return null;
  const area = s.areas[s.areas.length - 1];
  if (p.hoodId !== area && s.areas.includes(p.hoodId)) return null; // never go back
  const previous = s.places[s.places.length - 1];
  const depart = s.t - (resume?.remaining ?? 0), linger = previous && !resume ? lingerOf(o) : 0;
  const go = resume ? resume.back : s.at ? tt(s.at, p, o.travel) : 0;
  if (s.stops.length && go > rulesFor(o).maxLegMinutes) return null;
  if (game && (game.venue !== p.id || !fits(game, o) || depart + linger + go > game.start || game.instant <= Date.now())) return null;
  let at = game ? game.start : up5(Math.max(depart + linger + go, p.open));
  let meal: Stop['meal'];
  // With a game that night, a slow afternoon and then dinner beats running out of things to do and skipping dinner.
  const patience = gameTonight(s, o) ? ROUTE.maxWait * 4 : ROUTE.maxWait;
  if (isMeal(p)) {
    const had = s.stops.map((x) => x.meal);
    const slot = (['lunch', 'dinner'] as const).find((m) => !had.includes(m) && at <= MEALS[m].to && at >= MEALS[m].from - (m === 'dinner' ? patience : ROUTE.maxWait));
    if (!slot) return null;
    at = Math.max(at, slot === 'dinner' ? dinnerAt(depart + linger + go, o, ROUTE.maxWait) : MEALS[slot].from);
    meal = slot;
  }
  const wait = at - depart - linger - go;
  if (!game && wait > (meal === 'dinner' ? patience : ROUTE.maxWait)) return null;
  const leave = at + (game?.minutes ?? p.minutes);
  const exit = resume ? leavesAt(previous) : leavesAt(p);
  const finishAt = leave + (resume ? resume.remaining + resume.back : 0);
  if (resume && finishAt > previous.close) return null;
  const home = o.endPoint ? tt(exit, o.endPoint, o.travel) : 0;
  const travel = s.travel + go + (resume?.back ?? 0);
  const spend = s.spend + PRICE_USD[p.price];
  if ((!game && leave > p.close) || (finishAt + home > o.end && !isGame(p, o)) || travel + home > travelCap(o) || spend > budgetOf(o)) return null;
  const prior = resume ? [...s.stops.slice(0, -1), { ...s.stops[s.stops.length - 1], leave: depart }] : s.stops;
  return {
    t: finishAt, at: exit, travel, spend, wait: s.wait + wait, fit: s.fit + (game ? 0 : timing(p, at, o, meal === 'dinner')), places: [...s.places, p],
    stops: [...prior, { game, placeId: p.id, arrive: at, leave, travelFromPrev: go, meal, resume }],
    areas: p.hoodId === area ? s.areas : [...s.areas, p.hoodId],
  };
}
const begin = (o: DayOptions): State => ({ t: o.start, at: o.startPoint, stops: [], places: [], areas: [], travel: 0, wait: 0, spend: 0, fit: 0 });
/** Minutes left over at the end of the day, less a few nobody minds. */
const unused = (s: State, o: DayOptions, tt: TravelTime) => Math.max(0, o.end - s.t - (o.endPoint && s.at ? tt(s.at, o.endPoint, o.travel) : 0) - 45);
const finish = (s: State, o: DayOptions, tt: TravelTime): Plan => {
  const travelToEnd = o.endPoint && s.at ? tt(s.at, o.endPoint, o.travel) : 0;
  return { stops: s.stops, areas: s.areas, spend: s.spend, travelToEnd, travelTotal: s.travel + travelToEnd };
};
export function mealsNeeded(o: DayOptions) {
  return (['lunch', 'dinner'] as const).filter((m) => o.start <= MEALS[m].to - 45 && o.end >= MEALS[m].from + 75);
}
function value(s: State, score: Map<string, number>, o: DayOptions, must: string[]) {
  const seen: Record<string, number> = {};
  let v = 0;
  for (const p of s.places) {
    const k = isMeal(p) ? 'meal' : isTreat(p) ? 'treat' : p.category;
    seen[k] = (seen[k] ?? 0) + 1;
    v += score.get(p.id)! * ROUTE.scoreWeight - (k !== 'meal' ? (seen[k] - 1) * ROUTE.repeatCategoryPenalty : 0) + (must.includes(p.id) ? 1000 : 0);
  }
  for (let i = 1; i < s.stops.length; i++) {
    const leg = s.stops[i];
    if (leg.resume) v += 24;
    else if (leg.travelFromPrev <= ROUTE.easyLegMinutes) v += (ROUTE.easyLegMinutes + 1 - leg.travelFromPrev) * (isWalk(s.places[i - 1]) || isWalk(s.places[i]) ? 2 : 1);
    else v -= (leg.travelFromPrev - ROUTE.easyLegMinutes) * ROUTE.longLegPenaltyPerMin;
  }
  v += shape(s.places, s.stops, o) + s.fit;
  if (s.places.some(isOutdoors)) v += ROUTE.outdoorsBonus;
  v -= (seen.movies ?? 0) * ROUTE.moviePenalty;
  for (const m of mealsNeeded(o)) if (s.t > MEALS[m].to && !s.stops.some((x) => x.meal === m)) v -= ROUTE.missedMealPenalty;
  return v - s.travel * rulesFor(o).travelPenaltyPerMin - s.wait * ROUTE.waitPenaltyPerMin - Math.max(0, s.areas.length - 1) * rulesFor(o).extraAreaPenalty;
}
/**
 * A big city has hundreds of neighborhoods, so only the strongest are tried as the start of a day,
 * each with its closest neighbors as places to move on to.
 */
function areaSequences(hoods: Hood[], strength: Map<string, number>, must: Set<string>, o: DayOptions): Hood[][] {
  const { neighborKm, maxAreas } = rulesFor(o), far = o.scope === 'city', pull = (h: Hood, x: Hood) => (strength.get(x.id) ?? 0) - km(h, x) * 12;
  const out: Hood[][] = [];
  const near = new Map<string, Hood[]>();
  const next = (h: Hood) => {
    if (!near.has(h.id)) near.set(h.id, hoods.filter((o) => o !== h && km(h, o) <= neighborKm).sort((a, b) => (far ? pull(h, b) - pull(h, a) : km(h, a) - km(h, b))).slice(0, SEARCH.neighbors));
    return near.get(h.id)!;
  };
  const grow = (seq: Hood[]) => {
    // Only full-length runs need a search: days that stop early in one are considered along the way.
    const on = seq.length < maxAreas ? next(seq[seq.length - 1]).filter((h) => !seq.includes(h)) : [];
    if (on.length) on.forEach((h) => grow([...seq, h])); else out.push(seq);
  };
  const required = hoods.filter(h => must.has(h.id));
  if (required.length !== must.size || required.length > maxAreas) return [];
  if (required.length > 1) {
    // Try every order of the requested neighborhoods, even if they are outside the usual shortlist.
    const arrange = (seq: Hood[]) => {
      if (seq.length === required.length) return grow(seq);
      for (const h of required) if (!seq.includes(h)) arrange([...seq, h]);
    };
    arrange([]);
    return out;
  }
  const ranked = [...hoods].sort((a, b) => (strength.get(b.id) ?? 0) - (strength.get(a.id) ?? 0));
  ranked.filter((h, i) => i < SEARCH.anchors || must.has(h.id) || (must.size && km(h, hoods.find((x) => must.has(x.id))!) < 2)).forEach((h) => grow([h]));
  return out;
}
/** Areas that can be reached from where the day starts and ends without eating the whole travel allowance. */
function within(hoods: Hood[], o: DayOptions, tt: TravelTime) {
  if (!o.startPoint && !o.endPoint) return hoods;
  const cost = (h: Hood) => (o.startPoint ? tt(o.startPoint, h, o.travel) : 0) + (o.endPoint ? tt(h, o.endPoint, o.travel) : 0);
  const near = hoods.filter((h) => cost(h) <= travelCap(o) * 0.6);
  return near.length ? near : [...hoods].sort((a, b) => cost(a) - cost(b)).slice(0, 4);
}
export const stopTarget = (o: DayOptions) => Math.max(2, Math.min(ROUTE.fullDay, Math.round((o.end - o.start) / (o.company ? PACE[o.company].minutesPerStop : ROUTE.minutesPerStop))));

/** Games in the day's options that could be part of it. Being there means someone said yes to them. */
export const gamesIn = (places: Place[], o: DayOptions) => Object.values(o.games ?? {}).filter(g => fits(g, o) && places.some(p => p.id === g.venue)).sort((a, b) => a.start - b.start);
/** Builds the day around the games someone said yes to: as many as can be done together, and none if no day has room for one. */
export function planDay(input: PlanInput): Plan | null {
  const { places, options: o, mustInclude = [] } = input, games = gamesIn(places, o).filter(g => !mustInclude.includes(g.venue));
  const sets = games.reduce<Game[][]>((all, g) => [...all, ...all.filter(set => set.every(x => x.start + x.minutes <= g.start)).map(set => [...set, g])], [[]]);
  for (const set of sets.filter(x => x.length).sort((a, b) => b.length - a.length)) {
    const plan = dayWith({ ...input, mustInclude: [...mustInclude, ...set.map(g => g.venue)] });
    if (plan) return plan;
  }
  return dayWith(input);
}
/**
 * Picks areas first, then fills each one before moving on. For each area sequence it keeps the
 * best partial days at every step (a beam search), so it weighs whole days, not single places.
 */
function dayWith({ places, hoods, scoreOf, tasteOf = scoreOf, options: o, mustInclude = [], travelTime: tt = estimateTravel }: PlanInput): Plan | null {
  places = places.filter(p => p.kind !== 'stadium' || mustInclude.includes(p.id) || o.games?.[p.id]);
  const score = new Map(places.map((p) => [p.id, scoreOf(p) + (o.surprise ? (isUnexpected(p) ? ARC.surprise : 0) - ARC.known * p.fame : 0)]));
  const taste = new Map<Place, boolean>(), suits = (p: Place) => { let v = taste.get(p); if (v === undefined) taste.set(p, (v = tasteOf(p) >= SEARCH.least)); return v; };
  const required = places.filter(p => mustInclude.includes(p.id));
  if (mustInclude.length > ROUTE.maxStops || mustInclude.some(id => !required.some(p => p.id === id))) return null;
  const target = Math.max(stopTarget(o), mustInclude.length), num = new Map(places.map((p, i) => [p, i]));
  // The same legs come up thousands of times.
  const legs = new Map<LatLng, Map<LatLng, number>>(), slow = tt;
  tt = (a, b, m) => { let row = legs.get(a); if (!row) legs.set(a, (row = new Map())); let v = row.get(b); if (v === undefined) row.set(b, (v = slow(a, b, m))); return v; };
  const mustHoods = new Set(places.filter((p) => mustInclude.includes(p.id)).map((p) => p.hoodId));
  // The best few of each kind per neighborhood are enough to choose from.
  const pool = new Map<string, Place[]>(), strength = new Map<string, number>();
  const byArea = new Map<string, Place[]>();
  for (const p of places) {
    if (!byArea.has(p.hoodId)) byArea.set(p.hoodId, []);
    byArea.get(p.hoodId)!.push(p);
  }
  for (const h of hoods) {
    const kept: Record<string, number> = {}, here = byArea.get(h.id) ?? [], picky = here.filter((p) => !isMeal(p) && suits(p)).length >= SEARCH.enough;
    const mine = here.sort((a, b) => score.get(b.id)! - score.get(a.id)!).filter((p) => {
      // On a small budget, the cheap places to eat get a list of their own, or there'd be nowhere to afford dinner.
      const k = isMeal(p) ? (o.budget === 'low' && p.price < 2 ? 'cheap meal' : 'meal') : isSnack(p) ? 'snack' : p.category;
      return mustInclude.includes(p.id) || ((!picky || suits(p)) && (kept[k] = (kept[k] ?? 0) + 1) <= (isMeal(p) ? SEARCH.mealsPerArea : SEARCH.othersPerArea));
    });
    pool.set(h.id, mine);
    strength.set(h.id, mine.map((p) => score.get(p.id)!).sort((a, b) => b - a).slice(0, target).reduce((a, b) => a + b, 0));
  }
  // After dinner there's its own short list: the best of each sort of evening in the area.
  const late = hasEvening(o), evenings = new Map<string, Place[]>();
  const evening = (area: string) => {
    if (!evenings.has(area)) {
      const kept: Record<string, number> = {}, worth = (p: Place) => score.get(p.id)! * ROUTE.scoreWeight + timing(p, EVENING.dinner, o);
      evenings.set(area, (byArea.get(area) ?? []).filter((p) => nightOf(p) && suits(p) && p.close > EVENING.dinner && !p.closedDays.includes(o.weekday)).sort((a, b) => worth(b) - worth(a))
        .filter((p) => (kept[nightOf(p)!] = (kept[nightOf(p)!] ?? 0) + 1) <= SEARCH.eveningsPerArea));
    }
    return evenings.get(area)!;
  };
  // Look beyond the usual category shortlist for places a walk passes.
  const along = new Map<Place, Map<string, Place[]>>();
  const nearby = (walk: Place, area: string) => {
    if (!along.has(walk)) along.set(walk, new Map());
    const row = along.get(walk)!;
    if (!row.has(area)) {
      const options = (byArea.get(area) ?? []).filter(p => !p.path && !walk.waypoints?.includes(p.id) &&
        !pool.get(area)?.includes(p) && passingStop(walk, p));
      row.set(area, options.slice(0, 2));
    }
    return row.get(area)!;
  };
  let best: { s: State; v: number } | null = null;
  const reachable = within(hoods, o, tt);
  for (const seq of areaSequences(mustHoods.size ? hoods.filter(h => mustHoods.has(h.id) || reachable.includes(h)) : reachable, strength, mustHoods, o)) {
    if ([...mustHoods].some((h) => !seq.some((x) => x.id === h))) continue;
    const order = seq.map((h) => h.id);
    let beam: { s: State; v: number }[] = [{ s: begin(o), v: 0 }];
    for (let depth = 0; depth < target + EVENING.extra && beam.length; depth++) {
      const next = new Map<string, { s: State; v: number }>();
      for (const { s } of beam) {
        const owed = mealsNeeded(o).filter((m) => !s.stops.some((x) => x.meal === m)).length;
        const ahead = required.filter(p => isGame(p, o) && !s.places.includes(p)).length;
        // Once dinner's done, what's left is the evening.
        const dined = s.stops.findIndex((x) => x.meal === 'dinner'), night = late && dined >= 0;
        if (night ? s.stops.length - 1 - dined >= EVENING.most : depth >= target && !owed) continue;
        // Short stops can use up the day's number by mid-afternoon. One more gets them to dinner.
        const early = owed === 1 && !ahead && mealsNeeded(o).includes('dinner') && s.stops.some((x) => x.meal === 'lunch' || o.start > MEALS.lunch.to - 45) && s.t < MEALS.dinner.from - (depth < target - 1 ? 60 : 120) && depth < target;
        // Keep room for the meals, games and evening still to come, and money for them.
        const mealsOnly = !night && !early && target - s.places.length <= owed + ahead + (late && !ahead ? 1 : 0), unit = PRICE_USD[o.budget === 'low' ? 1 : 2], keep = (owed + (late && !night ? 1 : 0)) * unit;
        const i = s.areas.length ? order.indexOf(s.areas[s.areas.length - 1]) : -1;
        const from = night ? evening : (area: string) => pool.get(area)!, open = [...(i >= 0 ? from(order[i]) : []), ...(order[i + 1] ? from(order[i + 1]) : []), ...(night ? required : [])];
        const last = s.places[s.places.length - 1];
        if (!night && last && isWalk(last)) {
          open.push(...nearby(last, order[i]));
          if (order[i + 1]) open.push(...nearby(last, order[i + 1]));
        }
        for (const p of open) {
          if (!mustInclude.includes(p.id)) {
            if (mealsOnly && !isMeal(p)) continue;
            if (s.spend + PRICE_USD[p.price] + keep - (isMeal(p) && owed ? unit : 0) > budgetOf(o)) continue;
            if (!night && isTreat(p) && s.places.filter(isTreat).length >= ROUTE.maxTreats) continue;
            if (night ? s.places.some((x, k) => k > dined && nightOf(x) === nightOf(p)) : isSnack(p) ? s.places.some(isSnack) : !isMeal(p) && s.places.filter((x) => x.category === p.category).length >= ROUTE.maxPerCategory) continue;
            if (mustInclude.length && target - depth <= required.filter(x => !s.places.includes(x)).length) continue;
          }
          if (i >= 0 && p.hoodId !== order[i] && required.some(x => x.hoodId === order[i] && !s.places.includes(x))) continue;
          const n = visit(s, p, o, tt);
          if (!n) continue;
          const v = value(n, score, o, mustInclude);
          const key = n.places.map((x) => num.get(x)!).sort((a, b) => a - b).join() + '|' + num.get(p);
          if (!next.has(key) || next.get(key)!.v < v) next.set(key, { s: n, v });
        }
      }
      // Partial days that ended at different times, or with different meals eaten, aren't comparable
      // yet. Each such group keeps its own best, or short stops would crowd out days that reach dinner.
      const groups = new Map<string, { s: State; v: number }[]>();
      for (const b of [...next.values()].sort((x, y) => y.v - x.v)) {
        const key = `${b.s.stops.filter((x) => x.meal).length}/${Math.floor(b.s.t / 60)}`;
        const g = groups.get(key) ?? [];
        if (g.length < ROUTE.beamWidth) groups.set(key, [...g, b]);
      }
      beam = [...groups.values()].flat();
      // Only days that end having eaten properly can win outright.
      for (const b of beam) {
        if (mustInclude.some(id => !b.s.stops.some(stop => stop.placeId === id))) continue;
        const missed = mealsNeeded(o).filter((m) => !b.s.stops.some((x) => x.meal === m)).length;
        const v = b.v + ending(b.s.places, b.s.stops) - missed * ROUTE.missedMealPenalty - unused(b.s, o, tt) * ROUTE.unusedPenaltyPerMin;
        if (!best || v > best.v) best = { s: b.s, v };
      }
    }
  }
  if (!best) return null;
  return bestOrder(best.s.places, o, tt) ?? finish(best.s, o, tt);
}

/** Tries every legal order of a fixed set of stops and keeps the one with the least travel and waiting, unless a few more minutes give the day a better beginning or end. */
export function bestOrder(stops: Place[], o: DayOptions, tt: TravelTime = estimateTravel): Plan | null {
  let best: { s: State; cost: number } | null = null;
  const need = mealsNeeded(o), perMin = rulesFor(o).travelPenaltyPerMin;
  // The most shape these stops could still add, so hopeless orders are dropped early.
  const opens = o.start <= ARC.morningStart && stops.some((p) => COMFORTABLE.has(p.kind)) ? ARC.open : 0, rest = (o.surprise && stops.some(isUnexpected) ? ARC.explore : 0) + ARC.finish + stops.reduce((n, p) => n + bestTiming(p), 0);
  const costOf = (s: State) => finish(s, o, tt).travelTotal + s.wait * 0.3 + need.filter((m) => !s.stops.some((x) => x.meal === m)).length * 500 - (s.fit + shape(s.places, s.stops, o) + ending(s.places, s.stops)) / perMin;
  // The order they came in is usually close to the best, and starting from it rules most others out early.
  const given = stops.reduce<State | null>((s, p) => s && visit(s, p, o, tt), begin(o));
  if (given) best = { s: given, cost: costOf(given) };
  const walk = (s: State) => {
    if (best && s.travel + s.wait * 0.3 - ((s.places.length && !COMFORTABLE.has(s.places[0].kind) ? 0 : opens) + rest) / perMin >= best.cost) return;
    if (s.places.length === stops.length) {
      const cost = costOf(s);
      if (!best || cost < best.cost) best = { s, cost };
      return;
    }
    for (const p of stops) {
      const n = visit(s, p, o, tt);
      if (!n) continue;
      // Leaving an area with stops still in it can never be legal later.
      if (n.areas.length > s.areas.length && s.areas.length && stops.some((x) => x.hoodId === s.areas[s.areas.length - 1] && !s.places.includes(x))) continue;
      walk(n);
    }
  };
  walk(begin(o));
  return best ? finish((best as { s: State }).s, o, tt) : null;
}

/** Lays stops out in exactly this order, whatever it takes. Used once someone arranges the day themselves; `problems` says what doesn't work. */
export function layOut(stops: Place[], o: DayOptions, stays: Record<string, number> = {}, tt: TravelTime = estimateTravel): Plan {
  const plan = inOrder(stops, o, stays, tt, ROUTE.maxWait);
  // Holding dinner for a better time is only worth it if the rest of the evening still fits.
  return plan.stops.length && plan.stops[plan.stops.length - 1].leave > o.end ? inOrder(stops, o, stays, tt, 0) : plan;
}
function inOrder(stops: Place[], o: DayOptions, stays: Record<string, number>, tt: TravelTime, hold: number): Plan {
  let t = o.start, at = o.startPoint, travel = 0;
  const out: Stop[] = [];
  for (const p of stops) {
    const previous = stops[out.length - 1];
    const resume = (isGame(p, o) ? null : passingStop(previous, p, previous && stays[previous.id])) ?? undefined;
    if (resume) { t -= resume.remaining; out[out.length - 1].leave = t; }
    const go = resume ? resume.back : at ? tt(at, p, o.travel) : 0;
    let arrive = up5(t + go + (previous && !resume ? lingerOf(o) : 0));
    const game = o.games?.[p.id];
    if (game) arrive = Math.max(arrive, game.start);
    if (!game && arrive < p.open && p.open - arrive <= 60 && !p.closedDays.includes(o.weekday)) arrive = up5(p.open);
    // Nobody wants dinner at half past three. Leave a gap to wander instead.
    const ate = (m: Stop['meal']) => out.some((x) => x.meal === m), ready = t + go + (previous && !resume ? lingerOf(o) : 0);
    if (!game && isMeal(p)) {
      if (arrive < MEALS.lunch.from && MEALS.lunch.from - arrive <= 60 && !ate('lunch')) arrive = MEALS.lunch.from;
      else if (arrive >= MEALS.dinner.from - 120 && arrive <= MEALS.dinner.to && !ate('dinner')) arrive = Math.max(arrive, dinnerAt(ready, o, hold));
    }
    const meal = isMeal(p) ? (['lunch', 'dinner'] as const).find((m) => arrive >= MEALS[m].from - 30 && arrive <= MEALS[m].to + 45 && !ate(m)) : undefined;
    t = arrive + (game?.minutes ?? stays[p.id] ?? p.minutes); at = leavesAt(p); travel += go;
    out.push({ game, placeId: p.id, arrive, leave: t, travelFromPrev: go, meal, resume });
    if (resume) { t += resume.remaining + resume.back; at = leavesAt(previous); travel += resume.back; }
  }
  const travelToEnd = o.endPoint && at ? tt(at, o.endPoint, o.travel) : 0;
  return { stops: out, areas: [...new Set(stops.map((p) => p.hoodId))], spend: stops.reduce((s, p) => s + PRICE_USD[p.price], 0), travelToEnd, travelTotal: travel + travelToEnd };
}
/** What someone should know about a stop in a day they arranged themselves. */
export function problems(s: Stop, p: Place, o: DayOptions): string[] {
  const sure = p.hoursKnown ? '' : 'probably ';
  return [
    s.game ? (!fits(s.game, o) ? 'Event no longer fits this day.' : s.arrive !== s.game.start ? `It starts at ${clock(s.game.start)}, before you’d get there` : '') : p.closedDays.includes(o.weekday) ? `${p.hoursKnown ? 'Closed' : 'Probably closed'} that day` : s.arrive < p.open ? `It ${sure}opens at ${clock(p.open)}` : s.leave > p.close ? `It ${sure}closes at ${clock(p.close)}` : '',
    s.leave > o.end ? (s.game && runsLate(s.game, o) ? `Ends around ${clock(s.leave)}, after your ${clock(o.end)} finish` : 'Runs past the end of your day') : '',
    s.travelFromPrev > 45 ? `A long way from the stop before: ${s.travelFromPrev} min` : '',
  ].filter(Boolean);
}
/** Where a new stop adds the least travel. Dinner places prefer the evening end of the day. */
export function insertAt(stops: Place[], p: Place, o: DayOptions, tt: TravelTime = estimateTravel) {
  let best = { i: stops.length, cost: Infinity };
  for (let i = 0; i <= stops.length; i++) {
    const plan = layOut([...stops.slice(0, i), p, ...stops.slice(i)], o, {}, tt), bad = plan.stops.reduce((n, s) => n + problems(s, s.placeId === p.id ? p : stops.find((x) => x.id === s.placeId)!, o).length, 0);
    const cost = plan.travelTotal + bad * 60 + (isMeal(p) && !plan.stops[i].meal ? 40 : 0);
    if (cost < best.cost) best = { i, cost };
  }
  return best.i;
}

/** Replacements for one stop that still make a legal day, best first. */
export function alternatives(plan: Plan, index: number, input: PlanInput, limit = 4) {
  const { places, scoreOf, options, travelTime } = input;
  const byId = new Map(places.map((p) => [p.id, p]));
  const current = plan.stops.map((s) => byId.get(s.placeId)!);
  const out = current[index];
  return places
    .filter((p) => (p.kind !== 'stadium' || options.games?.[p.id]) && !current.includes(p) && plan.areas.includes(p.hoodId) && isMeal(p) === isMeal(out))
    .map((p) => ({ place: p, rank: scoreOf(p) + (p.category === out.category ? 15 : 0) + (p.hoodId === out.hoodId ? 10 : 0) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 14)
    .flatMap(({ place }) => {
      const next = bestOrder(current.map((c, i) => (i === index ? place : c)), options, travelTime);
      return next ? [{ place, plan: next }] : [];
    })
    .slice(0, limit);
}
/** Liked places the plan had to leave out because they're in another part of town. */
export function leftFar(plan: Plan, liked: Place[]) {
  return liked.filter((p) => !plan.areas.includes(p.hoodId));
}
/** The neighborhoods with the most to do for this person, best first. */
export function strongAreas(places: Place[], hoods: Hood[], scoreOf: (p: Place) => number, n: number) {
  const by = new Map<string, number[]>();
  for (const p of places) {
    if (!by.has(p.hoodId)) by.set(p.hoodId, []);
    by.get(p.hoodId)!.push(scoreOf(p));
  }
  const worth = (h: Hood) => (by.get(h.id) ?? []).sort((a, b) => b - a).slice(0, 7).reduce((a, b) => a + b, 0);
  return hoods.map((h) => ({ h, w: worth(h) })).sort((a, b) => b.w - a.w).slice(0, n).map((x) => x.h);
}
export const isShow = (p: Place) => p.category === 'movies' || p.category === 'stage' || /\btheat(?:er|re)s?\b/i.test(p.name);

/** A varied deck: takes turns between neighborhoods, and between categories within each. */
export function buildDeck(places: Place[], scoreOf: (p: Place) => number, size: number, walks = places.filter(isWalk), areaPlaces = places) {
  // Mix walks into the same deal as venues, even if their neighborhoods rank lower.
  const candidates = walkingRoutes(walks, Infinity, false);
  const featured = candidates.slice(0, size >= 9 ? 2 : size >= 3 ? 1 : 0);
  const lanes = new Map<string, Place[]>();
  places.filter(p => !isWalk(p)).map((p) => ({ p, s: scoreOf(p) })).sort((a, b) => b.s - a.s).forEach(({ p }) => {
    if (!lanes.has(p.hoodId)) lanes.set(p.hoodId, []);
    lanes.get(p.hoodId)!.push(p);
  });
  const used: Record<string, number> = {};
  let showDealt = false;
  const deck: Place[] = [];
  while (deck.length < size && [...lanes.values()].some((l) => l.length)) {
    for (const lane of lanes.values()) {
      if (showDealt) {
        for (let i = lane.length - 1; i >= 0; i--) if (isShow(lane[i])) lane.splice(i, 1);
      }
      if (!lane.length || deck.length >= size) continue;
      const fewest = Math.min(...lane.map((p) => used[p.category] ?? 0));
      const [p] = lane.splice(lane.findIndex((x) => (used[x.category] ?? 0) === fewest), 1);
      used[p.category] = (used[p.category] ?? 0) + 1;
      if (isShow(p)) showDealt = true;
      deck.push(p);
    }
  }
  for (const p of featured) {
    if (deck.length + featured.length <= size) break;
    const sameArea = deck.findIndex(x => x.hoodId === p.hoodId);
    deck.splice(sameArea < 0 ? deck.length - 1 : sameArea, 1);
  }
  featured.forEach((p, i) => deck.splice(i ? 7 : 2, 0, p));
  for (const p of candidates.slice(featured.length)) {
    if (deck.length >= size) break;
    deck.push(p);
  }
  // These attractions are often outside the most popular neighborhoods.
  if (size >= 10) {
    for (const [kind, slot] of [['aquarium', 4], ['zoo', 9]] as const) {
      if (deck.some(p => p.kind === kind)) continue;
      const [pick] = areaPlaces.filter(p => p.kind === kind && !isShow(p))
        .sort((a, b) => b.fame - a.fame || scoreOf(b) - scoreOf(a));
      if (!pick) continue;
      const index = deck.findIndex((p, i) => i >= slot && !p.path && p.kind !== 'zoo' && p.kind !== 'aquarium');
      if (index >= 0) deck[index] = pick;
      else if (deck.length < size) deck.push(pick);
    }
  }
  return deck.slice(0, size);
}
export const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
