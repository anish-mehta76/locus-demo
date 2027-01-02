import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { call } from '@/data/account';
import { pollGap } from '@/logic/decide';
import { LIMITS, packOptions, packStops, sumUp, type DayVote, type Pick, type Summary, type Voter } from '@/logic/vote';
import { useStore, type Trip } from '.';
import { storage } from './storage';

/**
 * Days sent to friends to vote on. With an account they live in the database, and only what each person may see comes back.
 * Without one, sample friends vote and it all stays on this device.
 */
type Local = DayVote & { at: number };
export const useSampleVotes = create<{ votes: Local[] }>()(persist(() => ({ votes: [] as Local[] }), { name: 'locus-votes', storage: createJSONStorage(() => storage) }));
/** What the database last said. In memory only. Null means it's over, or was never yours to see. */
type Live = { by: Record<string, DayVote | null>; list: Summary[] | null; failed: boolean; /** Your votes on their way, drawn on top until they land. */ waiting: Record<string, Record<string, Pick | null>> };
const nothing: Live = { by: {}, list: null, failed: false, waiting: {} };
const useLive = create<Live>()(() => nothing);

const LASTS = LIMITS.days * 864e5, owner = () => useStore.getState().account?.owner;
export const onDevice = (id: string) => id.startsWith('sample-');
// Real ones belong to one account. Sample ones go when someone signs in, starts over, or switches to or from looking around as Sam.
useStore.subscribe((now, was) => {
  if (now.account?.owner !== was.account?.owner) useLive.setState(nothing, true);
  if (((now.account && !was.account) || (was.onboarded && !now.onboarded) || now.sample !== was.sample) && useSampleVotes.getState().votes.length) useSampleVotes.setState({ votes: [] });
});
const put = (id: string, v: DayVote | null) => useLive.setState((s) => ({ by: { ...s.by, [id]: v } }));
const setLocal = (id: string, f: (v: Local) => Local) => useSampleVotes.setState((s) => ({ votes: s.votes.map((v) => (v.id === id ? f(v) : v)) }));

/** Goes up with every change made here, so an answer that set off before one can't undo it on screen. */
let turn = 0;
async function load(id: string) {
  // Anything but a real id can only be a mistyped address.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return put(id, null);
  const who = owner(), at = turn, v = await call<DayVote | null>('read_day_vote', { which: id });
  if (owner() === who && at === turn) put(id, v);
}
export async function loadVotes() {
  const who = owner();
  if (!who) return;
  try { const list = await call<Summary[]>('my_day_votes'); if (owner() === who) useLive.setState({ list, failed: false }); }
  catch { if (owner() === who) useLive.setState({ failed: true }); }
}
/** One change after another, then what's true now. */
let line: Promise<unknown> = Promise.resolve();
function act<T>(id: string, fn: string, args: object): Promise<T> {
  const run = line.then(async () => { const r = await call<T>(fn, { which: id, ...args }); turn++; await load(id).catch(() => undefined); return r; });
  line = run.catch(() => undefined);
  return run;
}

