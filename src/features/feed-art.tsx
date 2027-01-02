import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { Tag } from '@/config/tags';
import { tap } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

export const INK = '#0F1720', SOFT = '#33404B', PAPER = '#FFFDF7';
/** The flat color behind each sort of outing. Light enough for dark ink, so they stay the same in dark mode. */
export const PAINT: Record<Tag, string> = { eat: '#FFC9A8', cafe: '#F3D6B0', drinks: '#F0C6EC', live: '#D9CCF7', museums: '#BFD9FB', sights: '#FFE08A', aquarium: '#A9DDEB', zoo: '#CDEBAE', fun: '#FFC2D4', outdoors: '#A8E0C4', walks: '#A9E3DC', movies: '#D3DAE3', shopping: '#DDF08F' };
export type K = SharedValue<number>;
const part = (k: number, from: number, to: number) => { 'worklet'; return Math.max(0, Math.min(1, (k - from) / (to - from))); };
const ACircle = Animated.createAnimatedComponent(Circle);

/** A card that springs in and plays its picture once, then again when it's touched. */
export function PlayCard({ label, onPress, i = 0, style, children }: { label: string; onPress: () => void; i?: number; style?: StyleProp<ViewStyle>; children: (k: K) => ReactNode }) {
  const t = useTheme(), still = useStill(), k = useSharedValue(still ? 1 : 0), come = useSharedValue(still ? 1 : 0), down = useSharedValue(0), [focus, setFocus] = useState(false);
  const play = () => { if (still) return; k.value = 0; k.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }); };
  useEffect(() => {
    if (still) { k.value = 1; come.value = 1; return; }
    come.value = withDelay(i * 60, withSpring(1, { damping: 16, stiffness: 170 }));
    k.value = withDelay(180 + i * 90, withTiming(1, { duration: 1000, easing: Easing.out(Easing.cubic) }));
  }, [i, still, k, come]);
  const box = useAnimatedStyle(() => ({ opacity: Math.min(1, come.value * 1.5), transform: [{ translateY: 14 * (1 - come.value) }, { scale: (0.95 + 0.05 * come.value) * (1 - 0.03 * down.value) }] }));
  return (
    <Animated.View style={box}>
      <Pressable accessibilityRole="link" accessibilityLabel={label} onHoverIn={play} onPressIn={() => { down.value = withTiming(1, { duration: 90 }); }} onPressOut={() => { down.value = withSpring(0); }} onPress={() => { tap(); onPress(); }}
        onFocus={(e) => setFocus(Platform.OS === 'web' && !!(e.target as unknown as HTMLElement)?.matches?.(':focus-visible'))} onBlur={() => setFocus(false)}
        style={[{ borderRadius: t.radius, overflow: 'hidden' }, style, Platform.OS === 'web' && ({ outlineStyle: 'solid', outlineWidth: focus ? 3 : 0, outlineColor: t.c.ink, outlineOffset: 2 } as object)]}>{children(k)}</Pressable>
    </Animated.View>
  );
}
/** One piece for each step of a challenge, filling round to where they've got to. */
export function StepRing({ n, goal, k, size = 88, children }: { n: number; goal: number; k: K; size?: number; children: ReactNode }) {
  const r = size / 2 - 6, len = 2 * Math.PI * r, gap = goal > 1 ? 11 : 0, one = len / goal;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={PAPER} />
        {Array.from({ length: goal }, (_, i) => <Circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={INK} strokeOpacity={0.13} strokeWidth={7} strokeLinecap="round" strokeDasharray={[Math.max(0.1, one - gap), len]} transform={`rotate(${-90 + ((i * one + gap / 2) / len) * 360} ${size / 2} ${size / 2})`} />)}
        {Array.from({ length: n }, (_, i) => <Step key={i} i={i} n={n} size={size} r={r} len={len} long={Math.max(0.1, one - gap)} turn={-90 + ((i * one + gap / 2) / len) * 360} k={k} />)}
      </Svg>
      <View>{children}</View>
    </View>
  );
}
function Step({ i, n, size, r, len, long, turn, k }: { i: number; n: number; size: number; r: number; len: number; long: number; turn: number; k: K }) {
  const p = useAnimatedProps(() => { const x = part(k.value, (i / n) * 0.8, ((i + 1) / n) * 0.8 + 0.1); return { strokeDashoffset: long * (1 - x), strokeOpacity: x > 0 ? 1 : 0 }; });
  return <ACircle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#FF5A36" strokeWidth={7} strokeLinecap="round" strokeDasharray={[long, len]} transform={`rotate(${turn} ${size / 2} ${size / 2})`} animatedProps={p} />;
}

