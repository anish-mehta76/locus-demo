import { geoAzimuthalEqualArea, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { BusFront, Footprints, Plane, TrainFront } from '@/ui/icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, FadeIn, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import landJson from '@/data/land.json';
import { greatCircle, km } from '@/logic/geo';
import type { City } from '@/types';
import { Button, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

const land = landJson as unknown as GeoPermissibleObjects;
const APath = Animated.createAnimatedComponent(Path);
const STEPS = 60;

/**
 * Zoom out from home, follow the curve, zoom in on the destination. The world is drawn once and only
 * moved and scaled, so it stays smooth. The place list loads underneath while this plays.
 */
export function Flight({ from, to, short, load, onDone, onCancel }: { from: City; to: City; short?: boolean; load: () => Promise<unknown>; onDone: () => void; onCancel: () => void }) {
  const t = useTheme(), still = useReducedMotion(), { width: W, height: H } = useWindowDimensions(), inset = useSafeAreaInsets();
  const distance = km(from, to);
  const by = distance > 400 ? 'plane' : distance > 30 ? 'train' : distance > 3 ? 'bus' : 'walk';
  const Vehicle = { plane: Plane, train: TrainFront, bus: BusFront, walk: Footprints }[by];
  const [landed, setLanded] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const done = useRef(false);

  const geo = useMemo(() => {
    const pts = greatCircle(from, to, STEPS), mid = pts[STEPS / 2];
    const arc = distance / 111.2;
    // Looking slightly to one side of the route is what makes it read as a curve.
    const tilt = Math.min(22, arc * 0.28) * (mid.lat > 45 ? -1 : 1);
    const wide = arc > 120;
    const p = (wide ? geoAzimuthalEqualArea().clipAngle(179) : geoOrthographic().clipAngle(90)).rotate([-mid.lng, -Math.max(-70, Math.min(70, mid.lat + tilt))]).translate([W / 2, H / 2]).precision(0.6);
    p.scale(1000);
    const raw = pts.map((q) => p([q.lng, q.lat])!);
    const span = Math.max((Math.max(...raw.map((r) => r[0])) - Math.min(...raw.map((r) => r[0]))) / (W * 0.62), (Math.max(...raw.map((r) => r[1])) - Math.min(...raw.map((r) => r[1]))) / (H * 0.42), 1e-6);
    p.scale(Math.min(1000 / span, 60000));
    const xy = pts.map((q) => p([q.lng, q.lat])!);
    const mx = (Math.max(...xy.map((r) => r[0])) + Math.min(...xy.map((r) => r[0]))) / 2, my = (Math.max(...xy.map((r) => r[1])) + Math.min(...xy.map((r) => r[1]))) / 2;
    p.translate([W - mx, H - my]);
    // Over short distances the globe looks flat, so lift the middle of the route a little.
    const flat = pts.map((q) => p([q.lng, q.lat])!), [s0, s1] = [flat[0], flat[STEPS]], bow = 0.2 * Math.max(0, 1 - arc / 60) * (s1[0] < s0[0] ? 1 : -1);
    const line = flat.map(([x, y], i) => { const k = Math.sin((i / STEPS) * Math.PI) * bow; return [x - (s1[1] - s0[1]) * k, y + (s1[0] - s0[0]) * k] as [number, number]; });
    const path = geoPath(p);
    const len = line.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - line[i][0], q[1] - line[i][1]), 0);
    return { sphere: path({ type: 'Sphere' }) ?? '', land: arc > 3 ? path(land) ?? '' : '', line, len, d: `M${line.map((q) => q.join(' ')).join('L')}` };
  }, [from, to, distance, W, H]);

  const xs = geo.line.map((p) => p[0]), ys = geo.line.map((p) => p[1]), idx = xs.map((_, i) => i / STEPS);
  const angles = geo.line.map((p, i) => { const a = geo.line[Math.max(0, i - 1)], b = geo.line[Math.min(STEPS, i + 1)]; return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; });
  const total = short ? 1500 : Math.min(4000, 2500 + (distance / 12000) * 1500);
  const zoom = useSharedValue(0), go = useSharedValue(0), fade = useSharedValue(0);

  const attempt = useCallback(() => { setState('loading'); load().then(() => setState('ready'), () => setState('error')); }, [load]);
  useEffect(attempt, [attempt]);
  const land_ = useCallback(() => setLanded(true), []);
  useEffect(() => {
    fade.value = withTiming(1, { duration: MOTION.base });
    if (still) { zoom.value = 1; go.value = 1; const id = setTimeout(land_, 700); return () => clearTimeout(id); }
    zoom.value = withTiming(1, { duration: total, easing: MOTION.inOut });
    go.value = withDelay(total * 0.2, withTiming(1, { duration: total * 0.62, easing: MOTION.inOut }, (ok) => { if (ok) scheduleOnRN(land_); }));
  }, [still, total, zoom, go, fade, land_]);
  // Arriving needs both: the plane has landed (or been skipped) and the places are loaded.
  useEffect(() => {
    if (!landed || state !== 'ready' || done.current) return;
    const id = setTimeout(() => { done.current = true; onDone(); }, still ? 200 : 650);
    return () => clearTimeout(id);
  }, [landed, state, onDone, still]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: KeyboardEvent) => { if (e.key !== 'Tab') setLanded(true); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const [a, b] = [geo.line[0], geo.line[STEPS]];
  const world = useAnimatedStyle(() => {
    const z = interpolate(zoom.value, [0, 0.25, 0.75, 1], [2.6, 1, 1, 2.4], Extrapolation.CLAMP);
    const fx = interpolate(zoom.value, [0, 0.25, 0.75, 1], [a[0], W / 2, W / 2, b[0]]), fy = interpolate(zoom.value, [0, 0.25, 0.75, 1], [a[1], H / 2, H / 2, b[1]]);
    return { opacity: fade.value, transform: [{ translateX: (W / 2 - fx) * z }, { translateY: (H / 2 - fy) * z }, { scale: z }] };
  });
  const craft = useAnimatedStyle(() => {
    const z = interpolate(zoom.value, [0, 0.25, 0.75, 1], [2.6, 1, 1, 2.4], Extrapolation.CLAMP);
    const lift = by === 'plane' ? 1 + 0.35 * Math.sin(go.value * Math.PI) : 1;
    return { transform: [{ translateX: interpolate(go.value, idx, xs) - 24 }, { translateY: interpolate(go.value, idx, ys) - 24 }, { rotate: by === 'plane' ? `${interpolate(go.value, idx, angles) + 45}deg` : '0deg' }, { scale: lift / z }] };
  });
  const trail = useAnimatedProps(() => ({ strokeDashoffset: geo.len * (1 - go.value) }));
  const sea = t.dark ? t.c.surface : t.c.water;
  return (
    <View style={{ position: 'absolute', inset: 0, zIndex: 50, backgroundColor: t.c.bg, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Travelling from ${from.name} to ${to.name}. Skip.`} onPress={() => setLanded(true)} style={{ flex: 1 }}>
        <Animated.View style={[{ width: W, height: H }, world]}>
          <Svg width={W} height={H} style={{ overflow: 'visible' }}>
            {geo.land ? <><Path d={geo.sphere} fill={sea} /><Path d={geo.land} fill={t.dark ? t.c.line : t.art.sky[0]} stroke={t.c.muted} strokeWidth={0.6} strokeOpacity={0.4} /></> : <Circle cx={W / 2} cy={H / 2} r={Math.min(W, H) * 0.46} fill={t.c.accentSoft} />}
            <APath d={geo.d} fill="none" stroke={t.c.accent} strokeWidth={3} strokeLinecap="round" strokeDasharray={[geo.len, geo.len]} animatedProps={trail} />
            <Circle cx={a[0]} cy={a[1]} r={5} fill={t.c.ink} /><Circle cx={b[0]} cy={b[1]} r={5} fill={t.c.accent} />
          </Svg>
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.accent }, craft]}><Vehicle size={26} color={t.c.onAccent} strokeWidth={2.2} /></Animated.View>
        </Animated.View>
      </Pressable>
      <View style={{ position: 'absolute', left: 24, right: 24, bottom: inset.bottom + 36, alignItems: 'center', gap: 6, pointerEvents: 'box-none' }}>
        {landed ? (
          <Animated.View entering={still ? undefined : FadeIn.duration(MOTION.base)} style={{ alignItems: 'center', gap: 10, backgroundColor: t.c.bg, borderRadius: t.radius, paddingHorizontal: 22, paddingVertical: 12 }}>
            <T v="hero" center>{to.name}</T>
            {state === 'loading' && <T color={t.c.muted}>Fetching the good places…</T>}
            {state === 'error' && <><T center>We couldn’t load {to.name}. Check your connection.</T><Button title="Try again" onPress={attempt} /><Button kind="plain" title="Go back" onPress={onCancel} /></>}
          </Animated.View>
        ) : <View style={{ backgroundColor: t.c.bg, borderRadius: t.radius, paddingHorizontal: 14, paddingVertical: 6 }}><T v="small" bold center>{from.name} to {to.name}. Tap to skip.</T></View>}
      </View>
    </View>
  );
}
