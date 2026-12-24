import { BUDGETS, MEALS, PRICE_USD, ROUTE } from '@/config/rules';
import type { Hood, LatLng, Place, TravelMode } from '@/types';
import { estimateTravel, km, type TravelTime } from './geo';

export type DayOptions = {
  start: number; end: number; weekday: number; budget: keyof typeof BUDGETS; travel: TravelMode;
  startPoint?: LatLng; endPoint?: LatLng;
};
export type Stop = { placeId: string; arrive: number; leave: number; travelFromPrev: number; meal?: 'lunch' | 'dinner' };
export type Plan = { stops: Stop[]; areas: string[]; travelTotal: number; travelToEnd: number; spend: number };
export type PlanInput = { places: Place[]; hoods: Hood[]; scoreOf: (p: Place) => number; options: DayOptions; mustInclude?: string[]; travelTime?: TravelTime };

const SNACKS = ['coffee', 'bakery', 'dessert'];
export const isMeal = (p: Place) => p.category === 'food' && !SNACKS.includes(p.kind);
const isSnack = (p: Place) => p.category === 'food' && SNACKS.includes(p.kind);
const up5 = (n: number) => Math.ceil(n / 5) * 5;

type State = { t: number; at?: LatLng; stops: Stop[]; places: Place[]; areas: string[]; travel: number; wait: number; spend: number };
const budgetOf = (o: DayOptions) => BUDGETS[o.budget];
const travelCap = (o: DayOptions) => (o.end - o.start) * ROUTE.maxTravelShare;

/** Adds a stop if every rule allows it; otherwise returns null. The single source of truth for "is this plan possible". */
function visit(s: State, p: Place, o: DayOptions, tt: TravelTime): State | null {
  if (s.places.includes(p) || p.closedDays.includes(o.weekday)) return null;
  const area = s.areas[s.areas.length - 1];
  if (p.hoodId !== area && s.areas.includes(p.hoodId)) return null; // never go back
  const go = s.at ? tt(s.at, p, o.travel) : 0;
  if (s.stops.length && go > ROUTE.maxLegMinutes) return null;
  let at = up5(Math.max(s.t + go, p.open));
  let meal: Stop['meal'];
  if (isMeal(p)) {
    const had = s.stops.map((x) => x.meal);
    const slot = (['lunch', 'dinner'] as const).find((m) => !had.includes(m) && at <= MEALS[m].to && at >= MEALS[m].from - ROUTE.maxWait);
    if (!slot) return null;
    at = Math.max(at, MEALS[slot].from);
    meal = slot;
  }
  const wait = at - s.t - go;
  if (wait > ROUTE.maxWait) return null;
  const leave = at + p.minutes;
  const home = o.endPoint ? tt(p, o.endPoint, o.travel) : 0;
  const travel = s.travel + go;
  const spend = s.spend + PRICE_USD[p.price];
  if (leave > p.close || leave + home > o.end || travel + home > travelCap(o) || spend > budgetOf(o)) return null;
  return {
    t: leave, at: p, travel, spend, wait: s.wait + wait, places: [...s.places, p],
    stops: [...s.stops, { placeId: p.id, arrive: at, leave, travelFromPrev: go, meal }],
    areas: p.hoodId === area ? s.areas : [...s.areas, p.hoodId],
  };
}
const begin = (o: DayOptions): State => ({ t: o.start, at: o.startPoint, stops: [], places: [], areas: [], travel: 0, wait: 0, spend: 0 });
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
    const k = isMeal(p) ? 'meal' : p.category;
    seen[k] = (seen[k] ?? 0) + 1;
    v += score.get(p.id)! * ROUTE.scoreWeight - (k !== 'meal' ? (seen[k] - 1) * ROUTE.repeatCategoryPenalty : 0) + (must.includes(p.id) ? 1000 : 0);
  }
  for (const m of mealsNeeded(o)) if (s.t > MEALS[m].to && !s.stops.some((x) => x.meal === m)) v -= ROUTE.missedMealPenalty;
  return v - s.travel * ROUTE.travelPenaltyPerMin - s.wait * ROUTE.waitPenaltyPerMin - Math.max(0, s.areas.length - 1) * ROUTE.extraAreaPenalty;
}
function areaSequences(hoods: Hood[]): Hood[][] {
  const out: Hood[][] = [];
  const grow = (seq: Hood[]) => {
    out.push(seq);
    if (seq.length < ROUTE.maxAreas) for (const h of hoods) if (!seq.includes(h) && km(seq[seq.length - 1], h) <= ROUTE.neighborKm) grow([...seq, h]);
  };
  hoods.forEach((h) => grow([h]));
  return out;
}
export const stopTarget = (o: DayOptions) => Math.max(2, Math.min(ROUTE.maxStops, Math.round((o.end - o.start) / ROUTE.minutesPerStop)));

