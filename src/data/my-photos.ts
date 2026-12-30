import { AppState } from 'react-native';
import { create } from 'zustand';
import { useStore } from '@/store';
import { storage } from '@/store/storage';
import type { Entry } from '@/types';
import { call, supabase } from './account';
import { device, NoRoom } from './my-photos-device';

/**
 * Journal photos. The journal holds only their ids; the pictures live here on the device, and in the account when there is one.
 * What still has to be sent is worked out rather than remembered: in the journal, on this device, and not in the account yet.
 * So a photo added offline, or before signing up, goes along by itself.
 */
type State = { /** Not in the account yet. */ waiting: string[]; /** The account has all the photos it can hold. */ full: boolean; /** The last try didn't get through. */ stuck: boolean };
export const usePhotoState = create<State>()(() => ({ waiting: [], full: false, stuck: false }));
export const MOST_PER_VISIT = 6;
const DAY = 864e5, RETRY = [5e3, 2e4, 6e4, 3e5], FRESH = 10 * 6e4, IN_MEMORY = 48;

/** The account photos belong to. Not before they've set up, since the journal isn't saved to it until then. */
const owner = () => { const s = useStore.getState(); return supabase && s.onboarded && !s.sample ? s.account?.owner : undefined; };
const idsIn = (j: Record<string, Entry>) => new Set(Object.values(j).flatMap((e) => e.photos ?? []));
const wanted = () => idsIn(useStore.getState().journal);

/** A small list beside the pictures: when each was kept, whose it is, and whether the account has it. */
type Note = { at: number; owner?: string; up?: boolean };
const NOTES = 'locus-photo-notes';
let line: Promise<unknown> = Promise.resolve();
const readNotes = async (): Promise<Record<string, Note>> => { try { return JSON.parse((await storage.getItem(NOTES)) ?? '{}'); } catch { return {}; } };
/** One change at a time, each starting from what's stored. */
const note = (change: (n: Record<string, Note>) => void): Promise<void> => { const run = line.then(async () => { const n = await readNotes(); change(n); await storage.setItem(NOTES, JSON.stringify(n)); }); line = run.catch(() => undefined); return run; };

const mine = new Map<string, string>(), theirs = new Map<string, { data: string; at: number }>();
/** The only copy of these is in memory, so they stay until they've been sent. */
const unkept = new Map<string, string>();
const remember = <T>(m: Map<string, T>, k: string, v: T) => { m.delete(k); m.set(k, v); if (m.size > IN_MEMORY) m.delete(m.keys().next().value!); };

const newId = () => { let s = ''; while (s.length < 24) s += Math.random().toString(36).slice(2); return s.slice(0, 24); };
/** Keeps a new photo. With an account, one this device can't keep is held just long enough to send. Without one it can't be added. */
export async function addPhoto(data: string): Promise<{ id?: string; problem?: 'full' | 'none' }> {
  const id = newId(), who = owner();
  try { await device.put(id, data); } catch (e) {
    const problem = e instanceof NoRoom ? 'full' as const : 'none' as const;
    if (!who) return { problem };
    unkept.set(id, data);
    return { id, problem };
  }
  await note((n) => { n[id] = { at: Date.now(), owner: who }; });
  remember(mine, id, data);
  return { id };
}
/** Removes this device's copies. The account drops its own when the journal saves without them. */
export async function forgetPhotos(ids: string[]) {
  if (!ids.length) return;
  ids.forEach((id) => { mine.delete(id); unkept.delete(id); });
  await device.drop(ids).catch(() => undefined);
  await note((n) => ids.forEach((id) => { delete n[id]; }));
}
/** Leftovers: someone else's, or picked for a visit that was never saved. A day's grace, as another tab may be about to save it. */
export async function sweep(now = Date.now()) {
  const keep = wanted(), who = owner(), notes = await readNotes(), ids = [...new Set([...await device.ids().catch(() => []), ...Object.keys(notes)])].filter((id) => !keep.has(id));
  const gone = ids.filter((id) => { const n = notes[id]; return !!n && ((!!n.owner && n.owner !== who) || now - n.at > DAY); });
  const unknown = ids.filter((id) => !notes[id]);
  if (unknown.length) await note((n) => unknown.forEach((id) => { n[id] ??= { at: now }; }));
  await forgetPhotos(gone);
}

