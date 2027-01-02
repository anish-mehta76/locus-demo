import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cityData, loadCity, loadOutlines } from '@/data';
import type { OutlinesFile } from '@/data/format';
import { km } from '@/logic/geo';
import type { City, Hood } from '@/types';
import { Button, Muted, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { useFullScreen } from '@/ui/full-screen';
import { flightGeo, LOCAL_KM, type LocalInput } from './flight-geo';
import { FlightScene } from './flight-scene';

/** The trip across the map, or a look around town when you're already there. The destination's places load underneath while this plays. */
export function Flight({ from, spot, to, short, load, onDone, onCancel }: { from: City; /** The home neighborhood, where a short trip starts. */ spot: Hood; to: City; short?: boolean; load: () => Promise<unknown>; onDone: () => void; onCancel: () => void }) {
  const t = useTheme(), reduced = useStill(), { width: W, height: H } = useWindowDimensions(), inset = useSafeAreaInsets();
  const distance = km(from, to), still = reduced, same = from.id === to.id, local = distance < LOCAL_KM;
  const by = same ? 'home' : distance > 400 ? 'plane' : distance > 30 ? 'train' : distance > 3 ? 'bus' : 'walk';
  const [landed, setLanded] = useState(false), [over, setOver] = useState(''), [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const done = useRef(false), close = useCloseUp(from, to, spot.id, local);
  const geo = useMemo(() => {
    if (close === undefined) return null;
    // Read again here: the neighborhood's position is only known once its city has loaded.
    const at = close?.from.hoods.find((h) => h.id === spot.id), start = at ? { ...from, lat: at.lat, lng: at.lng } : from;
    return flightGeo(start, same ? start : to, W, H, close);
  }, [close, from, to, same, spot.id, W, H]);
  const duration = same ? (short ? 1500 : 2600) : short ? 1700 : Math.min(4000, 3000 + (distance / 6000) * 1000);
  useFullScreen();
  const land = useCallback(() => setLanded(true), []);
  const attempt = useCallback(() => { setState('loading'); load().then(() => setState('ready'), () => setState('error')); }, [load]);
  useEffect(attempt, [attempt]);
  // Arriving needs both: the plane has landed (or been skipped) and the places are loaded.
  useEffect(() => {
    if (!landed || state !== 'ready' || done.current) return;
    const id = setTimeout(() => { done.current = true; onDone(); }, still ? 200 : 650);
    return () => clearTimeout(id);
  }, [landed, state, onDone, still]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: KeyboardEvent) => { if (e.key !== 'Tab') land(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [land]);
  const card = { alignItems: 'center' as const, gap: 6, backgroundColor: t.c.bg, borderRadius: 28, paddingHorizontal: 26, paddingVertical: 14, ...t.shadow };
  const title = same ? `Looking around ${to.name}` : `${from.name} to ${to.name}`;
  return (
    <Animated.View entering={FadeIn.duration(MOTION.base)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, backgroundColor: t.c.bg, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Skip.`} onPress={land} style={{ flex: 1 }}>
        {geo && <FlightScene geo={geo} by={by} from={from.name} to={to.name} W={W} H={H} duration={duration} still={still} onOver={setOver} onLanded={land} />}
      </Pressable>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: inset.bottom + 32, alignItems: 'center', pointerEvents: 'box-none' }}>
        {landed ? (
          <Animated.View key="here" entering={still ? undefined : FadeInDown.duration(MOTION.slow)} style={card}>
            <T v="title" center>{to.name}</T>
            {state === 'loading' && <Muted>Finding the good places…</Muted>}
            {state === 'error' && <><T center>We couldn’t load {to.name}. Check your connection.</T><Button title="Try again" onPress={attempt} style={{ alignSelf: 'stretch' }} /><Button kind="plain" title="Go back" onPress={onCancel} /></>}
          </Animated.View>
        ) : <View style={[card, { pointerEvents: 'none', gap: 0 }]}><T v="item">{over && !still && !local ? `Over ${over}` : title}</T><Muted>Tap to skip</Muted></View>}
      </View>
    </Animated.View>
  );
}

/** Neighborhoods and shorelines for a short trip. Undefined while they load; null when there's nothing to show or it took too long. */
function useCloseUp(from: City, to: City, homeHood: string, local: boolean) {
  const [close, setClose] = useState<LocalInput | null | undefined>(local ? undefined : null);
  useEffect(() => {
    if (!local) return;
    let over = false, outlines: OutlinesFile | null = null;
    const go = () => {
      if (over) return;
      over = true;
      const a = cityData(from.id), b = cityData(to.id);
      setClose(a && b ? { from: a, to: b, homeHood, outlines } : null);
    };
    const shores = loadOutlines().then((o) => { outlines = o; }, () => {});
    Promise.all([loadCity(from.id), loadCity(to.id), shores]).then(go, go);
    const id = setTimeout(go, 1500);
    return () => { over = true; clearTimeout(id); };
  }, [from, to, homeHood, local]);
  return close;
}
