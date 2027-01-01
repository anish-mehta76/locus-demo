import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { dropped, sheetStops } from '@/logic/explore';
import { ChevronLeft } from './icons';
import { IconButton, Press, Row, T } from './kit';
import { MOTION } from './motion';
import { useTheme } from './theme';
import { useTyping } from './use-typing';

type Props = {
  /** Names what's inside. When it changes the new content fades in from its top, and screen readers move to the title. */ id: string;
  /** Leave the title out for an opening sheet with nothing to go back from; `label` names it instead. */ title?: string; label?: string;
  onBack?: () => void; /** Beside the title, such as a removable choice. */ aside?: ReactNode;
  /** Pulling up, or tapping the handle, when there's nothing more of this one to show. */ onLift?: () => void; liftLabel?: string;
  /** Goes up by itself each time this changes, for "Show more". */ raise?: number;
  /** Straight up to the top, for search and long lists. */ tall?: boolean;
  /** The height of what the sheet sits over, in pixels. */ screen: number; /** Room under the content, for the tab bar. */ room?: number;
  /** Told where the sheet comes to rest, never while it's being dragged, so a map can keep its target above it. */ onRest?: (height: number) => void;
  /** Stays under the scrolling part, such as a main button. */ footer?: ReactNode;
  /** Something in here takes the focus itself, such as a search box. */ ownFocus?: boolean;
  /** On a wide screen: a panel that fills its parent, with nothing to drag. */ panel?: boolean;
  children: ReactNode;
};
/** Extra below the screen, so a springy landing never shows what's behind. */
const SPARE = 80, HANDLE = 28;
/** Focus is sent to the title for screen readers, so it needs no ring. */
const bare = Platform.OS === 'web' && ({ outlineStyle: 'none' } as object);

/**
 * A sheet over a map that lifts as there's more to show. Only its handle and title drag it; what's inside scrolls, and
 * everything above it belongs to the map. Each drag has a button that does the same: the handle, and the back arrow.
 */