let timer: ReturnType<typeof setTimeout> | undefined, tries = 0, checked: string | undefined, busy: Promise<number> | undefined;
const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void settlePhotos().catch(() => undefined), ms); };
async function send(): Promise<number> {
  const who = owner(), ids = [...wanted()];
  if (!who) { usePhotoState.setState({ waiting: [], full: false, stuck: false }); return 0; }
  const notes = await readNotes(), here = new Set([...unkept.keys(), ...await device.ids().catch(() => [])]), local = ids.filter((id) => here.has(id));
  if (checked === who && local.every((id) => notes[id]?.up)) { usePhotoState.setState({ waiting: [], full: false, stuck: false }); return 0; }
  usePhotoState.setState({ waiting: local.filter((id) => !notes[id]?.up) });
  const have = new Set(await call<string[]>('my_photo_ids')), todo = local.filter((id) => !have.has(id));
  await note((n) => local.forEach((id) => { if (n[id] || have.has(id)) n[id] = { ...(n[id] ?? { at: Date.now() }), owner: who, up: have.has(id) }; }));
  checked = who;
  usePhotoState.setState({ waiting: todo, full: false });
  for (const id of todo) {
    // Someone may have signed out, or in as somebody else, while the last one was on its way.
    const { data: { session } } = await supabase!.auth.getSession();
    if (owner() !== who || session?.user.id !== who) return 0;
    if (!wanted().has(id)) { usePhotoState.setState((s) => ({ waiting: s.waiting.filter((x) => x !== id) })); continue; }
    const data = unkept.get(id) ?? await device.get(id), said = data ? await call<'saved' | 'full' | 'refused' | 'stale'>('save_photo', { id, data, resets: useStore.getState().account?.resets ?? 0 }) : 'refused';
    if (said === 'stale') throw new Error('stale'); // started over on another device; the next sync clears this one
    if (said === 'full') { usePhotoState.setState({ full: true }); break; }
    if (said !== 'saved') continue; // stays marked as not uploaded
    if (unkept.has(id)) { remember(mine, id, unkept.get(id)!); unkept.delete(id); }
    await note((n) => { n[id] = { ...(n[id] ?? { at: Date.now() }), owner: who, up: true }; });
    usePhotoState.setState((s) => ({ waiting: s.waiting.filter((x) => x !== id) }));
  }
  usePhotoState.setState({ stuck: false });
  return usePhotoState.getState().waiting.length;
}
/** Sends whatever the account doesn't have yet. Answers how many are still waiting; throws, and tries again later, if it can't get through. */
export function settlePhotos(): Promise<number> {
  if (busy) return busy.catch(() => 0).then(() => settlePhotos());
  clearTimeout(timer);
  busy = send().then((n) => { tries = 0; return n; }, (e) => { usePhotoState.setState({ stuck: true }); later(RETRY[Math.min(tries++, RETRY.length - 1)]); throw e; }).finally(() => { busy = undefined; });
  return busy;
}

export type Got = { state: 'ready'; uri: string } | { state: 'missing' | 'failed' };
const ready = (data: string): Got => ({ state: 'ready', uri: `data:image/jpeg;base64,${data}` });
/** Photos asked for at the same moment go in one request, a visit's worth at a time. */
type Ask = { id: string; done: (data: string | null) => void; fail: (e: unknown) => void };
const asks = new Map<string, Ask[]>();
function fetchPhoto(id: string, whose?: string): Promise<string | null> {
  return new Promise((done, fail) => {
    const key = whose ?? '', list = asks.get(key) ?? [];
    list.push({ id, done, fail });
    if (list.length === 1) { asks.set(key, list); setTimeout(async () => {
      asks.delete(key);
      for (let i = 0; i < list.length; i += MOST_PER_VISIT) {
        const part = list.slice(i, i + MOST_PER_VISIT);
        try { const rows = new Map((await call<{ id: string; data: string }[]>('get_photos', { ids: part.map((a) => a.id), whose: whose ?? null })).map((r) => [r.id, r.data])); part.forEach((a) => a.done(rows.get(a.id) ?? null)); } catch (e) { part.forEach((a) => a.fail(e)); }
      }
    }, 20); }
  });
}
const loading = new Map<string, Promise<Got>>();
/** One photo, from wherever it is closest. Friends' photos stay in memory and are asked for again after a while, since they may stop sharing them. */
export function loadPhoto(id: string, whose?: string): Promise<Got> {
  const me = owner(), friend = whose && whose !== me && whose !== 'me' ? whose : undefined, key = `${me ?? ''}|${friend ?? ''}|${id}`, have = loading.get(key);
  if (have) return have;
  const job = (async (): Promise<Got> => {
    if (friend) {
      if (!me) return { state: 'missing' };
      const had = theirs.get(key);
      if (had && Date.now() - had.at < FRESH) return ready(had.data);
      const data = await fetchPhoto(id, friend);
      if (owner() !== me || !data) { theirs.delete(key); return { state: 'missing' }; }
      remember(theirs, key, { data, at: Date.now() });
      return ready(data);
    }
    const near = unkept.get(id) ?? mine.get(id) ?? await device.get(id).catch(() => null);
    if (near) { if (!unkept.has(id)) remember(mine, id, near); return ready(near); }
    const data = me ? await fetchPhoto(id) : null;
    if (!data || owner() !== me) return { state: 'missing' };
    if (wanted().has(id)) { remember(mine, id, data); void device.put(id, data).then(() => note((n) => { n[id] = { at: Date.now(), owner: me, up: true }; })).catch(() => undefined); }
    return ready(data);
  })().catch((): Got => ({ state: 'failed' })).finally(() => { loading.delete(key); });
  loading.set(key, job);
  return job;
}

let started = false;
/** Follows the journal: what leaves it leaves the device, and what's new gets sent. Runs once, after saved data has been read. */
export function startPhotos() {
  if (started) return;
  started = true;
  const go = () => {
    let who = owner();
    void sweep().catch(() => undefined); later(1500);
    useStore.subscribe((s, was) => {
      const now = owner(), moved = now !== who;
      if (s.journal === was.journal && !moved) return;
      if (moved) { who = now; checked = undefined; theirs.clear(); void sweep().catch(() => undefined); }
      const left = idsIn(was.journal), have = idsIn(s.journal);
      have.forEach((id) => left.delete(id));
      if (left.size) void forgetPhotos([...left]).catch(() => undefined);
      if (have.size || left.size) later(1500); // the journal itself saves just before this
    });
    AppState.addEventListener('change', (x) => { if (x === 'active' && usePhotoState.getState().waiting.length) later(500); });
  };
  if (useStore.persist.hasHydrated()) go(); else { const off = useStore.persist.onFinishHydration(() => { off(); go(); }); }
}
startPhotos();
