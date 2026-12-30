import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cityOfPlace, hood, loadCity, place } from '@/data';
import { call } from '@/data/account';
import { FRIENDS } from '@/data/people';
import { apply, hide, LIMITS, samplePicks, sampleVotes, undoOf, type Op, type Person, type SharedList, type SharedNote, type Summary } from '@/logic/shared-lists';
import { useStore } from '.';
import { storage } from './storage';

/**
 * Lists made with other people. With an account they live in the database and only pass through memory here. Without one, a list
 * stays on this device with sample friends on it, in a small store of its own.
 */
type Real = { mine: Summary[] | null; failed: boolean; /** What the database last said. Null: not there, or not yours to see. */ lists: Record<string, SharedList | null>; lost: Record<string, boolean>; /** Changes on their way, drawn on top until they land. */ waiting: Record<string, Op[]> };
const none: Real = { mine: null, failed: false, lists: {}, lost: {}, waiting: {} };
const useReal = create<Real>()(() => none);
export const useSamples = create<{ lists: SharedList[] }>()(persist(() => ({ lists: [] as SharedList[] }), { name: 'locus-sample-lists', storage: createJSONStorage(() => storage) }));

const owner = () => useStore.getState().account?.owner;
/** You, as lists know you. */
export const useMe = () => useStore((s) => s.account?.owner ?? 'me');
// Real lists belong to one account. Sample ones go when someone signs in, starts over, or switches to or from looking around as Sam.
const clearSamples = () => { if (useSamples.getState().lists.length) useSamples.setState({ lists: [] }); };
useStore.subscribe((now, was) => {
  if (now.account?.owner !== was.account?.owner) useReal.setState(none, true);
  if ((now.account && !was.account) || (was.onboarded && !now.onboarded) || now.sample !== was.sample) clearSamples();
});
const tidy = () => { if (useStore.persist.hasHydrated() && owner()) clearSamples(); };
if (useSamples.persist) { useSamples.persist.onFinishHydration(tidy); tidy(); }

const OFFLINE = 'That didn’t go through. Check your connection and try again.';
/** The list's own number of settled changes. An answer from before the latest one is out of date and is thrown away. */
const settled: Record<string, number> = {}, lines: Record<string, Promise<unknown>> = {};
let round = 0;
export async function refreshLists() {
  const who = owner(), n = ++round;
  if (!who) return;
  try { const mine = await call<Summary[]>('my_shared_lists'); if (owner() === who && n === round) useReal.setState({ mine, failed: false }); }
  catch { if (owner() === who) useReal.setState({ failed: true }); }
}
export async function refreshList(id: string) {
  const who = owner();
  if (!who) return;
  const at = settled[id] ?? 0, keep = (p: Partial<Real>) => { if (owner() === who && (settled[id] ?? 0) === at && !useReal.getState().waiting[id]?.length) useReal.setState(p); };
  const s = () => useReal.getState();
  // Anything but a real id can only be a mistyped address.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return keep({ lists: { ...s().lists, [id]: null } });
  try { const got = await call<SharedList | null>('load_shared_list', { in_list: id }), had = s().lists[id]; keep({ lists: { ...s().lists, [id]: JSON.stringify(had) === JSON.stringify(got) ? had : got } /* the same object when nothing changed, so screens stay still */, lost: { ...s().lost, [id]: false } }); }
  catch { keep({ lost: { ...s().lost, [id]: true } }); }
}

