import { BusFront, Footprints, House, Plane, TrainFront } from '@/ui/icons';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '@/ui/theme';
import type { Crossed, FlightGeo } from './flight-geo';

export type SceneProps = { geo: FlightGeo; by: 'home' | 'plane' | 'train' | 'bus' | 'walk'; from: string; to: string; W: number; H: number; duration: number; still: boolean; onOver: (state: string) => void; onLanded: () => void };
const APath = Animated.createAnimatedComponent(Path), ACircle = Animated.createAnimatedComponent(Circle), N = 90;

/** iPhone: the map is one drawing that the UI thread moves and scales. */
export function FlightScene({ geo, by, from, to, W, H, duration, still, onOver, onLanded }: SceneProps) {
  const t = useTheme(), time = useSharedValue(0);
  const Icon = { home: House, plane: Plane, train: TrainFront, bus: BusFront, walk: Footprints }[by];
  const s = useMemo(() => {
    const at = Array.from({ length: N + 1 }, (_, i) => geo.at(i / N)), idx = at.map((_, i) => i / N);
    // Draw at the widest view, then scale up from there.
    const k0 = Math.min(...at.map((v) => v.k)) * 1.6;
    return { idx, k0, p: at.map((v) => v.p), cx: at.map((v) => v.cx), cy: at.map((v) => v.cy), k: at.map((v) => v.k), x: at.map((v) => (v.x - v.cx) * v.k), y: at.map((v) => (v.y - v.cy) * v.k), r: at.map((v) => (v.angle * 180) / Math.PI) };
  }, [geo]);
  useEffect(() => {
    if (still) { time.value = 1; const id = setTimeout(onLanded, 500); return () => clearTimeout(id); }
    time.value = 0;
    time.value = withTiming(1, { duration, easing: Easing.linear }, (ok) => { 'worklet'; if (ok) scheduleOnRN(onLanded); });
  }, [still, duration, onLanded, time, geo]);
  const starts = geo.below.map((c) => c.from), names = geo.below.map((c) => c.name);
  const say = (i: number) => onOver(names[i] ?? '');
  useAnimatedReaction(() => { const p = interpolate(time.value, s.idx, s.p); let i = -1; starts.forEach((f, j) => { if (p >= f - 0.005) i = j; }); return i; }, (i, was) => { if (i !== was) scheduleOnRN(say, i); });
  const box = 2200, half = box / 2, ox = (geo.a[0] + geo.b[0]) / 2, oy = (geo.a[1] + geo.b[1]) / 2;
  const world = useAnimatedStyle(() => {
    const k = interpolate(time.value, s.idx, s.k), z = k / s.k0;
    return { transform: [{ translateX: W / 2 - half + (ox - interpolate(time.value, s.idx, s.cx)) * k }, { translateY: H / 2 - half + (oy - interpolate(time.value, s.idx, s.cy)) * k }, { scale: z }] };
  });
  const craft = useAnimatedStyle(() => ({ transform: [{ translateX: W / 2 - 28 + interpolate(time.value, s.idx, s.x) }, { translateY: H / 2 - 28 + interpolate(time.value, s.idx, s.y) }, { rotate: by === 'plane' ? `${interpolate(time.value, s.idx, s.r) + 45}deg` : '0deg' }, { scale: 0.85 + 0.35 * Math.sin(interpolate(time.value, s.idx, s.p) * Math.PI) }] }));
  const trail = useAnimatedProps(() => ({ strokeDashoffset: geo.length * (1 - interpolate(time.value, s.idx, s.p)) }));
  const line = 1 / s.k0;
  return (
    <View style={{ width: W, height: H, overflow: 'hidden', backgroundColor: geo.sphere ? t.c.bg : t.c.water }}>
      <Animated.View style={[{ position: 'absolute', width: box, height: box }, world]}>
        <Svg width={box} height={box} viewBox={`${ox - half * line} ${oy - half * line} ${box * line} ${box * line}`}>
          {!!geo.sphere && <Path d={geo.sphere} fill={t.c.water} />}
          {!!geo.land && <><Path d={geo.land} fill={geo.sphere ? t.c.land : t.c.line} stroke={t.c.line} strokeWidth={line * 0.6} /></>}
          {!!geo.states && !geo.local?.land.length && <Path d={geo.states} fill={t.c.land} />}
          {geo.local && <>
            {geo.local.land.map((d, i) => <Path key={i} d={d} fillRule="evenodd" fill={t.c.line} stroke={t.dark ? '#43525B' : '#C3D0D0'} strokeWidth={line} />)}
            <Path d={geo.local.hoods} fillRule="evenodd" fill={t.c.land} stroke={t.dark ? '#43525B' : '#C3D0D0'} strokeWidth={line} />
            <Path d={geo.local.parks} fillRule="evenodd" fill={t.dark ? '#1F3A2C' : '#D3E9C6'} />
            <Path d={geo.local.home} fillRule="evenodd" fill={t.dark ? '#5C7A22' : '#D3F06A'} stroke={t.c.ink} strokeWidth={line * 1.4} />
            {geo.local.reach > 0 && !still && <Ripple x={geo.a[0]} y={geo.a[1]} reach={geo.local.reach} time={time} width={line * 2.5} color={t.c.route} />}
            {geo.local.spots.map((q) => <Spot key={q.name} x={q.x} y={q.y} from={q.from} time={time} r={6 / geo.at(1).k} color={t.c.route} edge={t.c.bg} />)}
          </>}
          {geo.crossed.filter((c) => c.role !== 'home').map((c) => <Tint key={c.name} c={c} time={time} idx={s.idx} p={s.p} color={c.role === 'over' ? t.c.accentSoft : t.c.accent} />)}
          {!!geo.states && !geo.local?.land.length && <Path d={geo.states} fill="none" stroke={t.dark ? '#43525B' : '#C3D0D0'} strokeWidth={line} />}
          {geo.crossed.filter((c) => c.role !== 'over').map((c) => <Path key={c.name} d={c.d} fill="none" stroke={t.c.ink} strokeWidth={line * 1.4} />)}
          <APath d={geo.route} fill="none" stroke={t.c.route} strokeWidth={line * 3} strokeLinecap="round" strokeDasharray={[geo.length, geo.length]} animatedProps={trail} />
        </Svg>
      </Animated.View>
      <Animated.View accessibilityLabel={`${from} to ${to}`} style={[{ position: 'absolute', width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.action }, craft]}><Icon size={30} color={t.c.onAction} strokeWidth={2.2} /></Animated.View>
    </View>
  );
}
function Tint({ c, time, idx, p, color }: { c: Crossed; time: SharedValue<number>; idx: number[]; p: number[]; color: string }) {
  const a = useAnimatedProps(() => { const k = Math.max(0, Math.min(1, (interpolate(time.value, idx, p) - c.from) / 0.06 + 0.5)); return { fillOpacity: c.role === 'start' ? 1 : c.role === 'end' ? 0.35 + 0.65 * k : k }; });
  return <APath d={c.d} fill={color} animatedProps={a} />;
}
/** Spreads out from home; each spot waits for it. */
function Ripple({ x, y, reach, time, width, color }: { x: number; y: number; reach: number; time: SharedValue<number>; width: number; color: string }) {
  const a = useAnimatedProps(() => { const u = Math.max(0, Math.min(1, (time.value - 0.08) / 0.72)); return { r: reach * u, strokeOpacity: u > 0 ? 0.7 * (1 - u * u) : 0 }; });
  return <ACircle cx={x} cy={y} fill="none" stroke={color} strokeWidth={width} animatedProps={a} />;
}
function Spot({ x, y, from, time, r, color, edge }: { x: number; y: number; from: number; time: SharedValue<number>; r: number; color: string; edge: string }) {
  const a = useAnimatedProps(() => { const u = Math.max(0, Math.min(1, (time.value - from) / 0.09)); return { r: r * Math.min(1, u * 2) * (1 + 0.45 * Math.sin(u * Math.PI)), opacity: u > 0 ? 1 : 0 }; });
  return <ACircle cx={x} cy={y} fill={color} stroke={edge} strokeWidth={r / 3} animatedProps={a} />;
}
