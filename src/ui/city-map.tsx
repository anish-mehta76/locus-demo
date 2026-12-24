import { Delaunay } from 'd3-delaunay';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { cityData } from '@/data';
import type { Hood, LatLng } from '@/types';
import { Press, T } from './kit';
import { MOTION } from './motion';
import { useTheme } from './theme';

export type Pin = LatLng & { id: string; label: string; name: string; tone?: 'hot' | 'soft' | 'ink' };
/**
 * The one map component every screen uses. It draws the city's real outline, split so every spot belongs
 * to its nearest neighborhood. Lines between neighborhoods are therefore approximate, and there are no
 * streets. Apple Maps or MapLibre can go behind the same props.
 */
type Props = { cityId: string; /** Zoom to these points instead of the whole city. */ fit?: LatLng[]; pins?: Pin[]; route?: LatLng[]; active?: string; onPin?: (id: string) => void; onHood?: (id: string) => void; fill?: (h: Hood) => string; height: number };
const APath = Animated.createAnimatedComponent(Path);
const HUANGPU: [number, number][] = [[121.515, 31.29], [121.508, 31.255], [121.496, 31.246], [121.4935, 31.236], [121.5, 31.222], [121.499, 31.2], [121.49, 31.17], [121.496, 31.17], [121.506, 31.2], [121.5065, 31.222], [121.499, 31.236], [121.501, 31.243], [121.513, 31.252], [121.521, 31.29]];
const NO_PINS: Pin[] = [];

export function CityMap({ cityId, fit, pins = NO_PINS, route, active, onPin, onHood, fill, height }: Props) {
  const t = useTheme(), still = useReducedMotion(), data = cityData(cityId);
  const [w, setW] = useState(0);
  const proj = useMemo(() => {
    const pts = fit?.length ? fit : data?.hoods ?? [], lats = pts.map((p) => p.lat).sort((a, b) => a - b), lngs = pts.map((p) => p.lng).sort((a, b) => a - b);
    const k = Math.cos(((lats[0] ?? 0) * Math.PI) / 180);
    const [y0, y1, x0, x1] = [lats[0], lats[lats.length - 1], lngs[0], lngs[lngs.length - 1]], pad = fit ? 0.0014 : 0.012;
    const s = Math.min((w - 48) / ((x1 - x0 + pad * 2) * k), (height - 56) / (y1 - y0 + pad * 2));
    return { s, to: (p: LatLng) => ({ x: w / 2 + (p.lng - (x0 + x1) / 2) * k * s, y: height / 2 - (p.lat - (y0 + y1) / 2) * s }) };
  }, [fit, data, w, height]);
  const shape = useMemo(() => {
    if (!w || !data) return null;
    const pts = data.hoods.map((h) => proj.to(h));
    const cells = Delaunay.from(pts, (p) => p.x, (p) => p.y).voronoi([-40, -40, w + 40, height + 40]);
    const seen = data.hoods.flatMap((h, i) => { const d = cells.renderCell(i); return d ? [{ h, d, p: pts[i] }] : []; });
    const outline = data.outline.map((r) => { let d = ''; for (let i = 0; i < r.length; i += 2) { const q = proj.to({ lng: r[i] / 1e4, lat: r[i + 1] / 1e4 }); d += `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; } return `${d}Z`; }).join('');
    return { seen, outline };
  }, [data, proj, w, height]);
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
  // Biggest neighborhoods get their names first; a name that would touch another name or a pin is left out.
  const labels = useMemo(() => {
    const taken = spots.map((p) => [p.x - 17, p.y - 15, p.x + 17, p.y + 15]);
    return [...(shape?.seen ?? [])].sort((a, b) => b.h.count - a.h.count || a.h.name.length - b.h.name.length).flatMap(({ h, p }) => {
      const half = h.name.length * 3.5 + 4;
      for (const dy of pins.length ? [0, 26, -26, 40] : [0]) {
        const b = [p.x - half, p.y + dy - 9, p.x + half, p.y + dy + 9];
        if (b[0] < 6 || b[2] > w - 6 || b[1] < 6 || b[3] > height - 6 || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
        taken.push(b);
        return [{ h, x: p.x, y: p.y + dy, half }];
      }
      return [];
    }).slice(0, w > 500 ? 26 : 14);
  }, [shape, spots, w, height, pins.length]);
  const clip = `land-${cityId}`;
  return (
    <View accessibilityLabel="Neighborhood map" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, backgroundColor: ['new-york-ny', 'shanghai'].includes(cityId) ? t.c.water : t.dark ? '#161D23' : '#E9EEEE', borderRadius: t.radius, overflow: 'hidden' }}>
      {shape && <>
        <Svg width={w} height={height} style={{ position: 'absolute' }}>
          {!!shape.outline && <Defs><ClipPath id={clip}><Path d={shape.outline} /></ClipPath></Defs>}
          <G clipPath={shape.outline ? `url(#${clip})` : undefined as unknown as string}>
            <Rect width={w} height={height} fill={t.c.land} />
            {shape.seen.map(({ h, d }) => <Path key={h.id} d={d} fill={fill ? fill(h) : t.c.land} stroke={t.dark ? t.c.line : '#D5DEDD'} strokeWidth={1.2} onPress={onHood ? () => onHood(h.id) : undefined} />)}
            {cityId === 'shanghai' && <Path d={`M${HUANGPU.map(([lng, lat]) => { const p = proj.to({ lng, lat }); return `${p.x} ${p.y}`; }).join('L')}Z`} fill={t.c.water} />}
          </G>
          {!!shape.outline && <Path d={shape.outline} fill="none" stroke={cityId === 'new-york-ny' ? t.c.water : t.dark ? '#43525B' : '#B7C6C6'} strokeWidth={cityId === 'new-york-ny' ? 5 : 1.4} strokeLinejoin="round" />}
          {line.length > 1 && <APath d={`M${line.map((p) => `${p.x} ${p.y}`).join('L')}`} fill="none" stroke={t.c.route} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={routeProps} />}
          {line.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={4} fill={t.c.route} />)}
        </Svg>
        {labels.map(({ h, x, y, half }) => <View key={h.id} style={{ position: 'absolute', left: x - half - 10, top: y - 9, width: half * 2 + 20, pointerEvents: 'none' }}><T v="small" bold center lines={1} color={fill && fill(h) === t.c.levels[4] ? t.c.onLevels[4] : t.c.ink} style={{ fontSize: 12, lineHeight: 18, opacity: 0.82 }}>{h.name}</T></View>)}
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