function request(id: string, op: Op): [string, object] {
  const on = { in_list: id };
  switch (op.do) {
    case 'add': return ['add_shared_place', { ...on, of_place: op.place }];
    case 'remove': return ['remove_shared_place', { ...on, of_place: op.place }];
    case 'restore': return ['restore_shared_place', { ...on, of_place: op.item.placeId }];
    case 'vote': return ['vote_shared_place', { ...on, of_place: op.place, yes: op.yes }];
    case 'move': return ['move_shared_place', { ...on, of_place: op.place, to_day: op.day, before_place: op.before }];
    case 'note': return ['add_shared_note', { ...on, of_place: op.place, words: op.text }];
    case 'unnote': return ['delete_shared_note', { note: op.id }];
    case 'rename': return ['rename_shared_list', { ...on, called: op.title }];
    case 'dates': return ['date_shared_list', { ...on, from_day: op.starts, for_days: op.days }];
    case 'join': return ['add_to_shared_list', { ...on, who: op.who.id }];
    case 'part': return ['remove_from_shared_list', { ...on, who: op.who }];
  }
}
function why(op: Op, said: string) {
  if (said === 'gone') return 'You can’t change that any more.';
  if (said === 'full') return op.do === 'note' ? `A place can have up to ${LIMITS.notes} notes.` : op.do === 'join' ? `A list can have up to ${LIMITS.people} people.` : `A list can have up to ${LIMITS.places} places.`;
  switch (op.do) {
    case 'add': return 'That place can’t go on a shared list yet.';
    case 'remove': return 'Only whoever added it or the list’s owner can take it off.';
    case 'restore': return 'It’s too late to bring that back. You can add it again.';
    case 'join': return `We couldn’t add ${op.who.name}. Send them the link instead.`;
    case 'rename': case 'dates': case 'part': return 'That didn’t work. Try again.';
    default: return 'Someone took that place off the list.';
  }
}
const patchMine = (id: string, op: Op) => {
  if (op.do !== 'add' && op.do !== 'remove' && op.do !== 'restore') return;
  const p = op.do === 'restore' ? op.item.placeId : op.place, on = op.do !== 'remove', off = (xs: string[]) => xs.filter((x) => x !== p), yours = op.do === 'add' || (op.do === 'restore' && op.item.by === owner());
  useReal.setState((s) => ({ mine: s.mine?.map((m) => (m.id === id ? { ...m, places: on ? [...off(m.places), p] : off(m.places), mine: on && yours ? [...off(m.mine), p] : off(m.mine) } : m)) ?? null }));
};
/** Makes one change. It shows at once; if it fails it's taken back, and this gives a line saying why. An empty line means it worked. */
export async function change(id: string, op: Op): Promise<string> {
  const who = owner();
  if (!who) {
    useSamples.setState((s) => ({ lists: s.lists.map((l) => {
      if (l.id !== id) return l;
      const next = apply(l, op, 'me'), p = op.do === 'add' && next !== l ? place(op.place) : undefined;
      return p ? { ...next, items: next.items.map((x) => (x.placeId === p.id ? { ...x, votes: sampleVotes(p, FRIENDS.filter((f) => next.people.some((y) => y.id === f.id))) } : x)) } : next;
    }) }));
    return '';
  }
  useReal.setState((s) => ({ waiting: { ...s.waiting, [id]: [...(s.waiting[id] ?? []), op] } })); patchMine(id, op);
  // One at a time and in order, so tapping a heart twice quickly ends up where it looks like it did.
  const run = (lines[id] ?? Promise.resolve()).then(async () => {
    let said = '';
    try { const [fn, args] = request(id, op); said = owner() === who ? await call<string>(fn, args) : 'gone'; } catch { said = 'offline'; }
    if (owner() !== who) return '';
    const worked = said === 'ok' || (op.do === 'note' && said.length === 36);
    settled[id] = (settled[id] ?? 0) + 1;
    useReal.setState((s) => {
      const l = s.lists[id];
      return { waiting: { ...s.waiting, [id]: (s.waiting[id] ?? []).filter((x) => x !== op) }, ...(worked && l && { lists: { ...s.lists, [id]: apply(l, op.do === 'note' ? { ...op, id: said } : op, who) } }) };
    });
    if (!worked) void refreshLists();
    if (!useReal.getState().waiting[id]?.length) void refreshList(id);
    return worked ? '' : said === 'offline' ? OFFLINE : why(op, said);
  });
  lines[id] = run;
  return run;
}
/** How to put a place back after taking it off, from a screen that may not have the whole list. The database remembers the rest. */
export function undoFor(l: Summary, placeId: string): Op {
  const whole = owner() ? useReal.getState().lists[l.id] : useSamples.getState().lists.find((x) => x.id === l.id);
  return (whole && undoOf(whole, placeId)) ?? { do: 'restore', before: null, item: { placeId, by: l.mine.includes(placeId) ? owner() ?? 'me' : null, day: null, added: Date.now(), votes: [], notes: [] } };
}
/** A note's id until the database gives it one. */
export const newNote = (place: string, text: string): Op => ({ do: 'note', place, text, id: `new-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` });
export const isSaved = (noteId: string) => !noteId.startsWith('new-') || !owner();

