import type { Place, Swipe } from '@/types';
import { wrongWith } from './day-pages';
import { joined } from './decide';
import { alternatives, isMeal, layOut, type DayOptions, type Plan, type PlanInput } from './itinerary';

/** A saved day sent to friends, who say yes or no to each stop. It's a copy: the sender's plan only changes when they apply the result. */
export const LIMITS = { people: 9, stops: 20, days: 30 };
export type Pick = { yes: boolean; /** Somewhere to go instead, with a no. */ instead?: string };
export type SentStop = { placeId: string; arrive: number; leave: number; travel: number; /** A game or a tour: what it's called. */ event?: string };
export type Voter = { id: string; name: string; username: string | null; me: boolean; /** Left. Only the sender is told. */ out: boolean; picks: Record<string, Pick> };
export type SentOptions = Omit<DayOptions, 'startPoint' | 'endPoint' | 'games' | 'cuisines' | 'company' | 'surprise'>;
export type Stage = 'open' | 'closed' | 'settled';
export type DayVote = {
  id: string; cityId: string; title: string; options: SentOptions; stops: SentStop[]; /** The day as it turned out. */ final: SentStop[] | null; stage: Stage;
  starting: boolean; /** Which of their plans it was. Only the sender is told. */ tripId: string | null; by: { id: string; name: string; username: string | null }; people: Voter[]; endsAt?: string;
};
export type Summary = { id: string; cityId: string; title: string; day: string | null; stage: Stage; starting: boolean; tripId: string | null; at: string | number; by: string; stops: number; /** How many stops you've voted on. Null on your own. */ mine: number | null; people: number; /** Voted on everything. */ done: number };

/** What friends are sent. Where the day starts and ends stays behind, and so does the trip from the start, which would hint at it. */
export const packStops = (plan: Plan): SentStop[] => plan.stops.map((s, i) => ({ placeId: s.placeId, arrive: s.arrive, leave: s.leave, travel: i ? s.travelFromPrev : 0, ...(s.game && { event: s.game.name }) }));
export const packOptions = ({ start, end, weekday, budget, travel, scope, date }: DayOptions): SentOptions => ({ start, end, weekday, budget, travel, ...(scope && { scope }), ...(date && { date }) });

export type Tally = { stop: SentStop; yes: Voter[]; no: Voter[]; /** Places suggested instead, most wanted first. */ ideas: { placeId: string; by: Voter[] }[]; /** More said no than yes. */ unkeen: boolean };
export function tally(v: Ballots): Tally[] {
  const voters = v.people.filter((p) => !p.out);
  return v.stops.map((stop) => {
    const said = (yes: boolean) => voters.filter((p) => p.picks[stop.placeId]?.yes === yes), no = said(false), yes = said(true), by = new Map<string, Voter[]>();
    no.forEach((p) => { const x = p.picks[stop.placeId].instead; if (x) by.set(x, [...(by.get(x) ?? []), p]); });
    return { stop, yes, no, unkeen: no.length > yes.length, ideas: [...by].map(([placeId, who]) => ({ placeId, by: who })).sort((a, b) => b.by.length - a.by.length) };
  });
}
type Ballots = { stops: SentStop[]; people: Voter[] };
export const finished = (v: Ballots, p: Voter) => v.stops.every((s) => p.picks[s.placeId]);
export const nameOf = (p: Voter) => (p.me ? 'You' : p.name);
/** "Ana and Ben haven't finished", or nothing once they all have. */
export function waitingLine(v: Ballots): string {
  const left = v.people.filter((p) => !p.out && !finished(v, p)).map(nameOf).sort((a, b) => Number(b === 'You') - Number(a === 'You'));
  return !left.length ? '' : left.length > 3 ? `${left.length} people still have stops to vote on.` : `${joined(left)} still ${left.length === 1 && left[0] !== 'You' ? 'has' : 'have'} stops to vote on.`;
}
export const sumUp = (v: DayVote): Summary => ({ id: v.id, cityId: v.cityId, title: v.title, day: v.options.date ?? null, stage: v.stage, starting: v.starting, tripId: v.tripId, at: 0, by: v.by.name, stops: v.stops.length, mine: null, people: v.people.filter((p) => !p.out).length, done: v.people.filter((p) => !p.out && finished(v, p)).length });
/** How one is going, in a few words. `mine` means it's your turn. */
export function voteLine(s: Summary): { mine: boolean; line: string } {
  if (s.stage === 'settled') return { mine: false, line: 'Settled' };
  if (s.stage === 'closed') return s.starting ? { mine: true, line: 'Voting has stopped. See what they said' } : { mine: false, line: 'Voting has stopped' };
  if (!s.starting) { const left = s.stops - (s.mine ?? 0); return left > 0 ? { mine: true, line: s.mine ? `${left} ${left === 1 ? 'stop' : 'stops'} left to vote on` : `${s.by} wants your vote` } : { mine: false, line: 'You’ve voted' }; }
  if (!s.people) return { mine: true, line: 'Nobody is voting yet' };
  return s.done >= s.people ? { mine: true, line: s.people === 1 ? 'Your friend has voted' : 'Everyone has voted' } : { mine: false, line: `${s.done} of ${s.people} ${s.people === 1 ? 'friend has' : 'friends have'} voted` };
}

