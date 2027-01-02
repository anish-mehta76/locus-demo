import { Check, CircleHelp, EyeOff, Info, Undo2, Volume2, VolumeX, X } from '@/ui/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { scheduleOnRN } from 'react-native-worklets';
import { hood, placesIn } from '@/data';
import { describe, summary } from '@/logic/describe';
import { useStore } from '@/store';
import type { Place, Swipe } from '@/types';
import { Bar, Col, IconButton, Muted, Row, Sheet, T } from '@/ui/kit';
import { feel, MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { PlacePhoto } from './photo';
import { factLine, TagPill } from './shared';

/** At home you're asked about places you may know. Somewhere new, only whether a place appeals. */
const ASK = {
  been: { title: 'Know these places?', yes: 'Like', no: 'Not for me', up: 'Haven’t been', stamps: ['Yes', 'Nope', 'Haven’t been'], icon: EyeOff },
  interest: { title: 'Does this look interesting?', yes: 'Interested', no: 'Not for me', up: 'Not sure', stamps: ['Interested', 'Pass', 'Not sure'], icon: CircleHelp },
} as const;
type Ask = keyof typeof ASK;

export function Deck({ places, ask, onSwipe, onUndo, onDone }: { places: Place[]; ask: Ask; onSwipe: (p: Place, s: Swipe) => void; onUndo: (p: Place) => void; onDone: () => void }) {
  const t = useTheme(), { height, width } = useWindowDimensions(), inset = useSafeAreaInsets();
  const [i, setI] = useState(0);
  const [fling, setFling] = useState<{ s: Swipe; n: number } | null>(null);
  const busy = useRef(false), [info, setInfo] = useState<Place | null>(null), sound = useStore((s) => s.sound), set = useStore((s) => s.set);
  // How far the top card is toward each answer, so the buttons and the cards behind can lean in with it.
  const lean = useSharedValue({ x: 0, y: 0 }), armed = useCallback(() => feel('tick', sound), [sound]);
  const say = ASK[ask], cardH = Math.max(270, Math.min(520, height - 416 - inset.top - inset.bottom)); // the buttons have to clear the tab bar
  const send = useCallback((s: Swipe) => { if (busy.current || i >= places.length) return; busy.current = true; setFling({ s, n: i }); }, [i, places.length]);
  const settled = useCallback((s: Swipe) => {
    const last = i + 1 >= places.length;
    feel(last ? 'done' : s, sound); busy.current = false; setFling(null); lean.value = { x: 0, y: 0 };
    onSwipe(places[i], s);
    if (last) onDone(); else setI(i + 1);
  }, [i, places, onSwipe, onDone, sound, lean]);
  const undo = useCallback(() => { if (!i || busy.current) return; feel('undo', sound); onUndo(places[i - 1]); setI(i - 1); }, [i, places, onUndo, sound]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: KeyboardEvent) => {
      if (info) return;
      const s = ({ ArrowRight: 'like', ArrowLeft: 'dislike', ArrowUp: 'unseen' } as Record<string, Swipe>)[e.key];
      if (s) { e.preventDefault(); send(s); } else if (e.key === 'Backspace') undo();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [send, undo, info]);
  const stack = places.slice(i, i + 3);
  return (
    <View style={{ gap: 18 }}>
      <T v="heading" center>{say.title}</T>
      <Row gap={12}><View style={{ flex: 1 }}><Bar value={i / places.length} /></View><Muted bold>{Math.min(i + 1, places.length)} of {places.length}</Muted><IconButton size={44} icon={sound ? Volume2 : VolumeX} label={sound ? 'Turn swipe sounds off' : 'Turn swipe sounds on'} onPress={() => set({ sound: !sound })} /></Row>
      <View style={{ height: cardH + 14, width: '100%', maxWidth: 460, alignSelf: 'center' }}>
        {[...stack].reverse().map((p) => { const k = stack.indexOf(p); return <Card key={p.id} place={p} depth={k} height={cardH} fling={k === 0 && fling?.n === i ? fling.s : null} onSettled={settled} lean={lean} stamps={say.stamps} onArmed={armed} onInfo={() => setInfo(p)} />; })}
      </View>
      <Row gap={width < 350 ? 10 : 18} style={{ justifyContent: 'center', alignItems: 'flex-start' }}>
        <Labelled text="Undo"><IconButton icon={Undo2} label="Undo last swipe" onPress={undo} disabled={!i} size={48} /></Labelled>
        <Labelled text={say.no} lean={lean} side="left"><IconButton icon={X} label={say.no} onPress={() => send('dislike')} size={64} fill={t.c.no} color={t.c.onNo} /></Labelled>
        <Labelled text={say.yes} lean={lean} side="right"><IconButton icon={Check} label={say.yes} onPress={() => send('like')} size={64} fill={t.c.great} color={t.c.onGreat} /></Labelled>
        <Labelled text={say.up} lean={lean} side="up"><IconButton icon={say.icon} label={say.up} onPress={() => send('unseen')} size={48} /></Labelled>
      </Row>
      <Sheet open={!!info} onClose={() => setInfo(null)} title={info?.name ?? ''}>{info && <About p={info} />}</Sheet>
    </View>
  );
}
function About({ p }: { p: Place }) {
  const h = hood(p.hoodId), d = describe(p, h, placesIn([p.hoodId]));
  return <Col gap={14}><Row wrap><TagPill place={p} /><Muted>{factLine(p)}</Muted></Row><T>{d.text}</T>{!!p.more?.highlights && <Col gap={6}><T v="item">Don’t miss</T>{p.more.highlights.map((x) => <T key={x}>{x}</T>)}</Col>}{!!d.tip && <Col gap={2}><T v="item">Tip</T><T>{d.tip}</T></Col>}</Col>;
}
type Lean = SharedValue<{ x: number; y: number }>;
/** The button for the answer you're heading toward grows as the card gets there. */
function Labelled({ text, children, lean, side }: { text: string; children: React.ReactNode; lean?: Lean; side?: 'left' | 'right' | 'up' }) {
  const grow = useAnimatedStyle(() => {
    if (!lean) return {};
    const { x, y } = lean.value, k = side === 'right' ? x / 110 : side === 'left' ? -x / 110 : Math.abs(x) > 60 ? 0 : -y / 110;
    return { transform: [{ scale: 1 + 0.18 * Math.max(0, Math.min(1, k)) }] };
  });
  return <View style={{ alignItems: 'center', width: 72, gap: 4 }}><Animated.View style={[{ height: 64, justifyContent: 'center' }, grow]}>{children}</Animated.View><Muted center style={{ fontSize: 13, lineHeight: 16 }}>{text}</Muted></View>;
}

function Card({ place, depth, height, fling, onSettled, lean, stamps, onArmed, onInfo }: { place: Place; depth: number; height: number; fling: Swipe | null; onSettled: (s: Swipe) => void; lean: Lean; stamps: readonly [string, string, string]; /** The card has gone far enough to count. */ onArmed: () => void; onInfo: () => void }) {
  const t = useTheme(), still = useStill(), { width: W } = useWindowDimensions();
  const x = useSharedValue(0), y = useSharedValue(0), d = useSharedValue(depth);
  const out = Math.min(W, 900);
  useEffect(() => { d.value = still ? depth : withSpring(depth, MOTION.spring); }, [depth, still, d]);
  useEffect(() => {
    if (!fling) return;
    const cfg = { duration: still ? 1 : MOTION.base, easing: MOTION.out };
    const end = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(onSettled, fling); };
    if (fling === 'unseen') y.value = withTiming(-height * 1.4, cfg, end);
    else x.value = withTiming(fling === 'like' ? out : -out, cfg, end);
  }, [fling, still, height, out, onSettled, x, y]);
  const top = depth === 0;
  useAnimatedReaction(() => ({ x: x.value, y: y.value }), (now, was) => {
    if (!top) return;
    lean.value = now;
    const on = (p: typeof now | null) => !!p && (Math.abs(p.x) > 110 || p.y < -110);
    if (!fling && on(now) && !on(was)) scheduleOnRN(onArmed);
  }, [top, fling, onArmed]);
  const pan = usePanGesture({
    enabled: depth === 0,
    minDistance: 8,
    onUpdate: (e) => { 'worklet'; x.value = e.translationX; y.value = e.translationY * (e.translationY < 0 ? 0.8 : 0.25); },
    onDeactivate: (e) => {
      'worklet';
      const px = e.translationX + e.velocityX * 0.15, py = e.translationY + e.velocityY * 0.15;
      const s: Swipe | null = Math.abs(px) > 110 ? (px > 0 ? 'like' : 'dislike') : py < -130 ? 'unseen' : null;
      if (!s) { x.value = withSpring(0, MOTION.spring); y.value = withSpring(0, MOTION.spring); return; }
      const end = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(onSettled, s); };
      if (s === 'unseen') y.value = withTiming(-height * 1.4, { duration: MOTION.quick }, end);
      else x.value = withTiming(s === 'like' ? out : -out, { duration: MOTION.quick }, end);
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value + (d.value - (top ? 0 : Math.min(1, Math.hypot(lean.value.x, lean.value.y) / 160) * 0.7)) * 9 }, { rotate: `${interpolate(x.value, [-300, 300], [-11, 11])}deg` }, { scale: 1 - (d.value - (top ? 0 : Math.min(1, Math.hypot(lean.value.x, lean.value.y) / 160) * 0.7)) * 0.045 }] }));
  // Stamps swell past full size, then snap to it the moment letting go would count.
  const swell = (k: number) => { 'worklet'; return { opacity: Math.max(0, Math.min(1, (k - 0.18) / 0.82)), transform: [{ scale: interpolate(k, [0, 0.9, 1, 1.4], [0.6, 1, 1.22, 1.12], 'clamp') }] }; };
  const yes = useAnimatedStyle(() => swell(x.value / 110)), no = useAnimatedStyle(() => swell(-x.value / 110)), up = useAnimatedStyle(() => swell(Math.abs(x.value) > 60 ? 0 : -y.value / 110));
  const said = summary(place, hood(place.hoodId));
  const stamp = (text: string, color: string, fg: string, side: object, s: object) => <Animated.View style={[{ position: 'absolute', top: 18, backgroundColor: color, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 99, pointerEvents: 'none' }, side, s]}><T v="heading" color={fg}>{text}</T></Animated.View>;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View accessible={depth === 0} accessibilityLabel={`${place.name}. ${said || factLine(place)}`} style={[{ position: 'absolute', left: 0, right: 0, height, borderRadius: 32, overflow: 'hidden', backgroundColor: t.c.card, ...t.shadow }, Platform.OS === 'web' && ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object), style]}>
        <View style={{ flex: 1 }}><PlacePhoto place={place} height="100%" /></View>
        <View style={{ padding: 20, gap: 6 }}>
          <Row><TagPill place={place} /></Row>
          <T v="heading" lines={2}>{place.name}</T>
          {!!said && <T lines={3}>{said}</T>}
          <Muted lines={1}>{factLine(place)}{place.demo ? '. Demo place' : ''}</Muted>
        </View>
        {stamp(stamps[0], t.c.great, t.c.onGreat, { left: 16 }, yes)}{stamp(stamps[1], t.c.no, t.c.onNo, { right: 16 }, no)}{stamp(stamps[2], t.c.card, t.c.ink, { alignSelf: 'center' }, up)}
        {top && <View style={{ position: 'absolute', right: 14, bottom: 14 }}><IconButton icon={Info} label={`More about ${place.name}`} size={44} onPress={onInfo} /></View>}
      </Animated.View>
    </GestureDetector>
  );
}
