import { AppState } from 'react-native';
import { create } from 'zustand';
import { call, Stale, supabase, type Remote } from '@/data/account';
import { firstBase, merge, pick, sameData, type Synced } from '@/logic/merge';
import { blank, stampUndated, tasteOf, useStore, type Data } from '.';
import { getReady } from './carry-over';
import { refreshPeople } from './friends';
import { clearPeople } from './people';

/**
 * The device's copy is what screens read, so the app stays quick and works offline. This keeps the account's copy in step:
 * it saves shortly after each change, and loads when the app opens or comes back to the front.
 */
type State = { email?: string; username?: string; /** Signed in, but still has to pick a username. */ nameless: boolean; line: string };
export const useSync = create<State>()(() => ({ nameless: false, line: '' }));
let stale = true, timer: ReturnType<typeof setTimeout> | undefined, started = false;
const agreed = () => useStore.getState().account;
const local = () => pick(useStore.getState());

let queue: Promise<unknown> = Promise.resolve();
/** One at a time, in order. */
const inLine = <T>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job, job); queue = run.catch(() => undefined); return run; };

async function load(owner: string) {
  const remote = await call<Remote<Synced> | null>('load_my_data');
  if (!remote) { useSync.setState({ nameless: true, username: undefined }); return false; }
  useSync.setState({ nameless: false, username: remote.username });
  if (remote.onboarded) {
    // Get the other device's cities ready first. Nothing below waits, so a tap in the meantime can't be lost.
    const theirs = remote.data, moved = await getReady({ ...blank, ...theirs, onboarded: true }), s = useStore.getState();
    // Someone can plan a day before they sign in or set up. That day comes along too.
    const now = pick(s), fresh = pick({ ...blank, ...theirs, ...moved }); // what an older database or app didn't save is filled in empty
    const merged = merge(s.account?.base ? { ...pick(blank), ...s.account.base } /* saved by an older version, it may lack newer fields */ : firstBase(pick(blank), now, fresh), now, fresh);
    s.set({ ...merged, onboarded: true, account: { owner, base: theirs, rev: remote.rev } });
    stampUndated();
  } else useStore.getState().set({ account: { owner, base: null, rev: remote.rev } });
  stale = false;
  void refreshPeople().catch(() => undefined); // the Friends page offers another try
  return true;
}
async function run() {
  if (!supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { useSync.setState({ email: undefined, username: undefined, nameless: false }); return; }
  const owner = session.user.id;
  useSync.setState({ email: session.user.email });
  if (agreed()?.owner !== owner) {
    // Someone else's places, or Sam's, never move into this account.
    if (agreed() || useStore.getState().sample) useStore.getState().set(blank);
    clearPeople();
    useStore.getState().set({ account: { owner, base: null, rev: 0 }, friends: [], incoming: [], outgoing: [], blocked: [], reported: [], trust: {}, view: { view: 'locals' } }); // sample friends stay behind
    stale = true;
  }
  try {
    for (let tries = 0; ; tries++) {
      if (stale && !(await load(owner))) return;
      const mine = local();
      if (!useStore.getState().onboarded || (agreed()!.base && sameData(mine, agreed()!.base!))) break;
      useSync.setState({ line: 'Saving…' });
      try {
        const rev = await call<number>('save_my_data', { d: mine, scores: tasteOf({ ...useStore.getState(), ...mine }), base: agreed()!.rev });
        useStore.getState().set({ account: { owner, base: mine, rev } });
      } catch (e) {
        if (!(e instanceof Stale) || tries > 3) throw e;
        stale = true;
      }
    }
    useSync.setState({ line: useStore.getState().onboarded ? 'Everything’s saved to your account.' : 'Set up your home and taste, and we’ll start saving to your account.' });
  } catch (e) {
    useSync.setState({ line: 'Not saved to your account yet. It’s safe on this device, and we’ll keep trying.' });
    clearTimeout(timer);
    timer = setTimeout(() => void sync().catch(() => undefined), 20000);
    throw e;
  }
}
export const sync = (reload = false) => inLine(() => { if (reload) stale = true; return run(); });

/** Call once, after saved data has been read. */
export function startSync() {
  if (!supabase || started) return;
  started = true;
  const quietly = (reload: boolean) => void sync(reload).catch(() => undefined);
  quietly(true);
  useStore.subscribe(() => { if (useSync.getState().username) { clearTimeout(timer); timer = setTimeout(() => quietly(false), 800); } });
  AppState.addEventListener('change', (s) => { if (s === 'active') { supabase!.auth.startAutoRefresh(); quietly(true); } else supabase!.auth.stopAutoRefresh(); });
}
export async function signIn(email: string, password: string) {
  const { error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await sync(true);
}
/** If the username is taken, the account still exists and they're asked for another one next. */
export async function signUp(f: { name: string; username: string; email: string; password: string }) {
  const { data, error } = await supabase!.auth.signUp({ email: f.email.trim(), password: f.password });
  if (error) throw error;
  if (!data.session) throw Object.assign(new Error('confirm'), { code: 'confirm_email' });
  let taken: unknown;
  await call('claim_username', { wanted: f.username }).catch((e) => { taken = e; });
  await sync(true);
  useStore.getState().set({ name: f.name.trim() });
  if (taken) throw taken;
}
export async function claimUsername(name: string) { await call('claim_username', { wanted: name }); await sync(true); }
const forget = (keep: Partial<Data> = {}) => { clearTimeout(timer); clearPeople(); useStore.getState().set({ ...blank, ...keep }); useSync.setState({ email: undefined, username: undefined, nameless: false, line: '' }); };
/** Saves first. If that fails, you stay signed in, because signing out clears this device. */
export async function signOut() {
  if (useSync.getState().username) await sync();
  await inLine(async () => { await supabase!.auth.signOut({ scope: 'local' }); const { onboarded, trips } = useStore.getState(); forget(onboarded ? {} : { trips }); }); // nothing is in the account until they've set up
}
export async function deleteEverything() {
  await inLine(async () => {
    if (supabase && useSync.getState().email) { await call('delete_my_account'); await supabase.auth.signOut({ scope: 'local' }); }
    forget();
  });
}
