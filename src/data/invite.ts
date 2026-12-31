import { create } from 'zustand';
import { BRAND } from '@/config/brand';
import { USERNAME } from '@/logic/age';
import { openedWith, sitePage } from './opened';

/** An invite link only says who sent it. Opening one never adds anybody: the person who opens it taps to ask, and the sender still accepts. */
export function inviteUrl(username: string) {
  const site = sitePage();
  // The published site has a small page for invites, so a chat app's preview says "Join me on Locus" (scripts/make-preview.mjs). It passes the name on.
  return `${site}${site === BRAND.site ? 'join/' : ''}#friend=${username}`;
}
/** What gets sent: a line from them, then the link. */
export const inviteMessage = (username: string) => ({ text: `Join me on ${BRAND.name}! We can share our favorite places and plan days out together.`, url: inviteUrl(username) });
export function readInvite(hash: string): string | null {
  const who = /^#friend=(.+)$/.exec(hash)?.[1]?.toLowerCase() ?? '';
  return USERNAME.test(who) ? who : null;
}
// Kept for this tab, so a reload halfway through making an account doesn't lose it.
const KEY = 'locus-invite', tab = () => (globalThis as { sessionStorage?: Storage }).sessionStorage;
const kept = () => { try { return readInvite(`#friend=${tab()?.getItem(KEY) ?? ''}`); } catch { return null; } };
const keep = (from: string | null) => { try { if (from) tab()?.setItem(KEY, from); else tab()?.removeItem(KEY); } catch { /* storage is off: it lasts until a reload */ } };
const opened = openedWith(readInvite);
if (opened) keep(opened);
export const useInvite = create<{ from: string | null }>()(() => ({ from: opened ?? kept() }));
export const takeInvite = (from: string) => { keep(from); useInvite.setState({ from }); };
export const dropInvite = () => { keep(null); useInvite.setState({ from: null }); };
