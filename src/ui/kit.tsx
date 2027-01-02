import { ChevronLeft, type LucideIcon } from '@/ui/icons';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { router, usePathname } from 'expo-router';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useFontScale, useStill, useTextSize } from './look';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MOTION, tap } from './motion';
import { SPACE, TAB_SPACE, useLayout, useTheme } from './theme';

const SIZES = { hero: 44, title: 32, heading: 21, item: 17, body: 16, small: 14 } as const;
type TProps = { v?: keyof typeof SIZES; color?: string; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number; bold?: boolean; center?: boolean };
export function T({ v = 'body', color, style, children, lines, bold, center }: TProps) {
  const t = useTheme();
  const head = v === 'hero' || v === 'title' || v === 'heading';
  const size = SIZES[v], by = useTextSize(), own = by === 1 ? undefined : StyleSheet.flatten(style);
  return (
    <Text numberOfLines={lines} accessibilityRole={head ? 'header' : undefined} style={[{
      color: color ?? t.c.ink, fontSize: size, lineHeight: Math.round(size * (head ? 1.12 : 1.42)), letterSpacing: head ? t.headTracking : 0, textAlign: center ? 'center' : undefined,
      fontFamily: head ? t.font.head : bold ? t.font.bold : v === 'item' ? t.font.medium : t.font.body,
    }, style, by !== 1 && { fontSize: (own?.fontSize ?? size) * by, lineHeight: Math.round((own?.lineHeight ?? Math.round(size * (head ? 1.12 : 1.42))) * by) }]}>{children}</Text>
  );
}
export const Muted = (p: TProps) => { const t = useTheme(); return <T v="small" {...p} color={p.color ?? t.c.muted} />; };
export const Row = ({ gap = SPACE.s, style, children, wrap }: { gap?: number; style?: StyleProp<ViewStyle>; children: ReactNode; wrap?: boolean }) =>
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
export const Col = ({ gap = SPACE.m, style, children }: { gap?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) => <View style={[{ gap }, style]}>{children}</View>;

type PressProps = { onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; label?: string; selected?: boolean; disabled?: boolean; role?: 'button' | 'radio' | 'tab' | 'checkbox' | 'switch' | 'link' };
/** Every tappable thing: 44pt minimum, visible keyboard focus, a small press response. On the web, screen readers only hear on and off through `aria-`. */
export function Press({ onPress, children, style, label, selected, disabled, role = 'button' }: PressProps) {
  const t = useTheme();
  const [focus, setFocus] = useState(false);
  const checkable = role === 'radio' || role === 'checkbox' || role === 'switch';
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={label} disabled={disabled} {...(Platform.OS === 'web' ? { [checkable ? 'aria-checked' : role === 'tab' ? 'aria-selected' : 'aria-pressed']: checkable ? !!selected : selected } : { accessibilityState: checkable ? { checked: !!selected, disabled } : { selected, disabled } })}
      onPress={() => { tap(); onPress?.(); }}
      onFocus={(e) => setFocus(Platform.OS === 'web' && !!(e.target as unknown as HTMLElement)?.matches?.(':focus-visible'))} onBlur={() => setFocus(false)}
      style={({ pressed }) => [{ minHeight: 44, minWidth: 44, justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }, style,
        Platform.OS === 'web' && ({ outlineStyle: 'solid', outlineWidth: focus ? 3 : 0, outlineColor: t.c.accent, outlineOffset: 2 } as object)]}>
      {children}
    </Pressable>
  );
}
export function Button({ title, onPress, kind = 'main', icon: Icon, disabled, label, style }: { title: string; /** For screen readers, when the title alone doesn't say enough. */ label?: string; onPress?: () => void; kind?: 'main' | 'quiet' | 'plain'; icon?: LucideIcon; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const fg = kind === 'main' ? t.c.onAction : t.c.ink;
  return (
    <Press label={label} onPress={onPress} disabled={disabled} style={[{ minHeight: kind === 'plain' ? 44 : 54, borderRadius: t.pill, paddingHorizontal: kind === 'plain' ? 0 : 22, alignItems: 'center',
      backgroundColor: kind === 'main' ? t.c.action : kind === 'quiet' ? t.c.surface : 'transparent' }, kind === 'quiet' && t.edge, style]}>
      <Row gap={8} style={{ justifyContent: 'center' }}>
        {Icon && <Icon size={19} color={fg} strokeWidth={2.4} />}
        <T bold color={fg} center style={{ flexShrink: 1 }}>{title}</T>
      </Row>
    </Press>
  );
}
export function IconButton({ icon: Icon, label, onPress, size = 48, fill, color, disabled }: { icon: LucideIcon; label: string; onPress?: () => void; size?: number; fill?: string; color?: string; disabled?: boolean }) {
  const t = useTheme();
  return <Press label={label} onPress={onPress} disabled={disabled} style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', backgroundColor: fill ?? t.c.surface }, t.edge]}><Icon size={size * 0.44} color={color ?? t.c.ink} strokeWidth={2.4} /></Press>;
}
export function Chip({ title, on, onPress, role = 'radio', fit }: { title: string; /** Share a row equally with its neighbors. */ fit?: boolean; on?: boolean; onPress?: () => void; role?: 'radio' | 'checkbox' | 'button' }) {
  const t = useTheme();
  return (
    <Press role={role} selected={on} onPress={onPress} style={[{ paddingHorizontal: fit ? 0 : 14, flex: fit ? 1 : undefined, minWidth: fit ? 36 : 44, alignItems: 'center', borderRadius: t.pill, backgroundColor: on ? t.c.accent : t.c.surface }, t.edge, on && t.sharp && { borderColor: t.c.ink }]}>
      <T v="small" bold color={on ? t.c.onAccent : t.c.ink}>{title}</T>
    </Press>
  );
}
export function Segments<K extends string>({ options, value, onChange, label }: { options: { id: K; title: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  const t = useTheme(), big = useFontScale() > 1.2;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: 'row', backgroundColor: t.c.surface, borderRadius: big ? 28 : t.pill, padding: 4 }, t.edge]}>
      {options.map((o) => (
        <Press key={o.id} role="radio" selected={o.id === value} onPress={() => onChange(o.id)} style={[{ flex: 1, minWidth: 0, alignItems: 'center', borderRadius: t.pill, backgroundColor: o.id === value ? t.c.card : 'transparent' }, o.id === value && t.shadow, o.id === value && t.dark && { backgroundColor: t.c.track }, o.id === value && t.sharp && { backgroundColor: t.c.action }]}>
          <T v="small" bold center lines={big ? 2 : 1} color={o.id === value ? (t.sharp ? t.c.onAction : t.c.ink) : t.c.muted}>{o.title}</T>
        </Press>
      ))}
    </View>
  );
}
/** One thing that's on or off, with what it does underneath. The whole row is the target. */
export function Toggle({ title, note, on, onPress }: { title: string; note?: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press role="switch" selected={on} label={note ? `${title}. ${note}` : title} onPress={onPress} style={{ paddingVertical: 6 }}>
      <Row gap={16}>
        <View style={{ flex: 1 }}><T v="item">{title}</T>{!!note && <Muted>{note}</Muted>}</View>
        <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: 'center', alignItems: on ? 'flex-end' : 'flex-start', backgroundColor: on ? t.c.action : t.c.surface, borderWidth: 1.5, borderColor: on ? t.c.action : t.c.muted }}><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: on ? t.c.onAction : t.c.muted }} /></View>
      </Row>
    </Press>
  );
}
export function Input(p: TextInputProps & { label: string }) {
  const t = useTheme(), by = useTextSize();
  return <TextInput accessibilityLabel={p.label} placeholderTextColor={t.c.muted} {...p} style={[{ minHeight: 54, fontSize: 16 * by, fontFamily: t.font.body, color: t.c.ink, backgroundColor: t.c.surface, borderRadius: 18, paddingHorizontal: 18, borderWidth: 0 }, t.edge, p.style]} />;
}
export const Rule = () => { const t = useTheme(); return <View style={{ height: 1, backgroundColor: t.c.line }} />; };
export function Section({ title, action, children, style }: { title: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap: SPACE.m }, style]}><Row style={{ justifyContent: 'space-between', minHeight: 30 }}><T v="heading" style={{ flexShrink: 1 }}>{title}</T>{action}</Row>{children}</View>;
}
/** Bars fill from the left with a transform, so they never cause layout work. */
export function Bar({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const t = useTheme(), still = useStill();
  const w = useSharedValue(still ? value : 0);
  useEffect(() => { w.value = still ? value : withTiming(value, { duration: MOTION.slow, easing: MOTION.out }); }, [value, still, w]);
  const s = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, w.value) }] }));
  return <View style={{ height, borderRadius: height, overflow: 'hidden', backgroundColor: t.c.track }}><Animated.View style={[{ height, width: '100%', backgroundColor: color ?? t.c.levels[3], borderRadius: height, transformOrigin: 'left' }, s]} /></View>;
}
/** Counts to its new value when the rating view changes. */
export function useCount(target: number) {
  const still = useStill();
  const [n, setN] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (still || from.current === target) { from.current = target; setN(target); return; }
    const start = Date.now(), a = from.current;
    let id = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - start) / MOTION.slow);
      const now = a + (target - a) * (1 - (1 - k) ** 3);
      from.current = now;
      setN(now);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [target, still]);
  return n;
}
export function Score({ score, count, size = 46 }: { score: number | null; count?: number; size?: number }) {
  const t = useTheme();
  const n = useCount(score ?? 0);
  const [bg, fg] = score === null ? ['transparent', t.c.muted] : score >= 7 ? [t.c.great, t.c.onGreat] : score >= 4 ? [t.c.fine, t.c.onFine] : [t.c.no, t.c.onNo];
  return (
    <View accessible accessibilityLabel={score === null ? 'No score yet' : `Score ${score.toFixed(1)}${count !== undefined ? `, ${count} ratings` : ''}`} style={{ alignItems: 'center', gap: 3, width: size + (count === undefined ? 4 : 18) }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: score === null ? 1.5 : 0, borderColor: t.c.line }}>
        <T color={fg} style={{ fontFamily: t.font.head, fontSize: size * 0.4, lineHeight: size * 0.54, letterSpacing: -0.4 }}>{score === null ? '–' : n.toFixed(1)}</T>
      </View>
      {count !== undefined && <Muted style={{ fontSize: 13, lineHeight: 16 }} lines={1}>{count} {count === 1 ? 'rating' : 'ratings'}</Muted>}
    </View>
  );
}
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useTheme(), { wide, height } = useLayout(), inset = useSafeAreaInsets(), still = useStill();
  return (
    <Modal visible={open} transparent animationType={still ? 'fade' : wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end', alignItems: 'center' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,12,16,0.5)' }]} />
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 520, maxHeight: height * 0.86, backgroundColor: t.c.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderBottomLeftRadius: wide ? 32 : 0, borderBottomRightRadius: wide ? 32 : 0, paddingTop: 18 }}>
          <Row style={{ justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 8 }}><T v="heading" style={{ flexShrink: 1 }}>{title}</T><Button kind="plain" title="Close" onPress={onClose} /></Row>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Math.max(24, inset.bottom + 12), gap: SPACE.m }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Back({ label = 'Back' }: { label?: string }) {
  return <View style={{ alignItems: 'flex-start', marginLeft: -6 }}><Press label={label} onPress={() => (router.canGoBack() ? router.back() : router.replace('/feed'))}><Row gap={2}><ChevronLeft size={22} color={useTheme().c.ink} strokeWidth={2.4} /><T v="small" bold>{label}</T></Row></Press></View>;
}
export const IN_APP = /^\/(home|explore|plan|friends|profile|city|hood|place|today|check|friend|trip|feed|journal|lists|list|decide|shared-list|challenges|settings|you|recap|featured|nearby|vote)(\/|$)/;
type Scroll = { y: number; room: number; full: number; heard: Set<() => void> };
const Scrolled = createContext<Scroll | null>(null);
const NEAR_END = 900;
/** Runs once for each `key` when the bottom of the page is close, for loading more. A null key means there's nothing to load now. */
export function useNearEnd(key: string | null, run: () => void) {
  const page = useContext(Scrolled), latest = useRef(run), asked = useRef<string | null>(null);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    if (!page || key === null) return;
    // A page that's hidden behind another has no size, and shouldn't load anything.
    const look = () => { if (asked.current !== key && page.room > 0 && page.full > 0 && page.full - page.y - page.room < NEAR_END) { asked.current = key; latest.current(); } };
    page.heard.add(look); look();
    return () => { page.heard.delete(look); };
  }, [page, key]);
}
/** Scrolling page with safe areas, a sensible measure and an optional pinned action. */
export function Page({ children, back, footer, max = 720, top }: { children: ReactNode; back?: boolean; footer?: ReactNode; max?: number; top?: ReactNode }) {
  const t = useTheme(), inset = useSafeAreaInsets(), { gutter, wide } = useLayout();
  const bare = !IN_APP.test(usePathname()), still = useStill();
  const under = bare || wide ? 0 : TAB_SPACE + inset.bottom, [at] = useState<Scroll>(() => ({ y: 0, room: 0, full: 0, heard: new Set() })), moved = (p: Partial<Scroll>) => { Object.assign(at, p); at.heard.forEach((x) => x()); };
  return (
    <Scrolled value={at}><View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" scrollEventThrottle={100} onScroll={(e) => moved({ y: e.nativeEvent.contentOffset.y })} onLayout={(e) => moved({ room: e.nativeEvent.layout.height })} onContentSizeChange={(_, full) => moved({ full })} contentContainerStyle={{ paddingTop: top ? 0 : inset.top + (back ? 4 : 18), paddingBottom: footer ? 32 : 48 + under }}>
        {top}
        <Animated.View entering={Platform.OS === 'web' && !still ? FadeInDown.duration(MOTION.slow).easing(MOTION.out) : undefined} style={{ width: '100%', maxWidth: max + gutter * 2, alignSelf: 'center', paddingHorizontal: gutter, gap: SPACE.xl, paddingTop: top ? SPACE.l : 0 }}>{back && !top && <Back />}{children}</Animated.View>
      </ScrollView>
      {footer && <View style={{ backgroundColor: t.c.bg, paddingHorizontal: gutter, paddingTop: 10, paddingBottom: under || Math.max(14, inset.bottom) }}><View style={{ width: '100%', maxWidth: max, alignSelf: 'center' }}>{footer}</View></View>}
    </View></Scrolled>
  );
}
