import { useEffect } from 'react';
import { Pressable, Platform, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { T } from '@/ui/kit';
import { tap } from '@/ui/motion';
import { useLayout, useTheme } from '@/ui/theme';

const INK = '#0F1720', ACircle = Animated.createAnimatedComponent(Circle), APath = Animated.createAnimatedComponent(Path);
type K = SharedValue<number>;
const part = (k: number, from: number, to: number) => { 'worklet'; return Math.max(0, Math.min(1, (k - from) / (to - from))); };

/** A pin drops onto the map. */
function Places({ k }: { k: K }) {
  const pin = useAnimatedStyle(() => ({ transform: [{ translateY: -34 * (1 - part(k.value, 0, 0.55)) }], opacity: part(k.value, 0, 0.2) }));
  const ring = useAnimatedProps(() => ({ r: 6 + 20 * part(k.value, 0.5, 1), opacity: 0.55 * (1 - part(k.value, 0.6, 1)) }));
  return <Art>
    <Svg width={104} height={84} viewBox="0 0 104 84"><Path d="M8 30L36 18L68 30L96 18V66L68 78L36 66L8 78Z" fill="#FFFDF7" /><Path d="M36 18V66M68 30V78" stroke={INK} strokeOpacity={0.14} strokeWidth={2} /><Path d="M12 60C30 44 44 62 58 50S82 40 94 44" stroke="#4FA38F" strokeWidth={4} fill="none" strokeLinecap="round" /><ACircle cx={54} cy={50} fill="none" stroke="#FF5A36" strokeWidth={3} animatedProps={ring} /></Svg>
    <Animated.View style={[{ position: 'absolute', left: 37, top: 8 }, pin]}><Svg width={34} height={44} viewBox="0 0 34 44"><Path d="M17 43C17 43 32 27 32 16A15 15 0 1 0 2 16C2 27 17 43 17 43Z" fill="#FF5A36" /><Circle cx={17} cy={16} r={6} fill="#FFFDF7" /></Svg></Animated.View>
  </Art>;
}
/** Photos fan out of a pile. */
function Journal({ k }: { k: K }) {
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: -20 * k.value }, { rotate: `${-14 * k.value}deg` }] })), b = useAnimatedStyle(() => ({ transform: [{ translateX: 20 * k.value }, { rotate: `${12 * k.value}deg` }] })), c = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * k.value }] }));
  const card = (sky: string, hill: string) => <Svg width={46} height={56} viewBox="0 0 46 56"><Rect width={46} height={56} rx={7} fill="#FFFDF7" /><Rect x={5} y={5} width={36} height={35} rx={4} fill={sky} /><Path d="M5 34L16 21L25 31L32 24L41 33V36Q41 40 37 40H9Q5 40 5 36Z" fill={hill} /><Path d="M9 48H28" stroke={INK} strokeOpacity={0.3} strokeWidth={3} strokeLinecap="round" /></Svg>;
  return <Art>{[[a, '#D9EFFA', '#4FA38F'], [b, '#FFE6D3', '#FF7F5E'], [c, '#FFCB57', '#1D4252']].map(([s, x, y], i) => <Animated.View key={i} style={[{ position: 'absolute', left: 29, top: 16 }, s as typeof a]}>{card(x as string, y as string)}</Animated.View>)}</Art>;
}
/** Lines get ticked off one by one. */
function Lists({ k }: { k: K }) {
  return <Art><Svg width={104} height={84} viewBox="0 0 104 84"><Rect x={20} y={6} width={64} height={74} rx={10} fill="#FFFDF7" />{[0, 1, 2].map((i) => <Path key={i} d={`M48 ${25 + i * 19}H${[74, 68, 72][i]}`} stroke={INK} strokeOpacity={0.25} strokeWidth={4} strokeLinecap="round" />)}</Svg>{[0, 1, 2].map((i) => <Tick key={i} i={i} k={k} />)}</Art>;
}
function Tick({ i, k }: { i: number; k: K }) {
  const s = useAnimatedStyle(() => ({ transform: [{ scale: part(k.value, i * 0.28, i * 0.28 + 0.4) }] }));
  return <View style={{ position: 'absolute', left: 28, top: 18 + i * 19 }}><View style={{ position: 'absolute', width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: '#D5DCDC' }} /><Animated.View style={s}><Svg width={15} height={15} viewBox="0 0 15 15"><Circle cx={7.5} cy={7.5} r={7.5} fill="#3FAE73" /><Path d="M4 7.8L6.6 10.2L11 5.2" stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg></Animated.View></View>;
}
/** A ring fills around a star. */
function Challenges({ k }: { k: K }) {
  const len = 2 * Math.PI * 32, ring = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - 0.78 * part(k.value, 0, 0.8)) })), star = useAnimatedStyle(() => ({ transform: [{ rotate: `${-72 * (1 - k.value)}deg` }, { scale: 0.6 + 0.4 * k.value }] }));
  return <Art><Svg width={104} height={84} viewBox="0 0 104 84"><Circle cx={52} cy={42} r={32} fill="#FFFDF7" stroke="#FFFDF7" strokeWidth={9} /><ACircle cx={52} cy={42} r={32} fill="none" stroke="#FF5A36" strokeWidth={8} strokeLinecap="round" strokeDasharray={[len, len]} transform="rotate(-90 52 42)" animatedProps={ring} /></Svg><Animated.View style={[{ position: 'absolute', left: 32, top: 22 }, star]}><Svg width={40} height={40} viewBox="0 0 24 24"><Path d="M12 3l2.7 5.8l6.3.8l-4.6 4.4l1.2 6.2L12 17.1l-5.6 3.1l1.2-6.2L3 9.6l6.3-.8z" fill="#FFCB57" stroke="#FFCB57" strokeWidth={1.5} strokeLinejoin="round" /></Svg></Animated.View></Art>;
}
/** A route draws itself from stop to stop. */
function Plans({ k }: { k: K }) {
  const len = 150, line = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - part(k.value, 0, 0.85)) }));
  return <Art><Svg width={104} height={84} viewBox="0 0 104 84"><APath d="M16 66C16 40 48 62 50 42S86 40 88 18" stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={[len, len]} animatedProps={line} /></Svg>{[[16, 66], [50, 42], [88, 18]].map(([x, y], i) => <Stop key={i} i={i} x={x} y={y} k={k} />)}</Art>;
}
function Stop({ i, x, y, k }: { i: number; x: number; y: number; k: K }) {
  const s = useAnimatedStyle(() => ({ transform: [{ scale: part(k.value, i * 0.38, i * 0.38 + 0.24) }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - 10, top: y - 10, width: 20, height: 20, borderRadius: 10, borderWidth: 5, borderColor: '#FFFDF7', backgroundColor: ['#4FA38F', '#FFCB57', '#FF5A36'][i] }, s]} />;
}
/** Their hill grows, ring by ring. */
function Taste({ k }: { k: K }) {
  return <Art>{['#F1FAD3', '#CDF24E', '#7CCB5C', '#2F9A72', '#1D4252'].map((c, i) => <Ring key={c} i={i} c={c} k={k} />)}</Art>;
}
function Ring({ i, c, k }: { i: number; c: string; k: K }) {
  const s = useAnimatedStyle(() => ({ transform: [{ scale: part(k.value, i * 0.14, i * 0.14 + 0.44) * (1 - i * 0.19) }, { rotate: `${40 * (1 - k.value)}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', left: 10, top: 0 }, s]}><Svg width={84} height={84} viewBox="0 0 84 84"><Path d="M42 4C58 2 66 14 76 26S80 54 66 66S38 84 24 74S2 52 6 34S26 6 42 4Z" fill={c} /></Svg></Animated.View>;
}
const Art = ({ children }: { children: React.ReactNode }) => <View style={{ width: 104, height: 84 }}>{children}</View>;

export type TileId = 'places' | 'journal' | 'lists' | 'challenges' | 'plans' | 'taste';
const LOOK: Record<TileId, { title: string; bg: string; art: React.ComponentType<{ k: K }> }> = {
  places: { title: 'Places', bg: '#A9DDEB', art: Places }, journal: { title: 'Journal', bg: '#FFC9A8', art: Journal }, lists: { title: 'Lists', bg: '#D9CCF7', art: Lists },
  challenges: { title: 'Challenges', bg: '#FFE08A', art: Challenges }, plans: { title: 'Plans', bg: '#CDF24E', art: Plans }, taste: { title: 'Taste', bg: '#A8E0C4', art: Taste },
};
/** The way into everything that's yours. Each picture plays once when the page opens, and again when it's touched. */
export function ProfileTiles({ notes, onOpen }: { notes: Record<TileId, string>; onOpen: (id: TileId) => void }) {
  const { tablet } = useLayout();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 }}>{(Object.keys(LOOK) as TileId[]).map((id, i) => <View key={id} style={{ width: tablet ? '33.333%' : '50%', paddingHorizontal: 6 }}><Tile id={id} i={i} note={notes[id]} onPress={() => onOpen(id)} /></View>)}</View>;
}
function Tile({ id, i, note, onPress }: { id: TileId; i: number; note: string; onPress: () => void }) {
  const t = useTheme(), still = useStill(), { title, bg, art: Picture } = LOOK[id], k = useSharedValue(still ? 1 : 0), come = useSharedValue(still ? 1 : 0), down = useSharedValue(0);
  const play = () => { if (still) return; k.value = 0; k.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }); };
  useEffect(() => {
    if (still) { k.value = 1; come.value = 1; return; }
    come.value = withDelay(i * 60, withSpring(1, { damping: 16, stiffness: 170 }));
    k.value = withDelay(180 + i * 90, withTiming(1, { duration: 1000, easing: Easing.out(Easing.cubic) }));
  }, [i, still, k, come]);
  const box = useAnimatedStyle(() => ({ opacity: Math.min(1, come.value * 1.5), transform: [{ translateY: 18 * (1 - come.value) }, { scale: (0.94 + 0.06 * come.value) * (1 - 0.04 * down.value) }] }));
  return (
    <Animated.View style={box}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${title}. ${note}`} onHoverIn={play} onPressIn={() => { down.value = withTiming(1, { duration: 90 }); play(); }} onPressOut={() => { down.value = withSpring(0); }} onPress={() => { tap(); onPress(); }}
        style={(s) => [{ height: 164, borderRadius: t.radius, backgroundColor: bg, padding: 14, justifyContent: 'space-between', overflow: 'hidden' }, Platform.OS === 'web' && ({ outlineStyle: 'solid', outlineWidth: (s as { focused?: boolean }).focused ? 3 : 0, outlineColor: t.c.ink, outlineOffset: 2 } as object)]}>
        <View style={{ alignItems: 'center' }}><Picture k={k} /></View>
        <View><T v="item" color={INK}>{title}</T><T v="small" lines={1} color="#33404B">{note}</T></View>
      </Pressable>
    </Animated.View>
  );
}
