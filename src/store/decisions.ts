import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { place } from '@/data';
import { call } from '@/data/account';
import { sampleUser } from '@/data/people';
import { drawOne, pollGap, sampleVote, type Answer, type Dealt, type Decision, type Mix, type Outing, type Summary, type Votes } from '@/logic/decide';
import { LASTS, localAnswer, localDeal, localFavor, localSettle, localSummary, localView, localVote, startLocal, type Local, type NewLocal } from '@/logic/decide-local';
import type { Swipe } from '@/types';
import { useStore } from '.';
import { storage } from './storage';

/**
 * Deciding together. With an account the group lives in the database, and only what each person may see comes back.
 * Sample friends and "Pass the phone" live on this device. Swiping here never touches anyone's own saved swipes or taste.
 */
type Picks = Record<string, Swipe | null>;
type Saved = { local: Local[]; /** Swipes not in the database yet, by account and decision, so closing the app or losing signal loses none. */ waiting: Record<string, { round: number; picks: Picks }>; /** Already celebrated here. */ cheered: string[] };
export const useSaved = create<Saved>()(persist((): Saved => ({ local: [], waiting: {}, cheered: [] }), { name: 'locus-decisions', storage: createJSONStorage(() => storage) }));
/** What the database last said. In memory only. Null means it's over, or was never yours to see. */
type Live = { by: Record<string, Decision | null>; list: Summary[] | null; failed: boolean; /** Decisions whose last swipes haven't gone through. */ unsaved: Record<string, boolean> };
const nothing: Live = { by: {}, list: null, failed: false, unsaved: {} };
export const useLive = create<Live>()(() => nothing);

const owner = () => useStore.getState().account?.owner, holder = () => owner() ?? 'device';
export const onDevice = (id: string) => /^(sample|pass)-/.test(id);
const put = (id: string, d: Decision | null) => useLive.setState((s) => ({ by: { ...s.by, [id]: d } }));
// Signing out or starting over takes this along.
useStore.subscribe((now, was) => {
  const left = was.account?.owner !== now.account?.owner;
  if (left) useLive.setState(nothing, true);
  if (!(was.onboarded && !now.onboarded) && !(left && was.account)) return;
  const who = was.account?.owner ?? 'device', { local, waiting } = useSaved.getState();
  useSaved.setState({ local: local.filter((l) => l.owner !== who), waiting: Object.fromEntries(Object.entries(waiting).filter(([k]) => !k.startsWith(`${who}|`))) });
});

const setLocal = (id: string, f: (l: Local) => Local) => useSaved.setState((s) => ({ local: s.local.map((l) => (l.id === id ? f(l) : l)) }));
const findLocal = (id: string) => useSaved.getState().local.find((l) => l.id === id);

/** What the database tells everyone, and what it adds once they're in. */
type Always = 'id' | 'cityId' | 'outing' | 'title' | 'day' | 'stage' | 'round' | 'myState' | 'starting' | 'people';
type Told = Pick<Decision, Always> & Partial<Omit<Decision, Always | 'mode'>>;
/** Goes up with every change made here, so an answer that set off before one can't undo it on screen. */
let turn = 0;
export async function loadDecision(id: string) {
  const who = owner(), at = turn, r = await call<Told | null>('read_decision', { which: id });
  if (owner() !== who || at !== turn) return;
  // Someone who hasn't said yes yet is told less, so fill in the rest.
  put(id, r && { canMove: false, deck: [], dealt: [], relaxed: [], limits: {}, matches: [], almost: [], close: [], tallies: {}, place: null, mine: { answer: null, favorite: null, votes: {} }, ...r, mode: 'real' });
}
export async function loadDecisions() {
  const who = owner();
  if (!who) return;
  try { const list = await call<Summary[]>('my_decisions'); if (owner() === who) useLive.setState({ list, failed: false }); }
  catch { if (owner() === who) useLive.setState({ failed: true }); }
}
/** Shows a change at once, makes it in the database, then reads back what's true. Puts things back if it didn't go through. */
async function act<T>(id: string, fn: string, args: object, show?: (d: Decision) => Decision): Promise<T> {
  const was = useLive.getState().by[id];
  turn++;
  if (was && show) put(id, show(was));
  try { const r = await call<T>(fn, args); turn++; await loadDecision(id).catch(() => undefined); return r; }
  catch (e) { turn++; if (was && show) put(id, was); throw e; }
}

/** Joins from a link's code. Gives back the decision's id, or null if the code no longer works. */
export async function joinDecision(code: string): Promise<string | null> {
  const id = await call<string | null>('join_decision', { with_code: code });
  if (id) { turn++; await loadDecision(id).catch(() => undefined); }
  return id;
}
/** Null when they already have too many going. */
export const startDecision = (x: { cityId: string; outing: Outing; title: string | null; day: string | null; friends: string[] }) =>
  call<string | null>('start_decision', { in_city: x.cityId, kind: x.outing, called: x.title, on_day: x.day, with_friends: x.friends });
