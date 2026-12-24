import { Check, EyeOff, Undo2, X } from '@/ui/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { hood } from '@/data';
import { CATEGORY_LABEL, type Place, type Swipe } from '@/types';
import { Art } from '@/ui/art';
import { Bar, IconButton, Muted, Row, T } from '@/ui/kit';
import { MOTION, tap } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

export function Deck({ places, onSwipe, onUndo, onDone }: { places: Place[]; onSwipe: (p: Place, s: Swipe) => void; onUndo: (p: Place) => void; onDone: () => void }) {
  const t = useTheme(), { height, width } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [fling, setFling] = useState<{ s: Swipe; n: number } | null>(null);
  const busy = useRef(false);
  const cardH = Math.max(270, Math.min(520, height - 370));
  const send = useCallback((s: Swipe) => { if (busy.current || i >= places.length) return; busy.current = true; setFling({ s, n: i }); }, [i, places.length]);
  const settled = useCallback((s: Swipe) => {
    tap(); busy.current = false; setFling(null);
    onSwipe(places[i], s);
    if (i + 1 >= places.length) onDone(); else setI(i + 1);
  }, [i, places, onSwipe, onDone]);
  const undo = useCallback(() => { if (!i || busy.current) return; onUndo(places[i - 1]); setI(i - 1); }, [i, places, onUndo]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: KeyboardEvent) => {
      const s = ({ ArrowRight: 'like', ArrowLeft: 'dislike', ArrowUp: 'unseen' } as Record<string, Swipe>)[e.key];
      if (s) { e.preventDefault(); send(s); } else if (e.key === 'Backspace') undo();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [send, undo]);
  const stack = places.slice(i, i + 3);
  return (
    <View style={{ gap: 18 }}>
      <Row gap={12}><View style={{ flex: 1 }}><Bar value={i / places.length} /></View><Muted bold>{Math.min(i + 1, places.length)} of {places.length}</Muted></Row>
      <View style={{ height: cardH + 14, width: '100%', maxWidth: 460, alignSelf: 'center' }}>
        {[...stack].reverse().map((p) => { const k = stack.indexOf(p); return <Card key={p.id} place={p} depth={k} height={cardH} fling={k === 0 && fling?.n === i ? fling.s : null} onSettled={settled} />; })}
      </View>
      <Row gap={width < 350 ? 10 : 18} style={{ justifyContent: 'center', alignItems: 'flex-start' }}>
        <Labelled text="Undo"><IconButton icon={Undo2} label="Undo last swipe" onPress={undo} disabled={!i} size={48} /></Labelled>
        <Labelled text="Not for me"><IconButton icon={X} label="Not for me" onPress={() => send('dislike')} size={64} fill={t.c.ink} color={t.c.bg} /></Labelled>
        <Labelled text="Like"><IconButton icon={Check} label="Like" onPress={() => send('like')} size={64} fill={t.c.accent} color={t.c.onAccent} /></Labelled>
        <Labelled text="Haven’t been"><IconButton icon={EyeOff} label="Haven’t been" onPress={() => send('unseen')} size={48} /></Labelled>
      </Row>
    </View>
  );
}
const Labelled = ({ text, children }: { text: string; children: React.ReactNode }) => <View style={{ alignItems: 'center', width: 72, gap: 4 }}><View style={{ height: 64, justifyContent: 'center' }}>{children}</View><Muted center style={{ fontSize: 13, lineHeight: 16 }}>{text}</Muted></View>;

function Card({ place, depth, height, fling, onSettled }: { place: Place; depth: number; height: number; fling: Swipe | null; onSettled: (s: Swipe) => void }) {
  const t = useTheme(), still = useReducedMotion(), { width: W } = useWindowDimensions();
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
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value + d.value * 9 }, { rotate: `${interpolate(x.value, [-300, 300], [-11, 11])}deg` }, { scale: 1 - d.value * 0.045 }] }));
  const yes = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, 110], [0, 1], 'clamp') })), no = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-110, -20], [1, 0], 'clamp') }));
  const h = hood(place.hoodId);
  const stamp = (text: string, color: string, fg: string, side: object, s: object) => <Animated.View style={[{ position: 'absolute', top: 18, backgroundColor: color, paddingHorizontal: 12, paddingVertical: 4, borderRadius: t.radius / 2, pointerEvents: 'none' }, side, s]}><T v="heading" color={fg}>{text}</T></Animated.View>;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View accessible={depth === 0} accessibilityLabel={`${place.name}, ${place.kind} in ${h.name}. ${place.blurb}`} style={[{ position: 'absolute', left: 0, right: 0, height, borderRadius: t.radius + 6, overflow: 'hidden', backgroundColor: t.c.bg, borderWidth: Math.max(1.5, t.border), borderColor: t.c.ink }, Platform.OS === 'web' && ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object), style]}>
        <View style={{ flex: 1 }}><Art category={place.category} kind={place.kind} seed={place.id} height="100%" /></View>
        <View style={{ padding: 16, gap: 4 }}>
          <T v="heading" lines={2}>{place.name}</T>
          <T lines={2}>{place.blurb}</T>
          <Muted>{CATEGORY_LABEL[place.category]} in {h.name}. Demo place.</Muted>
        </View>
        {stamp('Yes', t.c.accent, t.c.onAccent, { left: 16 }, yes)}{stamp('Nope', t.c.ink, t.c.bg, { right: 16 }, no)}
      </Animated.View>
    </GestureDetector>
  );
}
