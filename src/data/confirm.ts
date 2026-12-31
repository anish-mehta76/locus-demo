import { create } from 'zustand';
import { storage } from '@/store/storage';
import { bringBack, letGo, linksIn, readLinks } from './carry';
import { openedWith } from './opened';

/**
 * Confirming an email address, for when Supabase is set to ask for it. Until then every sign-up comes with a session and none of this happens.
 *
 * The link in the email carries a way in. Anyone can send anyone a link, though, and following one that belongs to somebody else would put
 * you in their account, saving your places there. So it only signs in the browser that made the account, and everyone else signs in by hand.
 */
export type ConfirmLink = { access: string; refresh: string };
export function readConfirm(hash: string): ConfirmLink | null {
  const q = new URLSearchParams(hash.replace(/^#/, '')), access = q.get('access_token'), refresh = q.get('refresh_token');
  return q.get('type') === 'signup' && access && refresh ? { access, refresh } : null;
}
/** Who is signing up here, kept until they've confirmed. Never the password. `links` is the invite they came from, if there was one. */
export type Pending = { id: string; email: string; name: string; username: string; at: number; links?: string[] };
const KEY = 'locus-signup', WEEK = 7 * 864e5;
export function readPending(text: string | null, now = Date.now()): Pending | null {
  try {
    const p = JSON.parse(text ?? 'null') as Pending | null;
    return p && [p.id, p.email, p.name, p.username].every((x) => typeof x === 'string') && p.id && now - p.at < WEEK ? { ...p, links: readLinks(p.links) } : null;
  } catch { return null; }
}
/** Invites that came with the link. Only read beside one, so reloading the page later doesn't bring them up again. */
type Page = { location?: { hash: string; search?: string; pathname: string }; history?: { state: unknown }; History?: { prototype: { replaceState(a: unknown, b: string, c: string): void } } };
function linksHere(): string[] {
  const web = globalThis as unknown as Page, links = web.location && readConfirm(web.location.hash) ? linksIn(web.location.search ?? '') : [];
  // Off the address bar too. The published page has a replaceState of its own that would leave them there (scripts/make-preview.mjs).
  if (links.length) try { web.History!.prototype.replaceState.call(web.history, web.history!.state, '', web.location!.pathname + web.location!.hash); } catch { /* an embedded page doesn't own its address */ }
  return links;
}
export const useConfirm = create<{ link: ConfirmLink | null; links: string[]; pending: Pending | null }>()(() => ({ links: linksHere(), link: openedWith(readConfirm), pending: null }));
const loaded = storage.getItem(KEY).then((x) => { if (!useConfirm.getState().pending) useConfirm.setState({ pending: readPending(x) }); });
export const pendingSignUp = async () => { await loaded; return useConfirm.getState().pending; };
export async function keepPending(p: Omit<Pending, 'at'>) { const pending = { ...p, at: Date.now() }; await loaded; useConfirm.setState({ pending }); await storage.setItem(KEY, JSON.stringify(pending)); }
export async function dropPending() { await loaded; if (!useConfirm.getState().pending) return; useConfirm.setState({ pending: null }); await storage.removeItem(KEY); }

type Auth = {
  getUser(access: string): Promise<{ data: { user: { id: string; email?: string } | null } }>; getSession(): Promise<{ data: { session: { user: { id: string } } | null } }>;
  setSession(s: { access_token: string; refresh_token: string }): Promise<{ error: unknown }>;
};
/** Uses the link if it's for the account this browser just made, asking the server whose it is. Says whether they're in now. */
export async function enterWith(link: ConfirmLink, pending: Pending | null, auth: Auth): Promise<boolean> {
  if (!pending) return false;
  const now = (await auth.getSession()).data.session?.user.id;
  if (now) return now === pending.id;
  if ((await auth.getUser(link.access)).data.user?.id !== pending.id) return false;
  return !(await auth.setSession({ access_token: link.access, refresh_token: link.refresh })).error;
}

/**
 * For a browser that didn't make the account: keeps the invite the link came with until its owner signs in here. Does nothing if someone is
 * already signed in, or somebody else's sign-up is waiting, since then it isn't clear who is looking.
 */
export async function keepLinks(link: ConfirmLink, links: string[], auth: Pick<Auth, 'getUser' | 'getSession'>) {
  if (!links.length || (await pendingSignUp()) || (await auth.getSession()).data.session) return;
  const user = (await auth.getUser(link.access)).data.user;
  if (user?.email) await keepPending({ id: user.id, email: user.email, name: '', username: '', links });
}
/** Whoever just signed in gets the waiting invite back only if it's theirs. For anyone else it's closed here, and goes on waiting for its owner. */
export function openFor(p: Pending, who: { id: string; email?: string }): boolean {
  // The same email under another id: they already had an account, and signed in to it instead.
  const theirs = p.id === who.id || (!!who.email && p.email.toLowerCase() === who.email.toLowerCase());
  if (theirs) bringBack(p.links ?? []); else letGo(p.links ?? []);
  return theirs;
}