/** The new vote's id, or why not: 'many', 'places' or 'nobody'. */
export const sendDay = (t: Trip, friends: string[]) => call<string>('start_day_vote', { trip: t.id, called: t.title.slice(0, 80), in_city: t.cityId, with_options: packOptions(t.options), with_stops: packStops(t.plan), with_friends: friends });
export const isId = (said: string) => said.length === 36;
export function sendOnDevice(t: Trip, people: Voter[]) {
  const s = useStore.getState(), id = `sample-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const v: Local = { id, cityId: t.cityId, title: t.title, options: packOptions(t.options), stops: packStops(t.plan), final: null, stage: 'open', starting: true, tripId: t.id, by: { id: 'me', name: s.name || 'You', username: null }, people, at: Date.now() };
  useSampleVotes.setState((x) => ({ votes: [v, ...x.votes.filter((o) => Date.now() - o.at < LASTS)].slice(0, 20) }));
  return id;
}
/** Shows at once. If it doesn't go through it's taken back, and this says why. An empty line means it worked. */
export async function voteOn(id: string, stop: string, pick: Pick | null): Promise<string> {
  const draw = (f: (w: Record<string, Pick | null>) => Record<string, Pick | null>) => useLive.setState((s) => ({ waiting: { ...s.waiting, [id]: f(s.waiting[id] ?? {}) } }));
  draw((w) => ({ ...w, [stop]: pick }));
  try {
    const said = await act<string>(id, 'vote_on_day', { stop, yes: pick?.yes ?? null, instead: pick?.instead ?? null });
    return said === 'ok' ? '' : said === 'closed' ? 'Voting has stopped, so that one didn’t count.' : said === 'gone' ? 'You can’t vote on this any more.' : 'That vote couldn’t be saved.';
  } catch { return 'That vote didn’t go through. Check your connection and try again.'; }
  finally { draw((w) => { if (w[stop] !== pick) return w; const next = { ...w }; delete next[stop]; return next; }); } // a newer tap stays
}
export async function closeVote(id: string, shut: boolean) {
  if (onDevice(id)) return setLocal(id, (v) => ({ ...v, stage: shut ? 'closed' : 'open' }));
  if (!(await act<boolean>(id, 'close_day_vote', { shut }))) throw new Error('moved on');
}
/** Tells everyone how the day turned out. 'ok', or why it couldn't be: 'gone' or 'places'. */
export async function settleVote(id: string, plan: Trip['plan']): Promise<string> {
  if (onDevice(id)) { setLocal(id, (v) => ({ ...v, stage: 'settled', final: packStops(plan), at: Date.now() })); return 'ok'; }
  return act<string>(id, 'settle_day_vote', { with_stops: packStops(plan) });
}
export const inviteMore = (id: string, who: string[]) => act<number>(id, 'invite_to_day_vote', { who });
export const removeVoter = (id: string, who: string) => act<boolean>(id, 'remove_from_day_vote', { who });
/** Leaves, or ends it for everyone. */
export async function leaveVote(id: string, end: boolean) {
  if (onDevice(id)) return useSampleVotes.setState((s) => ({ votes: s.votes.filter((v) => v.id !== id) }));
  await call(end ? 'end_day_vote' : 'leave_day_vote', { which: id });
  turn++; put(id, null);
  useLive.setState((s) => ({ list: s.list?.filter((x) => x.id !== id) ?? null }));
}

/** A vote and how it's going. Asks the database again every few seconds, only while the page is open and in view. */
export function useDayVote(id: string): { v: DayVote | null | undefined; failed: boolean; retry: () => void } {
  const real = !onDevice(id), who = useStore((s) => s.account?.owner), local = useSampleVotes((s) => s.votes.find((x) => x.id === id)), live = useLive((s) => s.by[id]), waiting = useLive((s) => s.waiting[id]);
  const [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  useFocusEffect(useCallback(() => {
    void again;
    if (!real || !who) return;
    let on = true, busy = false, seen = '', since = Date.now(), timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      clearTimeout(timer);
      if (!on || busy || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      busy = true;
      try { await load(id); if (on) setFailed(false); } catch { if (on) setFailed(true); }
      busy = false;
      const now = useLive.getState().by[id], text = JSON.stringify(now);
      if (text !== seen) { seen = text; since = Date.now(); }
      if (on && now !== null && now?.stage !== 'settled') timer = setTimeout(() => void tick(), pollGap(Date.now() - since));
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { since = Date.now(); void tick(); } else clearTimeout(timer); });
    void tick();
    return () => { on = false; clearTimeout(timer); sub.remove(); };
  }, [id, real, who, again]));
  const v = useMemo(() => {
    if (!real) return local && !who && Date.now() - local.at < LASTS ? local : null;
    if (!live || !waiting || !Object.keys(waiting).length) return live;
    return { ...live, people: live.people.map((p) => { if (!p.me) return p; const picks = { ...p.picks }; for (const [k, x] of Object.entries(waiting)) if (x) picks[k] = x; else delete picks[k]; return { ...p, picks }; }) };
  }, [real, who, local, live, waiting]);
  return { v, failed, retry: useCallback(() => { setFailed(false); setAgain((n) => n + 1); }, []) };
}
/** Every vote that's still on, newest first. What's settled stays a couple of days, so people can find it again. */
export function useOpenVotes(now = Date.now()) {
  const who = useStore((s) => s.account?.owner), list = useLive((s) => s.list), failed = useLive((s) => s.failed), local = useSampleVotes((s) => s.votes);
  const votes = useMemo(() => (who ? list ?? [] : local.filter((v) => now - v.at < LASTS).map((v): Summary => ({ ...sumUp(v), at: v.at }))).filter((s) => s.stage !== 'settled' || now - new Date(s.at).getTime() < 2 * 864e5),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the clock alone is no reason to work it out again
  [who, list, local]);
  useFocusEffect(useCallback(() => { if (who) void loadVotes(); }, [who]));
  return { votes, failed: failed && !!who };
}
