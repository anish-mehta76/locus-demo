import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { hash01 } from '@/data/seed';
import type { Hood, LatLng } from '@/types';
import { Press, T } from './kit';
import { MOTION } from './motion';
import { useTheme } from './theme';

export type Pin = LatLng & { id: string; label: string; name: string; tone?: 'hot' | 'soft' | 'ink' };
/**
 * The one map component every screen uses. This version draws an offline sketch map: real coordinates,
 * approximate neighborhood shapes, no streets. Apple Maps and MapLibre slot in behind the same props.
 */
type Props = { hoods: Hood[]; pins?: Pin[]; route?: LatLng[]; active?: string; onPin?: (id: string) => void; onHood?: (id: string) => void; fill?: (h: Hood) => string; height: number; hoodLabels?: boolean };
const LABEL_W = 140;
const APath = Animated.createAnimatedComponent(Path);

function blob(cx: number, cy: number, r: number, seed: string) {
  const n = 9;
  const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = r * (0.9 + 0.28 * hash01(seed + i)); return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; });
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const s = mid(pts[n - 1], pts[0]);
  return `M${s}${pts.map((p, i) => `Q${p} ${mid(p, pts[(i + 1) % n])}`).join('')}Z`;
}
const WATER: Record<string, [number, number][]> = {
  chicago: [[-87.612, 41.96], [-87.62, 41.9], [-87.606, 41.87], [-87.6, 41.8], [-87.4, 41.8], [-87.4, 41.96]],
  shanghai: [[121.515, 31.29], [121.508, 31.255], [121.496, 31.246], [121.4935, 31.236], [121.5, 31.222], [121.499, 31.2], [121.49, 31.17], [121.496, 31.17], [121.506, 31.2], [121.5065, 31.222], [121.499, 31.236], [121.501, 31.243], [121.513, 31.252], [121.521, 31.29]],
  queens: [[-73.848, 40.78], [-73.846, 40.762], [-73.838, 40.757], [-73.832, 40.765], [-73.835, 40.78]],
};
export function CityMap({ hoods, pins = [], route, active, onPin, onHood, fill, height, hoodLabels = true }: Props) {
  const t = useTheme(), still = useReducedMotion();
  const [w, setW] = useState(0);
  const proj = useMemo(() => {
    const k = Math.cos((hoods[0].lat * Math.PI) / 180);
    const xs = hoods.flatMap((h) => [h.lng - (h.radiusKm * 1.15) / (111 * k), h.lng + (h.radiusKm * 1.15) / (111 * k)]), ys = hoods.flatMap((h) => [h.lat - h.radiusKm / 96, h.lat + h.radiusKm / 96]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min((w - 24) / ((x1 - x0) * k), (height - 24) / (y1 - y0));
    return { s, to: (p: LatLng) => ({ x: w / 2 + (p.lng - (x0 + x1) / 2) * k * s, y: height / 2 - (p.lat - (y0 + y1) / 2) * s }) };
  }, [hoods, w, height]);
  
  // Nudge pins apart so every one can be read and tapped.
  const spots = useMemo(() => {
    const q = pins.map((p) => ({ ...proj.to(p) })), gap = 32;
    for (let n = 0; n < 60; n++) for (let i = 0; i < q.length; i++) for (let j = 0; j < i; j++) {
      const dx = q[i].x - q[j].x || 0.1, dy = q[i].y - q[j].y || 0.1, d = Math.hypot(dx, dy);
      if (d < gap) { const k = (gap - d) / 2 / d; q[i].x += dx * k; q[i].y += dy * k; q[j].x -= dx * k; q[j].y -= dy * k; }
    }
    return q.map((o) => ({ x: Math.max(18, Math.min(w - 18, o.x)), y: Math.max(18, Math.min(height - 18, o.y)) }));
  }, [pins, proj, w, height]);
  const line = route && w ? route.map((r, i) => (pins.length === route.length ? spots[i] : proj.to(r))) : [];
  const length = line.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - line[i].x, p.y - line[i].y), 0) + 1;
  const drawn = useSharedValue(still ? 1 : 0);
  useEffect(() => { drawn.value = still ? 1 : 0; if (!still) drawn.value = withDelay(200, withTiming(1, { duration: 1100, easing: MOTION.inOut })); }, [length, still, drawn]);
  const routeProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.value) }));
  const me = useSharedValue({ x: 0, y: 0 });
  const activePin = pins.find((p) => p.id === active);
  const at = activePin && w ? spots[pins.indexOf(activePin)] : undefined;
  const ax = at?.x, ay = at?.y;
  useEffect(() => { if (ax !== undefined && ay !== undefined) me.value = still ? { x: ax, y: ay } : withTiming({ x: ax, y: ay }, { duration: MOTION.slow, easing: MOTION.inOut }); }, [ax, ay, still, me]);
  const meStyle = useAnimatedStyle(() => ({ transform: [{ translateX: me.value.x - 24 }, { translateY: me.value.y - 24 }] }));
  // With pins on the map, a name goes beside, above or below its area: wherever it covers the least.
  const labels = hoods.map((h) => {
    const p = proj.to(h), r = (h.radiusKm / 111) * proj.s * 1.08;
    const tries = [{ x: p.x + r + 10, y: p.y - 10, align: 'left' as const }, { x: p.x - r - 10 - LABEL_W, y: p.y - 10, align: 'right' as const }, { x: p.x - LABEL_W / 2, y: p.y + r + 4, align: 'center' as const }, { x: p.x - LABEL_W / 2, y: p.y - r - 24, align: 'center' as const }, { x: 10, y: 8, align: 'left' as const }];
    const textW = h.name.length * 7.6;
    const cost = (q: (typeof tries)[number]) => {
      const x0 = q.align === 'left' ? q.x : q.align === 'right' ? q.x + LABEL_W - textW : q.x + (LABEL_W - textW) / 2, x1 = x0 + textW, y1 = q.y + 20;
      const hits = (c: { x: number; y: number }, k: number) => Math.hypot(Math.max(x0 - c.x, 0, c.x - x1), Math.max(q.y - c.y, 0, c.y - y1)) < k;
      return (x0 < 4 || x1 > w - 4 || q.y < 2 || y1 > height - 2 ? 50 : 0) + spots.filter((c) => hits(c, 17)).length * 5 + hoods.filter((o) => o !== h && hits(proj.to(o), (o.radiusKm / 111) * proj.s)).length * 4;
    };
    return tries.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  });
  const water = WATER[hoods[0].cityId];
  return (
    <View accessibilityLabel="Sketch map" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, backgroundColor: t.c.surface, borderRadius: t.radius, overflow: 'hidden' }}>
      {w > 0 && <>
        <Svg width={w} height={height} style={{ position: 'absolute' }}>
          {water && <Path d={`M${water.map(([lng, lat]) => { const p = proj.to({ lng, lat }); return `${p.x} ${p.y}`; }).join('L')}Z`} fill={t.c.water} stroke={t.c.water} strokeWidth={6} strokeLinejoin="round" />}
          {hoods.map((h) => { const p = proj.to(h); return <Path key={h.id} d={blob(p.x, p.y, (h.radiusKm / 111) * proj.s, h.id)} fill={fill ? fill(h) : t.c.accentSoft} stroke={t.c.bg} strokeWidth={3} />; })}
          {line.length > 1 && <APath d={`M${line.map((p) => `${p.x} ${p.y}`).join('L')}`} fill="none" stroke={t.c.ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={routeProps} />}
          {line.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={4} fill={t.c.ink} />)}
        </Svg>
        {hoodLabels && hoods.map((h, i) => {
          const p = proj.to(h), side = pins.length > 0, l = labels[i];
          const text = <T v="small" bold style={{ fontSize: 14, textAlign: side ? l.align : 'center' }} lines={side ? 1 : 2}>{h.name}</T>;
          const box = { position: 'absolute' as const, left: side ? l.x : Math.max(2, Math.min(w - 132, p.x - 65)), top: side ? l.y : p.y - 11, width: side ? LABEL_W : 130 };
          return onHood ? <Press key={h.id} label={`Open ${h.name}`} onPress={() => onHood(h.id)} style={[box, { top: p.y - 22, alignItems: 'center' }]}>{text}</Press> : <View key={h.id} style={[box, { pointerEvents: 'none' }]}>{text}</View>;
        })}
        {activePin && <Animated.View style={[{ position: 'absolute', width: 48, height: 48, borderRadius: 24, borderWidth: 4, borderColor: t.c.accent, pointerEvents: 'none' }, meStyle]} />}
        {pins.map((p, i) => { const q = spots[i]; return <PinDot key={p.id} pin={p} x={q.x} y={q.y} i={i} on={p.id === active} onPress={onPin ? () => onPin(p.id) : undefined} />; })}
      </>}
    </View>
  );
}
function PinDot({ pin, x, y, i, on, onPress }: { pin: Pin; x: number; y: number; i: number; on: boolean; onPress?: () => void }) {
  const t = useTheme(), still = useReducedMotion();
  const k = useSharedValue(still ? 1 : 0);
  useEffect(() => { k.value = still ? 1 : withDelay(Math.min(i, 12) * 60, withTiming(1, { duration: MOTION.base, easing: MOTION.out })); }, [i, k, still]);
  const s = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ translateY: (1 - k.value) * -18 }] }));
  const [bg, fg] = pin.tone === 'hot' ? [t.c.accent, t.c.onAccent] : pin.tone === 'ink' ? [t.c.ink, t.c.bg] : [t.c.bg, t.c.ink];
  return (
    <Animated.View style={[{ position: 'absolute', left: x - 22, top: y - 22, zIndex: on ? 5 : pin.tone === 'hot' ? 2 : 1 }, s]}>
      <Press label={pin.name} onPress={onPress} disabled={false} style={{ width: 44, height: 44, alignItems: 'center' }}>
        <View style={{ minWidth: 30, height: 28, paddingHorizontal: 5, borderRadius: t.radius > 10 ? 14 : 4, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: 1.5, borderColor: t.c.ink }}>
          <T v="small" bold color={fg} style={{ lineHeight: 18 }}>{pin.label}</T>
        </View>
      </Press>
    </Animated.View>
  );
}