/** A small picture for each month: something that stands still, something that pops up, and small things that drift in. */
type Scene = { bg: string; fg?: string; back?: ReactNode; main: ReactNode; bit: ReactNode; at: [x: number, y: number][] };
const W = 150, H = 132, PAST = 70;
const pine = (x: number, y: number, s: number) => <G key={x}><Rect x={x - 3 * s} y={y - 8 * s} width={6 * s} height={10 * s} fill="#7A4B2E" /><Path d={`M${x} ${y - 58 * s}L${x + 20 * s} ${y - 24 * s}H${x - 20 * s}ZM${x} ${y - 40 * s}L${x + 24 * s} ${y - 6 * s}H${x - 24 * s}Z`} fill="#1D6B57" strokeLinejoin="round" /><Path d={`M${x} ${y - 58 * s}l${8 * s} ${14 * s}q-${4 * s} ${5 * s} -${8 * s} 0t-${8 * s} 0z`} fill={PAPER} /></G>;
const leaf = (c: string) => <Path d="M2 12Q1 2 12 2Q13 12 2 12Z" fill={c} />;
const tulip = (x: number, y: number, c: string) => <G key={x}><Path d={`M${x} ${y}V132`} stroke="#2F9A72" strokeWidth={5} /><Path d={`M${x} ${y + 44}q18 -4 20 -24q-18 2 -20 24z`} fill="#3FAE73" /><Path d={`M${x - 16} ${y - 26}l8 8l8 -12l8 12l8 -8v16a16 16 0 0 1 -32 0z`} fill={c} /></G>;
const pane = (x: number, y: number, on = true) => <Rect key={`${x} ${y}`} x={x} y={y} width={8} height={11} rx={1.5} fill={on ? '#FFCB57' : '#35606F'} />;
const MONTHS: Scene[] = [
  { bg: '#A9DDEB', back: <G><Path d="M-40 132L42 34L78 76L104 48L150 92V132Z" fill="#6FB6CC" /><Path d="M42 34L56 50Q48 56 42 50T28 51ZM104 48L116 60Q109 64 104 60T93 60Z" fill={PAPER} /></G>, main: <G><Path d="M-68 132Q24 82 92 100T150 96V132Z" fill={PAPER} />{pine(44, 116, 1.1)}{pine(84, 112, 0.8)}{pine(118, 120, 1)}</G>, bit: <Circle cx={7} cy={7} r={4} fill={PAPER} />, at: [[14, 20], [66, 12], [92, 26], [124, 14], [134, 52], [24, 60]] },
  { bg: '#FFB9C6', main: <G><Path d="M70 118Q62 92 54 72M76 118Q88 96 98 62" stroke={INK} strokeOpacity={0.55} strokeWidth={2.5} fill="none" /><Path d="M54 74C20 52 28 20 48 26Q54 28 56 36Q60 26 68 27C88 28 84 58 54 74Z" fill="#FF5A36" /><Path d="M98 64C70 44 78 14 96 20Q101 22 102 29Q106 20 113 21C132 24 126 52 98 64Z" fill={PAPER} /><Rect x={60} y={114} width={26} height={18} rx={4} fill="#8E2F4C" /></G>, bit: <Path d="M7 12C0 7 2 2 5 3Q7 3 7 5Q8 3 10 3C13 3 13 8 7 12Z" fill="#D8456A" />, at: [[14, 34], [30, 84], [118, 78], [130, 34], [106, 104]] },
  { bg: '#BFE3A8', back: <Path d="M-68 132Q28 78 88 98Q122 108 150 94V132Z" fill="#4FA38F" />, main: <G><Path d="M84 74Q74 92 90 100T80 126" stroke={INK} strokeWidth={2.5} fill="none" /><Path d="M88 14L118 42L84 76L62 38Z" fill="#FF5A36" /><Path d="M88 14L118 42L62 38Z" fill="#FFCB57" /><Path d="M88 14L84 76M62 38L118 42" stroke={INK} strokeOpacity={0.35} strokeWidth={2} /><Path d="M76 92l12 -4l-1 12zM98 98l-12 -4l1 12z" fill={PAPER} /></G>, bit: <Path d="M1 7H13" stroke={PAPER} strokeWidth={4} strokeLinecap="round" />, at: [[12, 22], [30, 40], [10, 62], [126, 16], [126, 66]] },
  { bg: '#B9CFF5', back: <Ellipse cx={78} cy={124} rx={52} ry={6} fill="#7C9FDD" />, main: <G><Path d="M78 40V104Q78 118 90 116Q98 114 97 105" stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" /><Path d="M22 70A56 52 0 0 1 134 70Q124 58 106 70Q92 56 78 70Q64 56 50 70Q32 58 22 70Z" fill="#FFCB57" /><Path d="M50 70Q56 30 78 18Q100 30 106 70Q92 56 78 70Q64 56 50 70Z" fill="#FF7F5E" /></G>, bit: <Path d="M7 1Q13 9 7 12Q1 9 7 1Z" fill="#3E6FC2" />, at: [[8, 22], [24, 4], [122, 14], [136, 36], [20, 92], [114, 92], [44, 104]] },
  { bg: '#FFD0E0', main: <G>{tulip(42, 66, '#FF5A36')}{tulip(80, 48, '#FFCB57')}{tulip(116, 72, '#8E6BE0')}</G>, bit: <Path d="M7 7Q1 0 1 6T7 7Q13 0 13 6T7 7Q3 13 4 9T7 7Q11 13 10 9T7 7Z" fill="#4FB4D8" stroke="#4FB4D8" />, at: [[14, 20], [58, 10], [122, 22], [98, 34]] },
  { bg: '#FFD98A', main: <G><Circle cx={78} cy={76} r={36} fill="#FF7F5E" /><Path d="M78 26V14M112 40L121 31M44 40L35 31M128 74H140M28 74H16" stroke="#FF7F5E" strokeWidth={6} strokeLinecap="round" /></G>, back: null, bit: <Path d="M1 7Q4 3 7 7T13 7" stroke={PAPER} strokeWidth={3} fill="none" strokeLinecap="round" />, at: [[22, 96], [52, 106], [84, 98], [114, 110], [130, 96], [34, 116]] },
  { bg: '#FFB9A0', main: <G><Rect x={71} y={92} width={13} height={34} rx={5} fill="#F3D6B0" /><Path d="M46 44A32 32 0 0 1 110 44V94Q110 102 102 102H54Q46 102 46 94Z" fill="#FF5A36" /><Path d="M46 52H110V76H46Z" fill={PAPER} /><Path d="M46 76H110V94Q110 102 102 102H54Q46 102 46 94Z" fill="#4FB4D8" /><Path d="M60 38V86M60 30V31" stroke={PAPER} strokeOpacity={0.6} strokeWidth={6} strokeLinecap="round" /></G>, bit: <Path d="M7 0L9 5L14 7L9 9L7 14L5 9L0 7L5 5Z" fill={PAPER} />, at: [[18, 24], [26, 78], [122, 20], [128, 62], [116, 104]] },
  { bg: '#9ADBD5', back: <Circle cx={118} cy={30} r={15} fill="#FFCB57" />, main: <G><Path d="M74 14V96" stroke={INK} strokeWidth={4} /><Path d="M78 16Q118 50 114 86H78Z" fill={PAPER} /><Path d="M70 28Q42 56 40 86H70Z" fill="#FF7F5E" /><Path d="M30 94H122Q116 116 100 116H52Q36 116 30 94Z" fill="#1D4252" /><Path d="M-66 132Q-20 108 24 112T48 112T72 112T96 112T120 112T150 112V132Z" fill="#3B9FA3" /></G>, bit: <Path d="M1 9Q4 4 7 8Q10 4 13 9" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />, at: [[12, 24], [30, 12], [20, 50]] },
  { bg: '#F3D08B', main: <G><Rect x={28} y={104} width={96} height={20} rx={4} fill="#1D4252" /><Rect x={34} y={109} width={90} height={10} fill={PAPER} /><Rect x={38} y={84} width={82} height={20} rx={4} fill="#FF7F5E" /><Rect x={38} y={89} width={76} height={10} fill={PAPER} /><Path d="M78 48Q92 36 104 48T100 82Q92 88 84 83Q76 88 66 82T62 48Q70 38 78 48Z" fill="#C8372D" transform="translate(-4 0)" /><Path d="M75 46Q74 32 82 26" stroke="#7A4B2E" strokeWidth={4} fill="none" strokeLinecap="round" /><Path d="M80 36Q88 22 102 28Q94 40 80 36Z" fill="#3FAE73" /></G>, bit: leaf('#D9722E'), at: [[14, 18], [38, 38], [122, 30], [16, 66], [132, 62]] },
  { bg: '#FFB37A', back: <Path d="M-68 132Q40 98 150 112V132Z" fill="#B65A2A" />, main: <G><Path d="M76 44Q74 28 88 22" stroke="#2F7A55" strokeWidth={8} fill="none" strokeLinecap="round" /><Ellipse cx={46} cy={82} rx={26} ry={34} fill="#F26A21" /><Ellipse cx={108} cy={82} rx={26} ry={34} fill="#F26A21" /><Ellipse cx={60} cy={80} rx={24} ry={38} fill="#FF7F32" /><Ellipse cx={94} cy={80} rx={24} ry={38} fill="#FF7F32" /><Ellipse cx={77} cy={80} rx={20} ry={39} fill="#FF9A4D" /></G>, bit: leaf('#A33B1E'), at: [[10, 22], [36, 8], [112, 12], [132, 40], [12, 58]] },
  { bg: '#DCC7EA', back: <G><Circle cx={112} cy={32} r={18} fill={PAPER} /><Path d="M-68 132Q50 86 150 110V132Z" fill="#7B5E93" /></G>, main: <G stroke="#4A3324" fill="none" strokeLinecap="round"><Path d="M70 116V64" strokeWidth={9} /><Path d="M70 78Q54 68 48 46M70 68Q82 58 92 40M70 62Q68 44 74 24M52 58Q42 56 34 60M86 50Q98 50 104 56" strokeWidth={5} /></G>, bit: leaf('#E2792F'), at: [[36, 32], [58, 20], [84, 26], [100, 62], [28, 74], [116, 84], [52, 98]] },
  { bg: '#1D4252', fg: PAPER, back: <Path d="M0 18Q38 46 76 20T150 22" stroke="#6E93A0" strokeWidth={2} fill="none" />, main: <G><Path d="M12 132V74L32 56L52 74V132Z" fill="#FF7F5E" /><Path d="M52 132V62H92V132Z" fill="#A5CEDD" /><Path d="M48 62H96V56H48Z" fill={PAPER} /><Path d="M92 132V82L114 60L136 82V132Z" fill="#4FA38F" /><Path d="M8 78L32 53L56 78M88 86L114 57L140 86" stroke={PAPER} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />{[[20, 84], [36, 84], [20, 104], [60, 72], [76, 72], [60, 92], [102, 90], [118, 90], [118, 110]].map(([x, y]) => pane(x, y))}<Rect x={36} y={108} width={11} height={24} rx={2} fill="#1D4252" /><Rect x={74} y={106} width={12} height={26} rx={2} fill="#1D4252" /><Rect x={101} y={110} width={11} height={22} rx={2} fill="#1D4252" /></G>, bit: <Circle cx={7} cy={7} r={5} fill="#FFCB57" />, at: [[9, 20], [30, 28], [52, 22], [74, 13], [97, 10], [120, 13], [137, 14]] },
];
const YEAR: Scene = {
  bg: '#CDF24E', main: <G><Circle cx={78} cy={68} r={50} fill={PAPER} /><Path d="M78 68V26A42 42 0 0 1 120 68Z" fill="#A9DDEB" /><Path d="M78 68H120A42 42 0 0 1 78 110Z" fill="#FF9DB5" /><Path d="M78 68V110A42 42 0 0 1 36 68Z" fill="#FFCB57" /><Path d="M78 68H36A42 42 0 0 1 78 26Z" fill="#FF7F5E" /><Path d="M78 48l5.6 12.2l13.2 1.6l-9.7 9.2l2.6 13L78 77.500l-11.7 6.500l2.600 -13l-9.700 -9.200l13.200 -1.600z" fill={PAPER} stroke={PAPER} strokeWidth={4} strokeLinejoin="round" /></G>,
  bit: <Rect x={4} y={2} width={6} height={10} rx={2} fill="#1D4252" transform="rotate(28 7 7)" />, at: [[8, 20], [22, 92], [128, 16], [132, 88], [14, 56], [112, 116]],
};
/** Nothing dated yet: an empty road. */
const OPEN: Scene = { bg: '#D9EFFA', back: <Path d="M-68 132Q26 56 96 78T150 70V132Z" fill="#A8E0C4" />, main: <G><Path d="M52 132Q64 104 92 98T84 78" stroke={PAPER} strokeWidth={13} fill="none" strokeLinecap="round" /><Path d="M84 76C84 76 104 55 104 40A20 20 0 1 0 64 40C64 55 84 76 84 76Z" fill="#FF5A36" /><Circle cx={84} cy={40} r={8} fill={PAPER} /></G>, bit: <Circle cx={7} cy={7} r={3.500} fill="#4FA38F" />, at: [[18, 92], [32, 108], [116, 92], [130, 110]] };
export const sceneFor = (month: number | undefined | 'open'): Scene => (month === 'open' ? OPEN : month === undefined ? YEAR : MONTHS[month]);

export function SceneArt({ scene: s, k, size = W }: { scene: Scene; k: K; size?: number }) {
  // Ground runs on past the left edge and slopes away there, so it never stops at a wall.
  const z = size / W, box = { position: 'absolute', left: -PAST * z, top: 0 } as const, svg = { width: size + PAST * z, height: H * z, viewBox: `${-PAST} 0 ${W + PAST} ${H}` };
  const pop = useAnimatedStyle(() => { const x = part(k.value, 0, 0.7), over = 1 + 0.35 * Math.sin(x * Math.PI) * (1 - x); return { opacity: part(k.value, 0, 0.15), transform: [{ translateY: 46 * z * (1 - x) }, { scale: (0.7 + 0.3 * x) * over }] }; });
  return (
    <View style={{ width: size, height: H * z, pointerEvents: 'none' }}>
      {!!s.back && <View style={box}><Svg {...svg}>{s.back}</Svg></View>}
      <Animated.View style={[box, { transformOrigin: 'bottom' }, pop]}><Svg {...svg}>{s.main}</Svg></Animated.View>
      {s.at.map(([x, y], i) => <Bit key={i} i={i} n={s.at.length} x={x * z} y={y * z} z={z} k={k}>{s.bit}</Bit>)}
    </View>
  );
}
function Bit({ i, n, x, y, z, k, children }: { i: number; n: number; x: number; y: number; z: number; k: K; children: ReactNode }) {
  const a = useAnimatedStyle(() => { const p = part(k.value, 0.25 + (i / n) * 0.45, 0.55 + (i / n) * 0.45); return { opacity: p, transform: [{ translateY: -22 * z * (1 - p) }, { rotate: `${-60 * (1 - p)}deg` }] }; });
  return <Animated.View style={[{ position: 'absolute', left: x - 7 * z, top: y - 7 * z }, a]}><Svg width={14 * z} height={14 * z} viewBox="0 0 14 14">{children}</Svg></Animated.View>;
}
