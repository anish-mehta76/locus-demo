import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { km } from '@/logic/geo';
import type { City } from '@/types';
import { Button, Muted, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { useFullScreen } from '@/ui/full-screen';
import { flightGeo } from './flight-geo';
import { FlightScene } from './flight-scene';

/** The trip across the map. The destination's places load underneath while this plays. */
export function Flight({ from, to, short, load, onDone, onCancel }: { from: City; to: City; short?: boolean; load: () => Promise<unknown>; onDone: () => void; onCancel: () => void }) {
  const t = useTheme(), reduced = useReducedMotion(), { width: W, height: H } = useWindowDimensions(), inset = useSafeAreaInsets();
  const distance = km(from, to), still = reduced || distance < 1;
  const by = distance > 400 ? 'plane' : distance > 30 ? 'train' : distance > 3 ? 'bus' : 'walk';
  const [landed, setLanded] = useState(false), [over, setOver] = useState(''), [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const done = useRef(false), geo = useMemo(() => flightGeo(from, to, W, H), [from, to, W, H]);
  const duration = short ? 1700 : Math.min(4000, 3000 + (distance / 6000) * 1000);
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
  return (
    <Animated.View entering={FadeIn.duration(MOTION.base)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, backgroundColor: t.c.bg, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Travelling from ${from.name} to ${to.name}. Skip.`} onPress={land} style={{ flex: 1 }}>
        <FlightScene geo={geo} by={by} from={from.name} to={to.name} W={W} H={H} duration={duration} still={still} onOver={setOver} onLanded={land} />
      </Pressable>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: inset.bottom + 32, alignItems: 'center', pointerEvents: 'box-none' }}>
        {landed ? (
          <Animated.View key="here" entering={still ? undefined : FadeInDown.duration(MOTION.slow)} style={card}>
            <T v="title" center>{to.name}</T>
            {state === 'loading' && <Muted>Finding the good places…</Muted>}
            {state === 'error' && <><T center>We couldn’t load {to.name}. Check your connection.</T><Button title="Try again" onPress={attempt} style={{ alignSelf: 'stretch' }} /><Button kind="plain" title="Go back" onPress={onCancel} /></>}
          </Animated.View>
        ) : <View style={[card, { pointerEvents: 'none', gap: 0 }]}><T v="item">{over && !still ? `Over ${over}` : `${from.name} to ${to.name}`}</T><Muted>Tap to skip</Muted></View>}
      </View>
    </Animated.View>
  );
}
