import { useEffect, useMemo, useState } from 'react';
import { cityData, loadCity } from '@/data';
import { citiesNear, useHere } from '@/data/location';
import { km } from '@/logic/geo';
import { deviceNow, openState } from '@/logic/hours';
import { placeScore } from '@/logic/score';
import { useScoreInput } from '@/store';
import type { Place } from '@/types';

const NONE = {}, REACH = 2.5; // km
export type Near = { p: Place; d: number };
/** What's close by right now, best first. Works nothing out until `on`, and never asks for the location itself: `ask` does, from a tap. */
export function useNearby(on: boolean) {
  const { at, state, ask, forget } = useHere(), input = useScoreInput('mix', NONE);
  const [loaded, setLoaded] = useState<{ at: typeof at; ids: string[]; failed: boolean } | null>(null), [hide, setHide] = useState(true), [again, setAgain] = useState(0), [now, setNow] = useState(deviceNow);
  useEffect(() => { if (!on) return; setNow(deviceNow()); const id = setInterval(() => setNow(deviceNow()), 60000); return () => clearInterval(id); }, [on]);
  useEffect(() => {
    if (!at || !on) return;
    let live = true;
    const near = citiesNear(at);
    Promise.allSettled(near.map((c) => loadCity(c.id))).then((r) => { if (live) setLoaded({ at, ids: near.map((c) => c.id).filter((id) => cityData(id)), failed: r.some((x) => x.status === 'rejected') }); });
    return () => { live = false; };
  }, [at, again, on]);
  const ready = !!at && loaded?.at === at;
  const found = useMemo((): Near[] => (!on || !at || loaded?.at !== at ? [] : loaded.ids.flatMap((id) => cityData(id)!.places).map((p) => ({ p, d: km(at, p) })).filter((x) => x.d <= REACH)
    // Close beats slightly better: a mile costs about 25 points.
    .map((x) => ({ ...x, v: placeScore(input, x.p) - x.d * 16 })).sort((a, b) => b.v - a.v)), [on, at, loaded, input]);
  const list = useMemo(() => (hide ? found.filter(({ p }) => openState(p, now) !== 'likely closed') : found), [hide, found, now]);
  return { at, state, ask, ready, list, now, hide, setHide, /** Something is close, even if it's all closed. */ any: found.length > 0, failed: !!loaded?.failed, retry: () => { setLoaded(null); setAgain((n) => n + 1); }, clear: () => { forget(); setLoaded(null); } };
}
export type Nearby = ReturnType<typeof useNearby>;
