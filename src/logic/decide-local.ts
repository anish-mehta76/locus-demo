import { tally, type Answer, type Dealt, type Decision, type Outing, type Stage, type Summary, type Votes } from './decide';

/** A decision that lives on this device only: with sample friends, or passed from hand to hand. The rules match the database's. */
export type LocalPerson = { id: string; name: string; answer?: Answer; votes: Votes; favorite?: string };
export type Local = {
  id: string; mode: 'sample' | 'pass'; /** The account it was made under, or "device". */ owner: string; cityId: string; outing: Outing; title: string | null; day: string | null;
  stage: Stage; round: number; people: LocalPerson[]; deck: string[]; dealt: string[]; gave: Dealt['gave']; limits: Decision['limits'];
  matches: string[]; almost: string[]; close: string[]; place: string | null; at: number; stageAt: number;
};
export const LASTS = 14 * 864e5;
export type NewLocal = Pick<Local, 'mode' | 'owner' | 'cityId' | 'outing' | 'title' | 'day'> & { people: Omit<LocalPerson, 'votes'>[] };
export const startLocal = ({ people, ...x }: NewLocal, now = Date.now()): Local => ({ ...x, id: `${x.mode}-${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`, stage: 'asking', round: 0, people: people.map((p) => ({ ...p, votes: {} })), deck: [], dealt: [], gave: [], limits: {}, matches: [], almost: [], close: [], place: null, at: now, stageAt: now });
const change = (l: Local, who: string, p: Partial<LocalPerson>): Local => ({ ...l, people: l.people.map((x) => (x.id === who ? { ...x, ...p } : x)) });
export const doneSwiping = (l: Local, p: LocalPerson) => l.deck.every((id) => p.votes[id]);

export const localAnswer = (l: Local, who: string, answer: Answer): Local => (l.stage === 'asking' || l.stage === 'picking' ? change(l, who, { answer }) : l);
export function localDeal(l: Local, forRound: number, { ids, gave }: Dealt, now = Date.now()): Local {
  if (forRound !== l.round + 1 || (l.stage !== 'asking' && l.stage !== 'picking')) return l;
  const answers = l.people.flatMap((p) => p.answer ?? []), caps = answers.flatMap((a) => a.budget ?? []);
  return { ...l, stage: 'swiping', stageAt: now, round: forRound, deck: ids, dealt: [...new Set([...l.dealt, ...ids])], gave, limits: gave.length ? { budget: caps.length ? Math.min(...caps) : null, areas: [...new Set(answers.flatMap((a) => a.areas))].sort() } : {}, matches: [], almost: [], close: [], people: l.people.map((p) => ({ ...p, votes: {}, favorite: undefined })) };
}
/** Adds someone's swipes; null takes one back. When the last person finishes, works out the results and forgets every swipe. `others` answers for sample friends. */
export function localVote(l: Local, who: string, picks: Record<string, Votes[string] | null>, others?: (p: LocalPerson) => Votes, now = Date.now()): Local {
  const me = l.people.find((p) => p.id === who);
  if (l.stage !== 'swiping' || !me) return l;
  const votes = { ...me.votes };
  for (const [id, v] of Object.entries(picks)) if (!v) delete votes[id]; else if (l.deck.includes(id)) votes[id] = v;
  let next = change(l, who, { votes });
  if (others && doneSwiping(next, { ...me, votes })) next = { ...next, people: next.people.map((p) => (p.id === who ? p : { ...p, votes: others(p) })) };
  if (!next.people.every((p) => doneSwiping(next, p))) return next;
  return { ...next, ...tally(next.deck, next.people.map((p) => p.votes)), stage: 'picking', stageAt: now, people: next.people.map((p) => ({ ...p, votes: {} })) };
}
export const localFavor = (l: Local, who: string, favorite: string | null): Local => (l.stage === 'picking' && (!favorite || [...l.matches, ...l.almost].includes(favorite)) ? change(l, who, { favorite: favorite ?? undefined }) : l);
export const localSettle = (l: Local, place: string, now = Date.now()): Local => (l.stage === 'picking' && [...l.matches, ...l.almost].includes(place) ? { ...l, stage: 'settled', stageAt: now, place, people: l.people.map(({ id, name }) => ({ id, name, votes: {} })) } : l);

const seats = (l: Local, me?: string) => l.people.map((p, i) => ({ id: p.id, name: p.name, username: null, me: p.id === me, starter: i === 0, state: 'in', answered: l.stage === 'settled' || !!p.answer, finished: l.stage === 'picking' || l.stage === 'settled' || (l.stage === 'swiping' && doneSwiping(l, p)), picked: !!p.favorite }));
/** The same shape a shared decision has, from one person's side, so the same screens can show both. */
export function localView(l: Local, me: string): Decision {
  const mine = l.people.find((p) => p.id === me), tallies: Record<string, number> = {};
  if (mine?.favorite) l.people.forEach((p) => { if (p.favorite) tallies[p.favorite] = (tallies[p.favorite] ?? 0) + 1; });
  const { id, mode, cityId, outing, title, day, stage, round, deck, dealt, limits, matches, almost, close, place } = l;
  return { id, mode, cityId, outing, title, day, stage, round, deck, dealt, limits, matches, almost, close, place, relaxed: l.gave, myState: 'in', starting: true, canMove: true, people: seats(l, me), tallies, mine: { answer: mine?.answer ?? null, favorite: mine?.favorite ?? null, votes: mine?.votes ?? {} } };
}
export const localSummary = (l: Local): Summary => ({ id: l.id, cityId: l.cityId, outing: l.outing, title: l.title, day: l.day, stage: l.stage, myState: 'in', starting: true, place: l.place, at: l.stageAt, by: null, people: seats(l, l.mode === 'sample' ? l.people[0].id : undefined) });