export function startOnDevice(x: Omit<NewLocal, 'owner'>) {
  const l = startLocal({ ...x, owner: holder() });
  useSaved.setState((s) => ({ local: [l, ...s.local.filter((o) => Date.now() - o.at < LASTS)].slice(0, 20) }));
  return l.id;
}

/** `who` matters only on a phone being passed around, or for the person using this one. */
export async function answer(id: string, a: Answer, who = 'me') {
  if (onDevice(id)) return setLocal(id, (l) => localAnswer(l, who, a));
  if (!(await act<boolean>(id, 'answer_decision', { which: id, a }, (d) => ({ ...d, mine: { ...d.mine, answer: a }, people: d.people.map((p) => (p.me ? { ...p, answered: true } : p)) })))) throw new Error('moved on');
}
export const mixFor = (id: string) => call<Mix | null>('decision_mix', { which: id });
export async function deal(id: string, round: number, x: Dealt): Promise<'dealt' | 'already' | 'no' | 'unknown' | 'gone'> {
  if (onDevice(id)) { setLocal(id, (l) => localDeal(l, round, x)); return 'dealt'; }
  return act(id, 'deal_decision', { which: id, for_round: round, ids: x.ids, gave: x.gave });
}

const key = (id: string) => `${holder()}|${id}`, sending = new Set<string>();
/** Sends swipes that are still waiting. One batch at a time per decision; anything swiped meanwhile goes in the next. */
export async function flushVotes(id: string): Promise<void> {
  const k = key(id), w = useSaved.getState().waiting[k];
  if (!w || sending.has(k)) return;
  const settle = (sent: Picks | null) => useSaved.setState((s) => {
    const now = s.waiting[k], waiting = { ...s.waiting }, left = sent && now ? Object.fromEntries(Object.entries(now.picks).filter(([p, v]) => sent[p] !== v)) : {};
    if (now && Object.keys(left).length) waiting[k] = { ...now, picks: left }; else delete waiting[k];
    return { waiting };
  });
  sending.add(k);
  try {
    const kept = await call<boolean>('vote_decision', { which: id, for_round: w.round, picks: w.picks }), d = useLive.getState().by[id];
    turn++;
    if (kept && d && key(id) === k) { const votes: Votes = { ...d.mine.votes }; for (const [p, v] of Object.entries(w.picks)) if (v) votes[p] = v; else delete votes[p]; put(id, { ...d, mine: { ...d.mine, votes } }); }
    settle(kept ? w.picks : null); // not kept: that round is over
    useLive.setState((s) => ({ unsaved: { ...s.unsaved, [id]: false } }));
  } catch (e) {
    if ((e as { code?: string }).code === 'P0001') settle(null); // it will never be accepted, so don't keep asking
    useLive.setState((s) => ({ unsaved: { ...s.unsaved, [id]: true } }));
    throw e;
  } finally { sending.delete(k); }
  if (useSaved.getState().waiting[k]) return flushVotes(id);
  const d = useLive.getState().by[id];
  if (d && d.deck.every((p) => d.mine.votes[p])) await loadDecision(id);
}
export function vote(id: string, round: number, picks: Picks, who = 'me') {
  if (onDevice(id)) {
    // Sample friends swipe by their made-up taste, all at once when you finish.
    return setLocal(id, (l) => localVote(l, who, picks, l.mode === 'pass' ? undefined : (p) => { const u = sampleUser(p.id); return Object.fromEntries(l.deck.map((x) => { const at = place(x); return [x, u && at ? sampleVote(u, at, l.id) : 'unseen'] as const; })); }));
  }
  const k = key(id);
  useSaved.setState((s) => ({ waiting: { ...s.waiting, [k]: { round, picks: { ...(s.waiting[k]?.round === round ? s.waiting[k].picks : {}), ...picks } } } }));
  void flushVotes(id).catch(() => undefined); // it stays waiting, and the page keeps trying
}
export async function closeRound(id: string, round: number) { return act<boolean>(id, 'close_decision', { which: id, for_round: round }); }
export async function favor(id: string, round: number, choice: string | null) {
  if (onDevice(id)) return setLocal(id, (l) => {
    const next = localFavor(l, 'me', choice), options = next.matches.length ? next.matches : next.almost;
    // Each sample friend has a favorite of their own, and keeps it.
    return { ...next, people: next.people.map((p) => { const u = p.id === 'me' ? undefined : sampleUser(p.id), best = u && [...options].sort((a, b) => (place(b) ? u.taste[place(b)!.category] : 0) - (place(a) ? u.taste[place(a)!.category] : 0) || `${u.id}${a}`.localeCompare(`${u.id}${b}`))[0]; return u ? { ...p, favorite: best } : p; }) };
  });
  await act(id, 'favor_decision', { which: id, for_round: round, place: choice }, (d) => {
    const tallies = { ...d.tallies };
    if (d.mine.favorite && tallies[d.mine.favorite]) tallies[d.mine.favorite]--;
    if (choice) tallies[choice] = (tallies[choice] ?? 0) + 1;
    return { ...d, mine: { ...d.mine, favorite: choice }, tallies: choice ? tallies : {}, people: d.people.map((p) => (p.me ? { ...p, picked: !!choice } : p)) };
  });
}
/** Settles on a place, or draws one of the favorites when none is given. */
export async function settle(id: string, round: number, choice: string | null) {
  if (onDevice(id)) { const l = findLocal(id), pick = choice ?? (l && drawOne(l.matches.length ? l.matches : l.almost, l.people.flatMap((p) => p.favorite ?? []))); if (pick) setLocal(id, (x) => localSettle(x, pick)); return; }
  if (!(await act<string | null>(id, 'settle_decision', { which: id, for_round: round, place: choice }))) throw new Error('moved on');
}
export const accept = (id: string) => act<boolean>(id, 'accept_decision', { which: id });
export const inviteMore = (id: string, who: string[]) => act<number>(id, 'invite_to_decision', { which: id, who });
export const removePerson = (id: string, who: string) => act<boolean>(id, 'remove_from_decision', { which: id, who }, (d) => ({ ...d, people: d.people.filter((p) => p.id !== who) }));
/** Leaves, turns an invitation down, or ends it for everyone. */
export async function leave(id: string, end = false) {
  if (onDevice(id)) return useSaved.setState((s) => ({ local: s.local.filter((l) => l.id !== id) }));
  await call(end ? 'end_decision' : 'leave_decision', { which: id });
  turn++; put(id, null);
  useLive.setState((s) => ({ list: s.list?.filter((x) => x.id !== id) ?? null }));
}
export const cheered = (id: string) => useSaved.setState((s) => ({ cheered: [id, ...s.cheered.filter((x) => x !== id)].slice(0, 40) }));

