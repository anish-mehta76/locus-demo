import { create } from 'zustand';
import { USERNAME } from '@/logic/age';
import { openedWith, sitePage } from './opened';

/** An invite link only says who sent it. Opening one never adds anybody: the person who opens it taps to ask, and the sender still accepts. */
export const inviteUrl = (username: string) => `${sitePage()}#friend=${username}`;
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
export const dropInvite = () => { keep(null); useInvite.setState({ from: null }); };
