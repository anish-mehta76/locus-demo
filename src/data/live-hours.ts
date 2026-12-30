import { useEffect, useState } from 'react';
import { parseLive, type LiveHours } from '@/logic/hours';
import type { Place } from '@/types';
import { supabase } from './account';

/** The address of supabase/functions/place-hours. Without it nothing is asked for, and hours keep their honest labels. */
const URL_ = process.env.EXPO_PUBLIC_HOURS_URL ?? '';
export const LIVE_HOURS_ON = /^https:\/\/|^http:\/\/localhost[:/]/.test(URL_);
/** Null for any failure at all: no match, no signal, an odd answer. 'off' for anyone the server doesn't answer: only accounts on its list. */
export async function fetchLiveHours(p: Place, signal?: AbortSignal): Promise<LiveHours | null | 'off'> {
  if (!LIVE_HOURS_ON || p.demo || p.path) return null;
  try {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!token) return 'off';
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ placeId: p.id }), signal });
    if (r.status === 401 || r.status === 403) return 'off';
    return r.ok ? parseLive(await r.json()) : null;
  } catch { return null; }
}
export type LiveState = { live: LiveHours | null; state: 'off' | 'loading' | 'ready' | 'failed' };
/** For one place on screen. Google doesn't allow keeping its hours, so they go when the screen does. */
export function useLiveHours(p: Place): LiveState {
  const on = LIVE_HOURS_ON && !p.demo && !p.path, [got, setGot] = useState<{ id: string; live: LiveHours | null | 'off' } | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 8000);
    let here = true;
    fetchLiveHours(p, stop.signal).then((live) => { clearTimeout(late); if (here) setGot({ id: p.id, live }); });
    return () => { here = false; clearTimeout(late); stop.abort(); };
  }, [on, p]);
  if (!on) return { live: null, state: 'off' };
  if (got?.id === p.id && got.live === 'off') return { live: null, state: 'off' };
  return got?.id !== p.id || got.live === 'off' ? { live: null, state: 'loading' } : { live: got.live, state: got.live ? 'ready' : 'failed' };
}
