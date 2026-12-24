import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { cityData } from '@/data';
import { around, bordersOf, type Borders, type Box } from '@/data/borders';
import type { Hood, LatLng } from '@/types';
import { Maximize2, Minus, Plus, X } from './icons';
import { IconButton, Press, T } from './kit';
import { MOTION } from './motion';
import { svgPress } from './svg-press';
import { useTheme } from './theme';

export type Pin = LatLng & { id: string; label: string; name: string; tone?: 'hot' | 'soft' | 'ink' };
/**
 * The one map component every screen uses. It draws each neighborhood's real shape, coastline and all, with no
 * streets. Apple Maps or MapLibre can go behind the same props.
 */
type Props = {
  cityId: string; /** Zoom to these points instead of the whole city. */ fit?: LatLng[]; /** Zoom to these neighborhoods instead. */ focus?: string[];
  /** Drawn with a dark edge, like a picked state on the US map. */ picked?: string;
  pins?: Pin[]; route?: LatLng[]; /** Walks and rides, drawn as lines with a dot at each end. */ paths?: LatLng[][]; active?: string;
  onPin?: (id: string) => void; onHood?: (id: string) => void; fill?: (h: Hood) => string; height: number;
  /** What to call the starting view and the pins when they are too close together to draw apart. */ names?: { back?: string; pile?: string };
};
/** The middle of the view on the flat sheet, and how many pixels one unit takes. */
type Look = { x: number; y: number; s: number };
const APath = Animated.createAnimatedComponent(Path);
const HUANGPU: [number, number][] = [[121.515, 31.29], [121.508, 31.255], [121.496, 31.246], [121.4935, 31.236], [121.5, 31.222], [121.499, 31.2], [121.49, 31.17], [121.496, 31.17], [121.506, 31.2], [121.5065, 31.222], [121.499, 31.236], [121.501, 31.243], [121.513, 31.252], [121.521, 31.29]];
/** Mostly surrounded by water, so the space around them is drawn as water. */
const WATERY = ['new-york-ny', 'long-island-ny', 'shanghai'];
const NO_PINS: Pin[] = [];