export function LiftSheet({ id, title, label, onBack, aside, onLift, liftLabel = 'Show more', raise, tall, screen, room = 0, onRest, footer, ownFocus, panel, children }: Props) {
  const t = useTheme(), inset = useSafeAreaInsets(), still = useReducedMotion(), /** With a keyboard over its lower half, a sheet needs all the height there is. */ typing = useTyping(), { fontScale } = useWindowDimensions();
  const [head, setHead] = useState(0), [body, setBody] = useState(0), [footed, setFoot] = useState(0), [up, setUp] = useState(false), [was, setWas] = useState({ id, raise });
  if (was.id !== id) { setWas({ id, raise }); setUp(false); } else if (was.raise !== raise) { setWas({ id, raise }); setUp(true); }
  // The tab bar's room goes inside what scrolls, or under the footer when there is one. The keyboard would only half hide the footer, so it waits.
  const based = !!footer && !typing, foot = based ? footed : 0, below = based ? room : 0, stops = sheetStops({ content: head + body + foot + below, screen, top: inset.top + (tall ? 8 : 60), tall: tall || typing }), rest = up ? stops.high : stops.low, ready = head > 0 && (body > 0 || !!tall);
  const h = useSharedValue(0), from = useSharedValue(0), landed = useRef(false), dragged = useRef(-1e9);
  const settle = useCallback((to: number) => { h.value = still ? to : withSpring(to, MOTION.spring); }, [h, still]);
  const tell = useRef(onRest);
  useEffect(() => { tell.current = onRest; });
  useEffect(() => {
    if (!ready || panel) return;
    if (landed.current) settle(rest); else { landed.current = true; h.value = rest; }
    if (!typing) tell.current?.(rest); // the map behind waits, since this is only until the keyboard goes
  }, [rest, ready, panel, settle, h, typing]);

  const lift = () => { if (stops.lifts && !up) setUp(true); else onLift?.(); };
  const lower = () => { if (up && stops.lifts) setUp(false); else onBack?.(); };
  const drop = (dy: number, speed: number) => {
    dragged.current = Date.now();
    settle(rest); // back to where it was, unless this changes what's showing
    const way = dropped(dy, speed);
    if (way === 'up') lift(); else if (way === 'down') lower();
  };
  const top = stops.high, low = onBack || up ? 0 : rest;
  const pan = usePanGesture({
    minDistance: 8, maxPointers: 1, enabled: !panel,
    onActivate: () => { 'worklet'; from.value = h.value; },
    onUpdate: (e) => { 'worklet'; const to = from.value - e.translationY; h.value = to > top ? top + (to - top) * 0.25 : to < low ? low - (low - to) * 0.25 : to; },
    onDeactivate: (e) => { 'worklet'; scheduleOnRN(drop, e.translationY, e.velocityY); },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: -h.value }] }));
  // Letting go of a drag on top of a button isn't a tap on it.
  const tapped = (f?: () => void) => () => { if (Date.now() - dragged.current > 250) f?.(); };

  const name = useRef<ComponentRef<typeof View>>(null), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (ownFocus) return;
    Keyboard.dismiss(); // what was being typed in has gone
    const wait = setTimeout(() => {
      const el = name.current;
      if (!el) return;
      if (Platform.OS === 'web') (el as unknown as HTMLElement).focus({ preventScroll: true }); else AccessibilityInfo.sendAccessibilityEvent(el, 'focus');
    }, 60);
    return () => clearTimeout(wait);
  }, [id, ownFocus]);

  const act = up || (tall && onBack) ? { say: 'Lower the sheet', run: lower } : stops.lifts || onLift ? { say: liftLabel, run: lift } : null;
  const bar = <View style={{ width: 40, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: t.dark ? '#46565F' : '#C9D2D4' }} />;
  const header = (
    <View onLayout={(e) => setHead(e.nativeEvent.layout.height)} style={[{ paddingTop: panel ? 20 : 0 }, Platform.OS === 'web' && !panel && ({ cursor: 'grab', userSelect: 'none' } as object)]}>
      {!panel && (act ? <Press label={act.say} onPress={tapped(act.run)} style={{ minHeight: HANDLE, width: '100%' }}>{bar}</Press> : <View style={{ height: HANDLE, justifyContent: 'center' }}>{bar}</View>)}
      {title ? <Row gap={4} wrap={fontScale > 1.4} style={{ minHeight: 48, paddingHorizontal: 20, paddingBottom: 4 }}>
        {onBack && <View style={{ marginLeft: -12 }}><IconButton icon={ChevronLeft} label="Back" size={44} fill="transparent" onPress={tapped(onBack)} /></View>}
        <View ref={name} tabIndex={-1} accessible style={[{ flex: 1, minWidth: 120 }, bare]}><T v="heading" lines={2}>{title}</T></View>{aside}
      </Row> : <View ref={name} tabIndex={-1} accessible accessibilityLabel={label} style={[{ height: 1 }, bare]} />}
    </View>
  );
  const inside = (
    <ScrollView key={id} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={panel || up || tall} scrollEnabled={panel || body > rest - head - foot - below + 1} onContentSizeChange={(_, n) => setBody(n)}
      style={panel ? { flex: 1 } : { flexGrow: 0, maxHeight: Math.max(0, rest - head - foot - below) }} contentContainerStyle={{ paddingBottom: panel ? 24 : footer ? 0 : room }}>
      <Animated.View entering={still || ownFocus /* a box that's fading in can't take the cursor */ ? undefined : FadeIn.duration(MOTION.base)} style={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: 12, gap: 12 }}>{children}</Animated.View>
    </ScrollView>
  );
  const under = based ? <View onLayout={(e) => setFoot(e.nativeEvent.layout.height)} style={{ paddingHorizontal: 20, paddingVertical: 8 }}>{footer}</View> : null;
  if (panel) return <View style={{ flex: 1, backgroundColor: t.c.bg }}>{header}{inside}{under}</View>;
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: screen, height: stops.high + SPARE, opacity: ready ? 1 : 0, backgroundColor: t.c.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, boxShadow: t.dark ? '0 -6px 28px rgba(0,0,0,0.45)' : '0 -6px 28px rgba(15,23,32,0.13)' }, slide]}>
      <GestureDetector gesture={pan}>{header}</GestureDetector>{inside}{under}
    </Animated.View>
  );
}