/** Places that could take one stop's spot, best first. A long day is too slow to try in every order, so there the closest match by taste goes in the same slot. */
export function nearby(plan: Plan, index: number, input: PlanInput, limit = 4): Place[] {
  const { places, scoreOf, options } = input, list = plan.stops.flatMap((s) => places.find((p) => p.id === s.placeId) ?? []), out = list[index];
  if (!out || list.length !== plan.stops.length) return [];
  const neat = list.length <= 7 ? alternatives(plan, index, input, limit).map((x) => x.place) : [];
  if (neat.length) return neat;
  return places.filter((p) => p.kind !== 'stadium' && !list.includes(p) && plan.areas.includes(p.hoodId) && isMeal(p) === isMeal(out))
    .map((p) => ({ p, v: scoreOf(p) + (p.kind === out.kind ? 15 : 0) + (p.hoodId === out.hoodId ? 10 : 0) })).sort((a, b) => b.v - a.v).slice(0, limit).map((x) => x.p);
}

/** The parts of a saved plan this changes. */
export type Day = { plan: Plan; options: DayOptions; must: string[]; stays?: Record<string, number>; own?: boolean };
export type Choice = { placeId: string; /** Why it can only be kept or taken out: its time is fixed, or they marked it. */ fixed?: 'event' | 'must'; /** What could go there instead, best first. */ swaps: Place[]; /** A place to swap in, or what to do. */ go: string | 'drop' | 'keep' };
/** Times for a day in the order it's in, and everything wrong with each stop. */
export function laid(d: Timed, list: Place[]) { const plan = layOut(list, d.options, d.stays); return { plan, wrong: plan.stops.map((s, i) => wrongWith(s, list[i], d.options)) }; }
type Timed = { options: DayOptions; stays?: Record<string, number> };
/**
 * What to do about each stop the group isn't keen on, for the sender to go over. It works on the plan as it is now, so a stop that has
 * since gone is skipped and one they've added is left alone.
 */
export function choicesFor(v: Ballots, d: Day, input: PlanInput): Choice[] {
  const list = d.plan.stops.map((s) => input.places.find((p) => p.id === s.placeId)!);
  if (list.some((p) => !p)) return [];
  const taken = new Set([...list.map((p) => p.id), ...v.stops.map((s) => s.placeId) /* they've had a vote already */]), bad = tally(v).filter((t) => t.unkeen);
  return list.flatMap((p, i): Choice[] => {
    const said = bad.find((t) => t.stop.placeId === p.id);
    if (!said) return [];
    if (d.plan.stops[i].game) return [{ placeId: p.id, fixed: 'event', swaps: [], go: 'keep' }];
    if (d.must.includes(p.id)) return [{ placeId: p.id, fixed: 'must', swaps: [], go: 'keep' }];
    const ideas = said.ideas.flatMap((x) => input.places.find((q) => q.id === x.placeId) ?? []), free = [...new Set([...ideas, ...nearby(d.plan, i, input)])].filter((q) => !taken.has(q.id));
    // A friend's own idea comes first, unless it would be shut or break the day and something else wouldn't.
    const swaps = free.map((q, n) => ({ q, n, wrong: laid(d, list.map((x, k) => (k === i ? q : x))).wrong.flat().length })).sort((a, b) => a.wrong - b.wrong || a.n - b.n).map((x) => x.q).slice(0, 4);
    if (swaps[0]) taken.add(swaps[0].id);
    return [{ placeId: p.id, swaps, go: swaps[0]?.id ?? 'drop' }];
  });
}
/** The day with those choices made and its times worked out again. Null when nothing would be left of it. */
export function applyVote<D extends Day>(d: D, choices: Choice[], place: (id: string) => Place | undefined): D | null {
  const of = new Map(choices.map((c) => [c.placeId, c.go]));
  if (!choices.some((c) => c.go !== 'keep')) return d;
  const gone = new Set(choices.filter((c) => c.go !== 'keep').map((c) => c.placeId)), list: Place[] = [];
  for (const s of d.plan.stops) {
    const go = of.get(s.placeId) ?? 'keep', p = go === 'drop' ? undefined : place(go === 'keep' ? s.placeId : go);
    if (p && !list.includes(p)) list.push(p);
  }
  if (!list.length) return null;
  // A game that's been taken out shouldn't come back the next time the day is built.
  const games = d.options.games && Object.fromEntries(Object.entries(d.options.games).filter(([id]) => !gone.has(id))), options = { ...d.options, ...(games && { games }) };
  return { ...d, options, must: d.must.filter((id) => !gone.has(id)), own: true, plan: laid({ options, stays: d.stays }, list).plan };
}

/** How a sample friend votes: by their made-up taste, with one idea each for somewhere better. */
export function sampleBallot(stops: Place[], says: (p: Place) => Swipe, idea: (i: number) => Place | undefined): Record<string, Pick> {
  let told = false;
  return Object.fromEntries(stops.map((p, i): [string, Pick] => {
    const yes = says(p) !== 'dislike', better = yes || told ? undefined : idea(i);
    if (better) told = true;
    return [p.id, { yes, ...(better && { instead: better.id }) }];
  }));
}