export type Start = { title: string; cityId: string | null; starts: string | null; days: number; friends: Person[] };
/** Gives back the new list's id. Null when the database says no, which in practice means you have as many as you can. */
export async function startList(f: Start): Promise<string | null> {
  if (owner()) {
    const id = await call<string | null>('start_shared_list', { called: f.title, in_city: f.cityId, from_day: f.starts, for_days: f.days, people: f.friends.map((p) => p.id) });
    if (id) void refreshLists();
    return id;
  }
  if (useSamples.getState().lists.length >= LIMITS.owned) return null;
  // Sample friends add a few places in the list's city, or at home if it doesn't have one.
  const along = FRIENDS.filter((u) => f.friends.some((p) => p.id === u.id)), city = along.length ? await loadCity(f.cityId ?? hood(useStore.getState().homeHood).cityId) : null;
  const id = `s${Date.now().toString(36)}`;
  useSamples.setState((s) => ({ lists: [{ id, title: f.title.trim(), cityId: f.cityId, starts: f.starts, days: f.days, owner: 'me', people: [{ id: 'me', name: useStore.getState().name || 'You' }, ...f.friends], items: city ? samplePicks(along, city.places) : [] }, ...s.lists] }));
  return id;
}
/** Joins from a link's code. Gives back the list's id, or null if the code no longer works. */
export async function joinSharedList(code: string): Promise<string | null> {
  if (!owner()) return null;
  const id = await call<string | null>('join_shared_list', { with_code: code });
  if (id) void refreshLists();
  return id;
}
/** The link that was out there stops working. */
export async function newLink(id: string) { const code = await call<string | null>('new_shared_list_code', { in_list: id }); settled[id] = (settled[id] ?? 0) + 1; await refreshList(id); return !!code; }
/** Leaves a list, or deletes it for everyone. */
export async function letGo(id: string, how: 'leave' | 'delete') {
  if (!owner()) return useSamples.setState((s) => ({ lists: s.lists.filter((l) => l.id !== id) }));
  await call(how === 'leave' ? 'leave_shared_list' : 'delete_shared_list', { in_list: id });
  settled[id] = (settled[id] ?? 0) + 1;
  useReal.setState((s) => ({ lists: { ...s.lists, [id]: null }, mine: s.mine?.filter((m) => m.id !== id) ?? null }));
}
const mark = (n: Pick<SharedNote, 'id' | 'by'>) => `${n.by}|note:${n.id}`;
/** Hides a note for you, and with an account sends us a copy. */
export async function reportNote(n: SharedNote) {
  if (owner()) await call('report_shared_note', { note: n.id });
  const s = useStore.getState();
  s.set({ reported: [...s.reported, mark(n)] });
}

/** Undefined while it loads, null if it isn't there or you're not on it. */
export function useSharedList(id: string): { list: SharedList | null | undefined; failed: boolean } {
  const me = useMe(), real = me !== 'me', samples = useSamples((s) => s.lists), from = useReal((s) => s.lists[id]), waiting = useReal((s) => s.waiting[id]), lost = useReal((s) => !!s.lost[id]);
  const blocked = useStore((s) => s.blocked), reported = useStore((s) => s.reported);
  const list = useMemo(() => {
    const l = real ? from && (waiting ?? []).reduce((x, op) => apply(x, op, me), from) : samples.find((x) => x.id === id) ?? null;
    return l && hide(l, new Set(blocked), (n) => !reported.includes(mark(n)));
  }, [real, from, waiting, samples, id, me, blocked, reported]);
  return { list, failed: lost && !from };
}
/** Null while the first answer is on its way. */
export function useMyLists(): { lists: Summary[] | null; failed: boolean } {
  const real = useMe() !== 'me', samples = useSamples((s) => s.lists), mine = useReal((s) => s.mine), failed = useReal((s) => s.failed), blocked = useStore((s) => s.blocked);
  const lists = useMemo(() => (real ? mine : samples.map((l): Summary => ({ id: l.id, title: l.title, cityId: l.cityId, people: l.people.filter((p) => !blocked.includes(p.id)), owner: l.owner === 'me', places: l.items.map((x) => x.placeId), mine: l.items.filter((x) => x.by === 'me').map((x) => x.placeId) }))), [real, mine, samples, blocked]);
  return { lists, failed: failed && !mine };
}
/** Made-up places aren't in the database, so a real list can't hold them. */
export const canShare = (placeId: string) => !owner() || cityOfPlace(placeId) !== 'shanghai';
