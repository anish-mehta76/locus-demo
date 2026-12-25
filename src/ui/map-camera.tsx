import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { Box } from '@/data/borders';
import { Maximize2, Minus, Plus, X } from './icons';
import { IconButton, Press, T } from './kit';
import { useTheme } from './theme';

/** Moving around a map: dragging, zooming and the full-size view. Shared by the city maps and the US map. */

/** The middle of the view on the flat sheet a map is drawn on, and how many pixels one unit takes. */
export type Look = { x: number; y: number; s: number };
export type Inset = { top: number; bottom: number };
export const NO_INSET: Inset = { top: 0, bottom: 0 };

/** `home` is the starting view, `whole` the furthest you can pull back, `most` the closest zoom, `bounds` how far you can drag. */
export function useCamera({ w, height, home, whole, bounds, most, full, first }: { w: number; height: number; home: Look | null; whole: Look | null; bounds?: Box; most: number; full: boolean; /** Where to open instead of `home`, as a zoom over the whole. */ first?: Look }) {
  const still = useReducedMotion(), [look, setLook] = useState<Look | null>(null), [moving, setMoving] = useState(false);
  // A page left open behind another has no width, so no `home`. Draw nothing then, but keep `look` for coming back.
  const v = home && (look ?? home);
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
    if (home && !was && first && whole) setLook({ ...first, s: first.s * whole.s });
    if (!home || !was || was.home === home) return;
    if (was.w !== w) { cancelAnimationFrame(raf.current); setMoving(false); setLook(null); return; } // resized, not re-aimed
    setLook(now.current); go(home, null);
  }, [home, whole, w, go, first]);
  const hold = useCallback((l: Look): Look => {
    const s = Math.max(whole!.s, Math.min(most, l.s)), b = bounds!;
    return s <= whole!.s * 1.001 ? whole! : { s, x: Math.max(b[0], Math.min(b[2], l.x)), y: Math.max(b[1], Math.min(b[3], l.y)) };
  }, [whole, most, bounds]);
  const by = (f: number) => { const c = now.current; if (!c || !whole) return; go(hold({ ...c, s: c.s * f }), hold({ ...c, s: c.s * f })); };

  /** Zoom while keeping the spot under (px, py) where it is. */
  const zoomAt = useCallback((l: Look, k: number, px: number, py: number) => {
    const s = Math.max(whole!.s, Math.min(most, l.s * k)), m = 1 / l.s - 1 / s;
    return hold({ s, x: l.x + (px - w / 2) * m, y: l.y + (py - height / 2) * m });
  }, [whole, most, hold, w, height]);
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
  return { v, look, moving, go, by, tapped, gesture, box };
}

/** A map in the page, plus the same map over the whole screen. `title` names what is picked, at the top of the big one. */
export function Expandable({ title, full, children }: { title?: string; full: (size: { height: number; inset: Inset }, close: (then?: () => void) => void) => ReactNode; children: (open: () => void) => ReactNode }) {
  const t = useTheme(), inset = useSafeAreaInsets(), { height } = useWindowDimensions(), still = useReducedMotion();
  const [open, setOpen] = useState(false);
  // Going to another page freezes this one, so the big map has to be gone first or it stays on top.
  const close = (then?: () => void) => { setOpen(false); if (then) setTimeout(then, 0); };
  return (
    <>
      {children(() => setOpen(true))}
      <Modal visible={open} animationType={still ? 'none' : 'fade'} onRequestClose={() => close()}>
        {open && <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.c.bg }}>
          {full({ height, inset }, close)}
          <View style={{ position: 'absolute', top: inset.top + 12, right: 12 }}><IconButton icon={X} label="Close the map" size={48} fill={t.c.card} onPress={() => close()} /></View>
          {!!title && <View style={{ position: 'absolute', top: inset.top + 12, left: 12, right: 72, alignItems: 'flex-start', pointerEvents: 'none' }}><View style={{ minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 24, backgroundColor: t.c.card }}><T v="small" bold>{title}</T></View></View>}
        </GestureHandlerRootView>}
      </Modal>
    </>
  );
}
export function OpenFull({ onPress, fill }: { onPress: () => void; fill?: string }) {
  const t = useTheme();
  return <IconButton icon={Maximize2} label="Open the map full size" size={44} fill={fill ?? t.c.card} onPress={onPress} />;
}
export function ZoomButtons({ by, least, row, fill }: { by: (f: number) => void; /** Already pulled back all the way. */ least: boolean; row?: boolean; fill?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: row ? 'row-reverse' : 'column', gap: 6 }}>
      <IconButton icon={Plus} label="Zoom in" size={44} fill={fill ?? t.c.card} onPress={() => by(1.9)} />
      <IconButton icon={Minus} label="Zoom out" size={44} fill={fill ?? t.c.card} disabled={least} onPress={() => by(1 / 1.9)} />
    </View>
  );
}
export function Pill({ title, onPress, fill, dark }: { title: string; onPress: () => void; fill?: string; /** The main thing to do here. */ dark?: boolean }) {
  const t = useTheme();
  return <Press label={title} onPress={onPress} style={{ paddingHorizontal: 16, minHeight: 44, borderRadius: t.pill, backgroundColor: dark ? t.c.action : fill ?? t.c.card, justifyContent: 'center' }}><T v="small" bold color={dark ? t.c.onAction : t.c.ink}>{title}</T></Press>;
}
