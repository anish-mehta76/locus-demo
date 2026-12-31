import { AppState } from 'react-native';
import { create } from 'zustand';
import { call, Stale, supabase, type Remote } from '@/data/account';
import { authCalls } from '@/data/auth-calls';
import { letGo, openLinks, pageWith } from '@/data/carry';
import { dropPending, enterWith, keepLinks, keepPending, openFor, pendingSignUp, useConfirm } from '@/data/confirm';
import { settlePhotos } from '@/data/my-photos';
import { sitePage } from '@/data/opened';
import { useRecovery } from '@/data/recovery';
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
/** What the account should have. A photo and bio still waiting for an answer are left out, as if they hadn't changed here. */
const forAccount = (s: Data) => pick(s.hold ? { ...s, bio: s.account?.base?.bio ?? '', photo: s.account?.base?.photo ?? '' } : s);
const local = () => forAccount(useStore.getState());

let queue: Promise<unknown> = Promise.resolve();
/** One at a time, in order. */
const inLine = <T>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job, job); queue = run.catch(() => undefined); return run; };

async function load(owner: string) {
  const remote = await call<Remote<Synced> | null>('load_my_data');
  if (!remote) {
    // Either they haven't picked a username yet, or the account was deleted somewhere else and this device is still signed in to nothing.
    if ((await supabase!.auth.getUser()).error?.code === 'user_not_found') { await supabase!.auth.signOut({ scope: 'local' }); forget(); }
    else useSync.setState({ nameless: true, username: undefined });
    return false;
  }
  useSync.setState({ nameless: false, username: remote.username });
  const resets = remote.resets ?? 0, had = agreed();
  // Started over on another device since this one last saved. What's here is from before, so it goes too.
  if (had?.base && resets > (had.resets ?? 0)) useStore.getState().set({ ...pick(blank), name: remote.data.name, privacy: remote.data.privacy, onboarded: false, account: { owner, base: null, rev: 0, resets } });
  if (remote.onboarded) {
    // Get the other device's cities ready first. Nothing below waits, so a tap in the meantime can't be lost.
    const theirs = remote.data, moved = await getReady({ ...blank, ...theirs, onboarded: true }), s = useStore.getState();
    // Someone can plan a day before they sign in or set up. That day comes along too.
    const now = forAccount(s), fresh = pick({ ...blank, ...theirs, ...moved }); // what an older database or app didn't save is filled in empty
    const merged = merge(s.account?.base ? { ...pick(blank), ...s.account.base } /* saved by an older version, it may lack newer fields */ : firstBase(pick(blank), now, fresh), now, fresh);
    s.set({ ...merged, ...(s.hold && { bio: s.bio, photo: s.photo }), onboarded: true, account: { owner, base: theirs, rev: remote.rev, resets } });
    stampUndated();
  } else useStore.getState().set({ account: { owner, base: null, rev: remote.rev, resets } });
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
    useStore.getState().set({ account: { owner, base: null, rev: 0 }, friends: [], incoming: [], outgoing: [], followers: [], blocked: [], reported: [], trust: {}, view: { view: 'locals' } }); // sample friends stay behind
    stale = true;
  }
  try {
    for (let tries = 0; ; tries++) {
      if (stale && !(await load(owner))) return;
      const mine = local();
      if (!useStore.getState().onboarded || (agreed()!.base && sameData(mine, agreed()!.base!))) break;
      useSync.setState({ line: 'Saving…' });
      // The picture is by far the biggest part, so it's only sent when it's a new one.
      const { photo, ...rest } = mine, sent = agreed()!.base?.photo === photo ? rest : mine;
      try {
        const rev = await call<number>('save_my_data', { d: { ...sent, resets: agreed()!.resets ?? 0 }, scores: tasteOf({ ...useStore.getState(), ...mine }), base: agreed()!.rev });
        useStore.getState().set({ account: { owner, base: mine, rev, resets: agreed()!.resets } });
      } catch (e) {
        const gone = (e as Error).message === 'no profile'; // loading again finds out why
        if (!(e instanceof Stale || gone) || tries > 3) throw e;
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
const ask = (links: string[] = []) => authCalls(supabase!.auth, () => pageWith(sitePage(), links));
export async function signIn(email: string, password: string) {
  const { error } = await ask().signIn(email, password);
  if (error) throw error;
  await sync(true);
  await finishSignUp();
}
/** The name and username chosen before confirming an email. Does nothing unless this browser has a sign-up waiting for this very account. */
async function finishSignUp() {
  const p = await pendingSignUp(), who = p && (await supabase!.auth.getSession()).data.session?.user;
  if (!p || !who || !openFor(p, who)) return;
  let taken: unknown;
  if (p.id === who.id && p.username && useSync.getState().nameless) { // otherwise they've already finished on another device
    await call('claim_username', { wanted: p.username }).catch((e) => { taken = e; });
    await sync(true);
    useStore.getState().set({ name: p.name });
  }
  await dropPending();
  if (taken) throw taken; // they're asked for another one next
}
/** The other end of a confirmation link. Answers whether they're signed in, or still have to do that themselves. */
export async function finishConfirm(): Promise<boolean> {
  const { link, links } = useConfirm.getState();
  useConfirm.setState({ link: null, links: [] });
  if (!link) return false;
  if (!(await enterWith(link, await pendingSignUp(), supabase!.auth))) { await keepLinks(link, links, supabase!.auth).catch(() => undefined); return false; } // the invite is a bonus
  await sync(true);
  await finishSignUp();
  return true;
}
export async function resendConfirm(email: string) {
  const p = await pendingSignUp(), { error } = await ask(p?.email === email.trim() ? p.links : openLinks()).resend(email.trim());
  if (error) throw error;
}
/** If the username is taken, the account still exists and they're asked for another one next. */
export async function signUp(f: { name: string; username: string; email: string; password: string }) {
  const links = openLinks(), { data, error } = await ask(links).signUp(f.email.trim(), f.password);
  if (error) throw error;
  if (!data.session) {
    if (data.user) await keepPending({ id: data.user.id, email: f.email.trim(), name: f.name.trim(), username: f.username, ...(links.length && { links }) });
    throw Object.assign(new Error('confirm'), { code: 'confirm_email' });
  }
  let taken: unknown;
  await call('claim_username', { wanted: f.username }).catch((e) => { taken = e; });
  await sync(true);
  useStore.getState().set({ name: f.name.trim() });
  if (taken) throw taken;
}
export async function claimUsername(name: string) {
  try { await call('claim_username', { wanted: name }); } catch (e) {
    if ((e as { code?: string }).code !== '23503') throw e;
    await sync(true); // there's no account behind this sign-in any more, so this signs out
    throw Object.assign(new Error('gone'), { code: 'gone' });
  }
  await sync(true);
  await finishSignUp(); // the connection may have dropped before this could happen the first time
}
/** Emails a link that opens the website on a page for choosing a new password. */
export async function emailReset(email: string) {
  const { error } = await ask().reset(email.trim());
  if (error) throw error;
}
/** The other end of that link. Signs in with it, changes the password, then signs out every other device. */
export async function finishReset(next: string) {
  const { link } = useRecovery.getState(), auth = supabase!.auth, expired = Object.assign(new Error('expired'), { code: 'otp_expired' });
  if (!link || link === 'expired') throw expired;
  if ((await auth.setSession({ access_token: link.access, refresh_token: link.refresh })).error) { useRecovery.setState({ link: 'expired' }); throw expired; }
  const { error } = await auth.updateUser({ password: next });
  if (error && error.code !== 'same_password') throw error; // choosing the old one again is fine: they've remembered it
  useRecovery.setState({ link: null });
  await auth.signOut({ scope: 'others' });
  await sync(true);
}
/** Asks for the current password again, so a phone left unlocked isn't enough to take the account. Then signs out every other device. */
export async function changePassword(current: string, next: string) {
  const auth = supabase!.auth, checked = await ask().signIn(useSync.getState().email ?? '', current);
  if (checked.error) throw checked.error.code === 'invalid_credentials' ? Object.assign(new Error('wrong'), { code: 'wrong_password' }) : checked.error;
  const { error } = await auth.updateUser({ password: next });
  if (error) throw error;
  const others = await auth.signOut({ scope: 'others' });
  return { othersOut: !others.error };
}
const forget = (keep: Partial<Data> = {}) => { clearTimeout(timer); void dropPending(); letGo(); clearPeople(); useStore.getState().set({ ...blank, ...keep }); useSync.setState({ email: undefined, username: undefined, nameless: false, line: '' }); };
let warned = false;
/**
 * Saves first. If that fails, you stay signed in, because signing out clears this device.
 * Photos the account can't take (it's full, say) stop it once with a warning. Asking again signs out without them.
 */
export async function signOut() {
  if (useSync.getState().username) {
    await sync();
    if (!warned && (await settlePhotos())) { warned = true; throw Object.assign(new Error('photos waiting'), { code: 'photos_waiting' }); }
  }
  warned = false;
  await inLine(async () => { await supabase!.auth.signOut({ scope: 'local' }); const { onboarded, trips, draft } = useStore.getState(); forget(onboarded ? {} : { trips, draft }); }); // nothing is in the account until they've set up
}
/** Empties the account, or just this device without one. The account, its username, friends and blocks stay. If it fails, nothing is erased. */
export async function startOver() {
  await inLine(async () => {
    clearTimeout(timer);
    const s = useStore.getState(), mine = supabase && useSync.getState().username ? s.account : null;
    if (!mine) return s.set({ ...blank, sound: s.sound });
    const resets = await call<number>('reset_my_data');
    s.set({ ...pick(blank), draft: null, hold: false, name: s.name, privacy: s.privacy, onboarded: false, account: { owner: mine.owner, base: null, rev: 0, resets } });
    stale = true;
  });
  await sync(true).catch(() => undefined); // it's done by now; this only fetches the new version number
}
export async function deleteEverything() {
  await inLine(async () => {
    if (supabase && useSync.getState().email) { await call('delete_my_account'); await supabase.auth.signOut({ scope: 'local' }); }
    forget();
  });
}