/**
 * Picks areas first, then fills each one before moving on. For each area sequence it keeps the
 * best partial days at every step (a beam search), so it weighs whole days, not single places.
 */
export function planDay({ places, hoods, scoreOf, options: o, mustInclude = [], travelTime: tt = estimateTravel }: PlanInput): Plan | null {
  const score = new Map(places.map((p) => [p.id, scoreOf(p)]));
  const target = stopTarget(o);
  const mustHoods = new Set(places.filter((p) => mustInclude.includes(p.id)).map((p) => p.hoodId));
  let best: { s: State; v: number } | null = null;
  for (const seq of areaSequences(hoods)) {
    if ([...mustHoods].some((h) => !seq.some((x) => x.id === h))) continue;
    const order = seq.map((h) => h.id);
    let beam: { s: State; v: number }[] = [{ s: begin(o), v: 0 }];
    for (let depth = 0; depth < target && beam.length; depth++) {
      const next = new Map<string, { s: State; v: number }>();
      for (const { s } of beam) {
        const owed = mealsNeeded(o).filter((m) => !s.stops.some((x) => x.meal === m)).length;
        const mealsOnly = target - s.places.length <= owed; // keep room for meals still to come
        const i = s.areas.length ? order.indexOf(s.areas[s.areas.length - 1]) : -1;
        for (const p of places) {
          const j = order.indexOf(p.hoodId);
          if (j < 0 || (j !== i && j !== i + 1) || (mealsOnly && !isMeal(p))) continue;
          if (isSnack(p) ? s.places.some(isSnack) : !isMeal(p) && s.places.filter((x) => x.category === p.category).length >= ROUTE.maxPerCategory) continue;
          const n = visit(s, p, o, tt);
          if (!n) continue;
          const v = value(n, score, o, mustInclude);
          const key = n.places.map((x) => x.id).sort().join() + p.id;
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
        const missed = mealsNeeded(o).filter((m) => !b.s.stops.some((x) => x.meal === m)).length;
        const v = b.v - missed * ROUTE.missedMealPenalty - Math.max(0, o.end - b.s.t - 45) * ROUTE.unusedPenaltyPerMin;
        if (!best || v > best.v) best = { s: b.s, v };
      }
    }
  }
  if (!best) return null;
  return bestOrder(best.s.places, o, tt) ?? finish(best.s, o, tt);
}

/** Tries every legal order of a fixed set of stops and keeps the one with the least travel and waiting. */
export function bestOrder(stops: Place[], o: DayOptions, tt: TravelTime = estimateTravel): Plan | null {
  let best: { s: State; cost: number } | null = null;
  const need = mealsNeeded(o);
  const walk = (s: State) => {
    if (best && s.travel >= best.cost) return;
    if (s.places.length === stops.length) {
      const missed = need.filter((m) => !s.stops.some((x) => x.meal === m)).length;
      const cost = finish(s, o, tt).travelTotal + s.wait * 0.3 + missed * 500;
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

/** Replacements for one stop that still make a legal day, best first. */
export function alternatives(plan: Plan, index: number, input: PlanInput, limit = 4) {
  const { places, scoreOf, options, travelTime } = input;
  const byId = new Map(places.map((p) => [p.id, p]));
  const current = plan.stops.map((s) => byId.get(s.placeId)!);
  const out = current[index];
  return places
    .filter((p) => !current.includes(p) && plan.areas.includes(p.hoodId) && isMeal(p) === isMeal(out))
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
/** A varied deck: takes turns between neighborhoods, and between categories within each. */
export function buildDeck(places: Place[], scoreOf: (p: Place) => number, size: number) {
  const lanes = new Map<string, Place[]>();
  [...places].sort((a, b) => scoreOf(b) - scoreOf(a)).forEach((p) => lanes.set(p.hoodId, [...(lanes.get(p.hoodId) ?? []), p]));
  const used: Record<string, number> = {};
  const deck: Place[] = [];
  while (deck.length < size && [...lanes.values()].some((l) => l.length)) {
    for (const lane of lanes.values()) {
      if (!lane.length || deck.length >= size) continue;
      const fewest = Math.min(...lane.map((p) => used[p.category] ?? 0));
      const [p] = lane.splice(lane.findIndex((x) => (used[x.category] ?? 0) === fewest), 1);
      used[p.category] = (used[p.category] ?? 0) + 1;
      deck.push(p);
    }
  }
  return deck;
}
export const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