export function useLocal(id: string) {
  const l = useSaved((s) => s.local.find((x) => x.id === id)), who = useStore((s) => s.account?.owner ?? 'device');
  return l && l.owner === who && Date.now() - l.at < LASTS ? l : undefined;
}
/** A decision and how it's going. Asks the database again every few seconds, only while the page is open and in view. */
export function useDecision(id: string): { d: Decision | null | undefined; failed: boolean; retry: () => void } {
  const real = !onDevice(id), who = useStore((s) => s.account?.owner), local = useLocal(id), live = useLive((s) => s.by[id]), waiting = useSaved((s) => s.waiting[`${who ?? 'device'}|${id}`]);
  const [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  useFocusEffect(useCallback(() => {
    void again;
    if (!real || !who) return;
    let on = true, busy = false, seen = '', since = Date.now(), timer: ReturnType<typeof setTimeout> | undefined;
    const hidden = () => AppState.currentState === 'background' || AppState.currentState === 'inactive';
    const tick = async () => {
      clearTimeout(timer);
      if (!on || busy || hidden()) return;
      busy = true;
      try { await flushVotes(id); await loadDecision(id); if (on) setFailed(false); } catch { if (on) setFailed(true); }
      busy = false;
      const now = useLive.getState().by[id], text = JSON.stringify(now);
      if (text !== seen) { seen = text; since = Date.now(); }
      if (on && now !== null && now?.stage !== 'settled') timer = setTimeout(() => void tick(), pollGap(Date.now() - since));
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { since = Date.now(); void tick(); } else clearTimeout(timer); });
    void tick();
    return () => { on = false; clearTimeout(timer); sub.remove(); };
  }, [id, real, who, again]));
  const d = useMemo(() => {
    if (!real) return local ? localView(local, 'me') : null;
    if (!live || !waiting || waiting.round !== live.round || live.stage !== 'swiping') return live;
    const votes: Votes = { ...live.mine.votes };
    for (const [p, v] of Object.entries(waiting.picks)) if (v) votes[p] = v; else delete votes[p];
    return { ...live, mine: { ...live.mine, votes } };
  }, [real, local, live, waiting]);
  return { d, failed, retry: useCallback(() => { setFailed(false); setAgain((n) => n + 1); }, []) };
}
/** Everything open, newest first. What's decided stays a couple of days, so people can find it again. */
export function useOpenDecisions(now = Date.now()): Summary[] {
  const who = useStore((s) => s.account?.owner ?? 'device'), list = useLive((s) => s.list), local = useSaved((s) => s.local);
  return useMemo(() => [...(list ?? []), ...local.filter((l) => l.owner === who && now - l.at < LASTS).map(localSummary)]
    .filter((s) => s.stage !== 'settled' || now - new Date(s.at).getTime() < 2 * 864e5).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the clock alone is no reason to work it out again
  [who, list, local]);
}