/** Drag it, pinch it, or open it full size with the button in the corner. */
export function CityMap(props: Props) {
  const t = useTheme(), inset = useSafeAreaInsets(), { height } = useWindowDimensions(), still = useReducedMotion();
  const [open, setOpen] = useState(false), close = () => setOpen(false);
  // Tapping something either picks it here or leads to another page, and then this has to get out of the way.
  const stays = props.active !== undefined, leave = (f?: (id: string) => void) => f && ((id: string) => { if (!stays) close(); f(id); });
  const on = props.pins?.find((p) => p.id === props.active);
  return (
    <>
      <MapView {...props} onFull={() => setOpen(true)} />
      <Modal visible={open} animationType={still ? 'none' : 'fade'} onRequestClose={close}>
        {open && <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.c.bg }}>
          <MapView {...props} full height={height} inset={inset} onPin={leave(props.onPin)} onHood={leave(props.onHood)} />
          <View style={{ position: 'absolute', top: inset.top + 12, right: 12 }}><IconButton icon={X} label="Close the map" size={48} fill={t.c.card} onPress={close} /></View>
          {on && <View style={{ position: 'absolute', top: inset.top + 12, left: 12, right: 72, alignItems: 'flex-start', pointerEvents: 'none' }}><View style={{ minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 24, backgroundColor: t.c.card }}><T v="small" bold>{on.name}</T></View></View>}
        </GestureHandlerRootView>}
      </Modal>
    </>
  );
}
const NO_INSET = { top: 0, bottom: 0 };
function MapView({ cityId, fit, focus, picked, pins = NO_PINS, route, paths, active, onPin, onHood, fill, height, names, full = false, inset = NO_INSET, onFull }: Props & { full?: boolean; inset?: { top: number; bottom: number }; onFull?: () => void }) {
  const t = useTheme(), still = useReducedMotion(), data = cityData(cityId), borders = data && bordersOf(data);
  const [w, setW] = useState(0), [look, setLook] = useState<Look | null>(null), [moving, setMoving] = useState(false);
  // Close-up views leave room for the buttons along the bottom, and for the name at the top when full size.
  const top = 20 + inset.top + (full ? 52 : 0), bottom = 76 + inset.bottom;
  const frame = useCallback((b: Box, pad: number, up = 20, down = 20): Look => {
    const s = Math.min((w - 36) / (b[2] - b[0] + pad * 2), (height - up - down) / (b[3] - b[1] + pad * 2));
    return { s, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 + (down - up) / 2 / s };
  }, [w, height]);
  const focusKey = focus?.join();
  const { home, whole } = useMemo(() => {
    if (!borders || !w) return { home: null, whole: null };
    const all = frame(borders.box, 0), near = focusKey ? borders.shapes.filter((s) => focusKey.split(',').includes(s.h.id)) : [];
    const pts = fit?.map(borders.flat);
    return { whole: all, home: pts?.length ? frame(around(pts.map((p): Box => [p.x, p.y, p.x, p.y])), 220, top, bottom) : near.length ? frame(around(near.map((s) => s.box)), 60, top, bottom) : all };
  }, [borders, w, fit, focusKey, frame, top, bottom]);
  const v = look ?? home;
  // A borough on show stands out from the ones around it, and only its own neighborhoods get names.
  const group = useMemo(() => { const ids = focusKey?.split(','); return ids && ids.length > 1 ? new Set(ids) : null; }, [focusKey]), faded = t.dark ? '#19242B' : '#E3ECEC', land = t.c.land;
  const paint = useMemo(() => (group ? (h: Hood) => (group.has(h.id) ? fill?.(h) ?? land : faded) : fill), [group, fill, faded, land]);

  // Moving between views: zoom at an even pace, and slide so the target stays put on the way in.
  const raf = useRef(0), now = useRef<Look | null>(null), last = useRef<{ home: Look; w: number } | null>(null);
  useEffect(() => { now.current = v; });
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const go = useCallback((to: Look, end: Look | null) => {
    const from = now.current ?? to;
    cancelAnimationFrame(raf.current);
    if (still) { setLook(end); setMoving(false); return; }
    const t0 = performance.now(), flat = Math.abs(from.s / to.s - 1) < 0.01;
    setMoving(true);
    const step = (at: number) => {
      const p = Math.min(1, Math.max(0, (at - t0) / 520)), e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
      if (p >= 1) { setLook(end); setMoving(false); return; }
      const s = from.s * (to.s / from.s) ** e, m = flat ? e : (1 / s - 1 / from.s) / (1 / to.s - 1 / from.s);
      setLook({ s, x: from.x + (to.x - from.x) * m, y: from.y + (to.y - from.y) * m });
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [still]);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = home && { home, w };
    if (!home || !was || was.home === home) return;
    if (was.w !== w) { setLook(null); return; } // resized, not re-aimed
    setLook(now.current); go(home, null);
  }, [home, w, go]);
  const hold = useCallback((l: Look): Look => {
    const s = Math.max(whole!.s, Math.min(home!.s * 6, whole!.s * 60, l.s)), b = borders!.box;
    return s <= whole!.s * 1.001 ? whole! : { s, x: Math.max(b[0], Math.min(b[2], l.x)), y: Math.max(b[1], Math.min(b[3], l.y)) };
  }, [whole, home, borders]);
  const by = (f: number) => { const c = now.current!; go(hold({ ...c, s: c.s * f }), hold({ ...c, s: c.s * f })); };

  /** Zoom while keeping the spot under (px, py) where it is. */
  const zoomAt = useCallback((l: Look, k: number, px: number, py: number) => {
    const s = Math.max(whole!.s, Math.min(home!.s * 6, whole!.s * 60, l.s * k)), m = 1 / l.s - 1 / s;
    return hold({ s, x: l.x + (px - w / 2) * m, y: l.y + (py - height / 2) * m });
  }, [whole, home, hold, w, height]);
  const grip = useRef<Look | null>(null), dragged = useRef(-1e9);
  const take = useCallback(() => { cancelAnimationFrame(raf.current); setMoving(false); grip.current = now.current; }, []);
  const drag = useCallback((dx: number, dy: number) => { const g = grip.current; if (g) setLook(hold({ s: g.s, x: g.x - dx / g.s, y: g.y - dy / g.s })); }, [hold]);
  const pinch = useCallback((k: number, px: number, py: number) => { const g = grip.current; if (g) setLook(zoomAt(g, k, px, py)); }, [zoomAt]);
  const drop = useCallback(() => { if (grip.current) { grip.current = null; dragged.current = performance.now(); } }, []);
  // Inside a scrolling page on a phone, a finger moving up or down scrolls the page until the map has been moved or opened full size.
  const free = full || !!look;
  const sideways: [number, number] | undefined = Platform.OS !== 'web' && !free ? [-12, 12] : undefined;
  const pan = usePanGesture({ minDistance: free || Platform.OS === 'web' ? 8 : undefined, maxPointers: 1, activeOffsetX: sideways, failOffsetY: sideways, onActivate: () => { 'worklet'; scheduleOnRN(take); }, onUpdate: (e) => { 'worklet'; scheduleOnRN(drag, e.translationX, e.translationY); }, onFinalize: () => { 'worklet'; scheduleOnRN(drop); } });
  const squeeze = usePinchGesture({ onActivate: () => { 'worklet'; scheduleOnRN(take); }, onUpdate: (e) => { 'worklet'; scheduleOnRN(pinch, e.scale, e.focalX, e.focalY); }, onFinalize: () => { 'worklet'; scheduleOnRN(drop); } });
  // Letting go after a drag is not a tap on whatever is under the finger.
  const tapped = useCallback(() => !grip.current && performance.now() - dragged.current > 250, []);
  const tapHood = useMemo(() => (onHood ? (id: string) => { if (tapped()) onHood(id); } : undefined), [onHood, tapped]);
  const gesture = useSimultaneousGestures(pan, squeeze);
  // A trackpad pinch arrives in browsers as a wheel event with ctrl held. Plain scrolling is left to the page, except at full size.
  const box = useRef<ComponentRef<typeof View>>(null), canZoom = !!home;
  useEffect(() => {
    if (Platform.OS !== 'web' || !canZoom) return;
    const el = box.current as unknown as HTMLElement, f = (e: WheelEvent) => { if (!e.ctrlKey && !full) return; e.preventDefault(); cancelAnimationFrame(raf.current); setMoving(false); const c = now.current!, r = el.getBoundingClientRect(); setLook(zoomAt(c, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.004)), e.clientX - r.left, e.clientY - r.top)); };
    el.addEventListener('wheel', f, { passive: false });
    return () => el.removeEventListener('wheel', f);
  }, [canZoom, full, zoomAt]);

  // The gesture library blocks page scrolling over the map for good. This hands it back while the map sits still.
  useEffect(() => { if (Platform.OS === 'web' && box.current) (box.current as unknown as HTMLElement).style.touchAction = free ? 'none' : 'pan-y'; });

  const to = useMemo(() => (p: LatLng) => { const q = borders!.flat(p); return { x: (q.x - v!.x) * v!.s + w / 2, y: (q.y - v!.y) * v!.s + height / 2 }; }, [borders, v, w, height]);
  const ready = !!borders && !!v;
  // Pulled back far enough, a day's stops would pile up on each other. One marker says where they are instead.
  const pile = useMemo(() => {
    if (!ready || !home || pins.length < 2 || v.s > home.s * 0.6) return null;
    const q = pins.map(to), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    return Math.max(...xs) - Math.min(...xs) < 32 * Math.sqrt(pins.length) * 1.6 && Math.max(...ys) - Math.min(...ys) < 32 * Math.sqrt(pins.length) * 1.6 ? { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: Math.min(...ys) } : null;
  }, [ready, home, pins, v, to]);
  // Nudge pins apart so every one can be read and tapped.
  const spots = useMemo(() => {
    if (!ready) return [];
    const q = pins.map((p) => ({ ...to(p) })), gap = 32;
    if (pile) return q;
    for (let n = 0; n < 60; n++) for (let i = 0; i < q.length; i++) for (let j = 0; j < i; j++) {
      const dx = q[i].x - q[j].x || 0.1, dy = q[i].y - q[j].y || 0.1, d = Math.hypot(dx, dy);
      if (d < gap) { const k = (gap - d) / 2 / d; q[i].x += dx * k; q[i].y += dy * k; q[j].x -= dx * k; q[j].y -= dy * k; }
    }
    // In the starting view everything is meant to be visible. Once someone has moved the map, let pins leave the edge.
    return look ? q : q.map((o) => ({ x: Math.max(18, Math.min(w - 18, o.x)), y: Math.max(18, Math.min(height - (home === whole ? 18 : bottom - 4), o.y)) }));
  }, [ready, pins, to, pile, look, w, height, home, whole, bottom]);
  const line = route && ready ? route.map((r, i) => (pins.length === route.length ? spots[i] : to(r))) : [];
  const length = line.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - line[i].x, p.y - line[i].y), 0) + 1;
  const drawn = useSharedValue(still ? 1 : 0);
  useEffect(() => { drawn.value = still ? 1 : 0; if (!still && ready) drawn.value = withDelay(200, withTiming(1, { duration: 1100, easing: MOTION.inOut })); }, [route, ready, still, drawn]);
  const routeProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.value) }));
  const me = useSharedValue({ x: 0, y: 0 });
  const activePin = pile ? undefined : pins.find((p) => p.id === active);
  const at = activePin && ready ? spots[pins.indexOf(activePin)] : undefined;
  const ax = at?.x, ay = at?.y, loose = still || moving || !!look;
  useEffect(() => { if (ax !== undefined && ay !== undefined) me.value = loose ? { x: ax, y: ay } : withTiming({ x: ax, y: ay }, { duration: MOTION.slow, easing: MOTION.inOut }); }, [ax, ay, loose, me]);
  const meStyle = useAnimatedStyle(() => ({ transform: [{ translateX: me.value.x - 24 }, { translateY: me.value.y - 24 }] }));
  // Biggest neighborhoods get their names first; a name that would touch another name or a pin is left out.
  const labels = useMemo(() => {
    if (!ready || moving) return [];
    const taken = pile ? [[pile.x - 50, pile.y - 46, pile.x + 50, pile.y + 14]] : spots.map((p) => [p.x - 17, p.y - 15, p.x + 17, p.y + 15]);
    taken.push([w - 64, height - 120 - inset.bottom, w, height], [w - 64, 0, w, 64 + inset.top], [0, height - 64 - inset.bottom, 210, height]);
    return borders.shapes.filter((s) => !group || group.has(s.h.id)).sort((a, b) => Number(b.h.id === picked) - Number(a.h.id === picked) || b.h.count - a.h.count || a.h.name.length - b.h.name.length).flatMap(({ h }) => {
      const half = h.name.length * 3.5 + 4, p = to(h);
      for (const dy of pins.length ? [0, 26, -26, 40] : [0]) {
        const b = [p.x - half, p.y + dy - 9, p.x + half, p.y + dy + 9];
        if (b[0] < 6 || b[2] > w - 6 || b[1] < 6 || b[3] > height - 6 || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
        taken.push(b);
        return [{ h, x: p.x, y: p.y + dy, half }];
      }
      return [];
    }).slice(0, w > 500 ? 30 : 16);
  }, [ready, moving, borders, group, spots, pile, picked, to, w, height, pins.length, inset]);
  const seen = (q: { x: number; y: number }) => q.x > -20 && q.y > -20 && q.x < w + 20 && q.y < height + 20;
  const away = !!look && !moving, pileName = names?.pile ?? `${pins.length} places`;
  return (
    <GestureDetector gesture={gesture}>
      <View ref={box} accessibilityLabel="Neighborhood map" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ height, backgroundColor: WATERY.includes(cityId) ? t.c.water : t.dark ? '#161D23' : '#E9EEEE', borderRadius: full ? 0 : t.radius, overflow: 'hidden' }, Platform.OS === 'web' && ({ userSelect: 'none', cursor: 'grab' } as object)]}>
        {ready && <>
          <Svg width={w} height={height} style={{ position: 'absolute' }}>
            <G transform={`translate(${w / 2 - v.x * v.s} ${height / 2 - v.y * v.s}) scale(${v.s})`}><Land borders={borders} px={1 / v.s} fill={paint} onHood={tapHood} picked={picked} shanghai={cityId === 'shanghai'} /></G>
            {paths?.map((path, i) => { const q = path.map(to), ends = [q[0], q[q.length - 1]]; return <G key={i}><Path d={`M${q.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`} fill="none" stroke={t.c.ink} strokeWidth={pile ? 3 : 5} strokeLinejoin="round" strokeLinecap="round" />{!pile && ends.map((p, k) => <Circle key={k} cx={p.x} cy={p.y} r={7} fill={k ? t.c.ink : t.c.accent} stroke={t.c.card} strokeWidth={2.5} />)}</G>; })}
            {line.length > 1 && <APath d={`M${line.map((p) => `${p.x} ${p.y}`).join('L')}`} fill="none" stroke={t.c.route} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={routeProps} />}
            {line.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={4} fill={t.c.route} />)}
          </Svg>
          {labels.map(({ h, x, y, half }) => <View key={h.id} style={{ position: 'absolute', left: x - half - 10, top: y - 9, width: half * 2 + 20, pointerEvents: 'none' }}><T v="small" bold center lines={1} color={fill && fill(h) === t.c.levels[4] ? t.c.onLevels[4] : t.c.ink} style={{ fontSize: 12, lineHeight: 18, opacity: 0.82 }}>{h.name}</T></View>)}
          {activePin && at && seen(at) && <Animated.View style={[{ position: 'absolute', width: 48, height: 48, borderRadius: 24, borderWidth: 4, borderColor: t.c.accent, pointerEvents: 'none' }, meStyle]} />}
          {!pile && pins.map((p, i) => { const q = spots[i]; return seen(q) && <PinDot key={p.id} pin={p} x={q.x} y={q.y} i={i} on={p.id === active} onPress={onPin ? () => { if (tapped()) onPin(p.id); } : undefined} />; })}
          {pile && seen(pile) && <Press label={`Zoom in to ${pileName.toLowerCase()}`} onPress={() => go(home!, null)} style={{ position: 'absolute', left: pile.x - 60, top: pile.y - 50, width: 120, minHeight: 44, alignItems: 'center' }}><View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: t.c.accent, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}><T v="small" bold color={t.c.onAccent} style={{ lineHeight: 18 }}>{pileName}</T></View></Press>}
          {onFull && <View style={{ position: 'absolute', right: 12, top: 12 }}><IconButton icon={Maximize2} label="Open the map full size" size={44} fill={t.c.card} onPress={onFull} /></View>}
          <View style={{ position: 'absolute', right: 12, bottom: 12 + inset.bottom, gap: 6 }}>
            <IconButton icon={Plus} label="Zoom in" size={44} fill={t.c.card} onPress={() => by(1.9)} />
            <IconButton icon={Minus} label="Zoom out" size={44} fill={t.c.card} disabled={v.s <= whole!.s * 1.001} onPress={() => by(1 / 1.9)} />
          </View>
          {(away || home !== whole) && <View style={{ position: 'absolute', left: 12, bottom: 12 + inset.bottom }}><Pill title={away ? names?.back ?? 'Reset the map' : `See all of ${data.city.name}`} onPress={() => (away ? go(home!, null) : go(whole!, whole!))} /></View>}
        </>}
      </View>
    </GestureDetector>
  );
}
function Pill({ title, onPress }: { title: string; onPress: () => void }): ReactNode {
  const t = useTheme();
  return <Press label={title} onPress={onPress} style={{ paddingHorizontal: 16, minHeight: 44, borderRadius: t.pill, backgroundColor: t.c.card, justifyContent: 'center' }}><T v="small" bold>{title}</T></Press>;
}
/** The shapes themselves. Zooming only changes the line widths, set once on the groups, so nothing here is redrawn. */
function Land({ borders, px, fill, onHood, picked, shanghai }: { borders: Borders; px: number; fill?: (h: Hood) => string; onHood?: (id: string) => void; picked?: string; shanghai: boolean }) {
  const t = useTheme(), coast = t.dark ? '#5D717B' : '#93A8AB', edge = t.dark ? '#46565F' : '#C3D0CF';
  // Each borough gets its own coast, so the line between Brooklyn and Queens is heavier than the ones inside them.
  const groups = useMemo(() => [...new Set(borders.shapes.map((s) => s.h.borough))].map((b) => borders.shapes.filter((s) => s.h.borough === b)), [borders]);
  const on = borders.shapes.find((s) => s.h.id === picked);
  return (
    <>
      {groups.map((g, i) => <G key={i}><G stroke={coast} strokeWidth={3.4 * px} strokeLinejoin="round"><Outer d={g} /></G><G stroke={edge} strokeWidth={1.3 * px} strokeLinejoin="round"><Hoods list={g} fill={fill} onHood={onHood} base={t.c.land} /></G></G>)}
      <Parks list={borders.parks} color={t.dark ? '#1F3A2C' : '#D3E9C6'} />
      {shanghai && <Path d={`M${HUANGPU.map(([lng, lat]) => { const p = borders.flat({ lng, lat }); return `${p.x} ${p.y}`; }).join('L')}Z`} fill={t.c.water} />}
      {on && <Path d={on.d} fill="none" stroke={t.c.ink} strokeWidth={2.4 * px} strokeLinejoin="round" pointerEvents="none" />}
    </>
  );
}
const Outer = memo(function Outer({ d }: { d: { d: string }[] }) { return <Path d={useMemo(() => d.map((s) => s.d).join(''), [d])} fill="none" />; });
const Hoods = memo(function Hoods({ list, fill, onHood, base }: { list: Borders['shapes']; fill?: (h: Hood) => string; onHood?: (id: string) => void; base: string }) {
  return <>{list.map(({ h, d }) => <Path key={h.id} d={d} fill={fill ? fill(h) : base} fillRule="evenodd" {...svgPress(onHood ? () => onHood(h.id) : undefined)} />)}</>;
});
const Parks = memo(function Parks({ list, color }: { list: Borders['parks']; color: string }) { return <G pointerEvents="none">{list.map((p) => <Path key={p.d.slice(0, 40)} d={p.d} fill={color} fillRule="evenodd" />)}</G>; });
function PinDot({ pin, x, y, i, on, onPress }: { pin: Pin; x: number; y: number; i: number; on: boolean; onPress?: () => void }) {
  const t = useTheme(), still = useReducedMotion();
  const k = useSharedValue(still ? 1 : 0);
  useEffect(() => { k.value = still ? 1 : withDelay(Math.min(i, 12) * 60, withTiming(1, { duration: MOTION.base, easing: MOTION.out })); }, [i, k, still]);
  const s = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ scale: 0.6 + 0.4 * k.value }] }));
  const [bg, fg] = pin.tone === 'hot' ? [t.c.accent, t.c.onAccent] : pin.tone === 'ink' ? [t.c.ink, t.c.bg] : [t.c.card, t.c.ink];
  return (
    <Animated.View style={[{ position: 'absolute', left: x - 22, top: y - 22, zIndex: on ? 5 : pin.tone === 'hot' ? 2 : 1 }, s]}>
      <Press label={pin.name} onPress={onPress} disabled={false} style={{ width: 44, height: 44, alignItems: 'center' }}>
        <View style={{ minWidth: 30, height: 28, paddingHorizontal: 5, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}>
          <T v="small" bold color={fg} style={{ lineHeight: 18 }}>{pin.label}</T>
        </View>
      </Press>
    </Animated.View>
  );
}
