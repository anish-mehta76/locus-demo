import { create } from 'zustand';
import { call } from '@/data/account';
import { mergeItems, type FeedItem, type Filter } from '@/logic/feed';
import { useStore } from '.';
import { sync } from './sync';

/** What real friends have been up to, page by page. In memory only: it belongs to them, and they can stop sharing at any time. */
export type FeedPage = { items: FeedItem[]; next: string | null; state: 'loading' | 'ready' | 'failed'; /** When it was last read from the top. */ at: number };
/** One of the feed's filters, or one person's part of it. */
export type FeedKey = Filter | `@${string}`;
type Reply = { items: FeedItem[]; next: string | null };
export const useFeed = create<{ owner?: string; by: Partial<Record<FeedKey, FeedPage>> }>()(() => ({ by: {} }));
const PAGE = 20, FRESH = 60000;
const owner = () => useStore.getState().account?.owner;
/** Someone else's pages never show, even for a moment. */
const pageOf = (f: FeedKey) => { const s = useFeed.getState(); return s.owner === owner() ? s.by[f] : undefined; };
const put = (who: string, f: FeedKey, p: FeedPage) => useFeed.setState((s) => ({ owner: who, by: { ...(s.owner === who && s.by), [f]: p } }));
const turn: Partial<Record<FeedKey, number>> = {};

async function read(f: FeedKey, more: boolean) {
  const who = owner(), had = pageOf(f), before = more ? had?.next ?? null : null;
  if (!who || (more && (!before || had?.state === 'loading'))) return;
  const mine = (turn[f] = (turn[f] ?? 0) + 1), old = had ?? { items: [], next: null, at: 0 };
  put(who, f, { ...old, state: 'loading' });
  try {
    const r = await (f.startsWith('@') ? call<Reply>('person_feed', { who: f.slice(1), before, how_many: PAGE }) : call<Reply>('friend_feed', { before, how_many: PAGE, kind: f }));
    if (owner() !== who || turn[f] !== mine) return;
    put(who, f, { items: mergeItems(more ? [...old.items, ...r.items] : r.items), next: r.next, state: 'ready', at: more ? old.at : Date.now() });
  } catch { if (owner() === who && turn[f] === mine) put(who, f, { ...old, state: 'failed' }); }
}
/** Reads from the top, unless that was done a moment ago. */
export const openFeed = (f: FeedKey) => { const p = pageOf(f); return p && (p.state === 'loading' || (p.state === 'ready' && Date.now() - p.at < FRESH)) ? Promise.resolve() : read(f, false); };
export const moreFeed = (f: FeedKey) => read(f, true);
/** Picks up wherever it stopped. */
export const retryFeed = (f: FeedKey) => read(f, !!pageOf(f)?.next);

/**
 * Turns your own sharing on or off, and saves it right away. If saving fails the choice stands and sync keeps trying:
 * going back to "on" by itself after someone chose "off" would be worse than being late.
 */
export async function shareActivity(on: boolean) {
  useStore.getState().set({ activity: on });
  if (owner()) await sync();
}
/** Keeps a copy for us and hides their words about this place. Undone here if it doesn't get through. */
export async function reportActivity(who: string, placeId: string) {
  await call('report_activity', { who, place: placeId });
  const s = useStore.getState(), k = `${who}|${placeId}`;
  if (!s.reported.includes(k)) s.set({ reported: [...s.reported, k] });
}
