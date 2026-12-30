import { useEffect, useState } from 'react';
import { parseLive, type LiveHours } from '@/logic/hours';
import type { Place } from '@/types';

/** The address of supabase/functions/place-hours. Without it nothing is asked for, and hours keep their honest labels. */
const URL_ = process.env.EXPO_PUBLIC_HOURS_URL ?? '';
export const LIVE_HOURS_ON = /^https:\/\/|^http:\/\/localhost[:/]/.test(URL_);
/** Null for any failure at all: no match, no signal, an odd answer. */
export async function fetchLiveHours(p: Place, signal?: AbortSignal): Promise<LiveHours | null> {
  if (!LIVE_HOURS_ON || p.demo || p.path) return null;
  try {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: p.name, lat: p.lat, lng: p.lng }), signal });
    return r.ok ? parseLive(await r.json()) : null;
  } catch { return null; }
}
export type LiveState = { live: LiveHours | null; state: 'off' | 'loading' | 'ready' | 'failed' };
/** For one place on screen. Google doesn't allow keeping its hours, so they go when the screen does. */
export function useLiveHours(p: Place): LiveState {
  const on = LIVE_HOURS_ON && !p.demo && !p.path, [got, setGot] = useState<{ id: string; live: LiveHours | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 8000);
    let here = true;
    fetchLiveHours(p, stop.signal).then((live) => { clearTimeout(late); if (here) setGot({ id: p.id, live }); });
    return () => { here = false; clearTimeout(late); stop.abort(); };
  }, [on, p]);
  if (!on) return { live: null, state: 'off' };
  return got?.id !== p.id ? { live: null, state: 'loading' } : { live: got.live, state: got.live ? 'ready' : 'failed' };
}
