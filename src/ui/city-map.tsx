import { memo, useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { hoodLine, useCity } from '@/data';
import { around, bordersOf, type Borders, type Box } from '@/data/borders';
import type { Hood, LatLng } from '@/types';
import { Press, T } from './kit';
import { Expandable, NO_INSET, OpenFull, Pill, useCamera, ZoomButtons, type Inset, type Look } from './map-camera';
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
  pins?: Pin[]; route?: (LatLng & { path?: LatLng[] })[]; /** Walks and rides, drawn as lines with a dot at each end. */ paths?: LatLng[][]; active?: string;
  /** Tapping a pin opens another page, even though one is marked active. */ leaves?: boolean;
  onPin?: (id: string) => void; onHood?: (id: string) => void; fill?: (h: Hood) => string; height: number;
  /** What to call the starting view and the pins when they are too close together to draw apart. */ names?: { back?: string; pile?: string };
};
type Point = { x: number; y: number };
const lineD = (points: Point[]) => 'M' + points.map(p => p.x + ' ' + p.y).join('L');

// Only this small SVG layer updates per frame. Each leg pauses at its destination.
function Tracer({ points, color, outline }: { points: Point[]; color: string; outline: string }) {
  const [fraction, setFraction] = useState(0);
  useEffect(() => {
    const start = Date.now();
    let frame = 0;
    function tick() {
      const f = Math.min(1, (Date.now() - start) / 1150);
      setFraction(f);
      if (f < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let distance = fraction * lengths.reduce((a, b) => a + b, 0), i = 0;
  while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
  const a = points[i], b = points[i + 1], f = lengths[i] ? distance / lengths[i] : 1;
  const tip = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  return <G>
    <Path d={lineD([...points.slice(0, i + 1), tip])} fill="none" stroke={color} strokeWidth={5} strokeLinejoin="round" />
    <Circle cx={tip.x} cy={tip.y} r={8} fill={color} stroke={outline} strokeWidth={3} />
  </G>;
}
const HUANGPU: [number, number][] = [[121.515, 31.29], [121.508, 31.255], [121.496, 31.246], [121.4935, 31.236], [121.5, 31.222], [121.499, 31.2], [121.49, 31.17], [121.496, 31.17], [121.506, 31.2], [121.5065, 31.222], [121.499, 31.236], [121.501, 31.243], [121.513, 31.252], [121.521, 31.29]];
/** Mostly surrounded by water, so the space around them is drawn as water. */
const WATERY = ['new-york-ny', 'long-island-ny', 'shanghai'];
const NO_PINS: Pin[] = [];

/** Drag it, pinch it, or open it full size with the button in the corner. */
export function CityMap(props: Props) {
  const on = props.pins?.find((p) => p.id === props.active);
  return (
    <Expandable title={on?.name} full={(size, close) => {
      // Tapping something either picks it here or leads to another page, and then this has to get out of the way.
      const leave = (f?: (id: string) => void) => f && ((id: string) => { if (props.active === undefined || props.leaves) close(() => f(id)); else f(id); });
      return <MapView {...props} {...size} full onPin={leave(props.onPin)} onHood={leave(props.onHood)} />;
    }}>{(open) => <MapView {...props} onFull={open} />}</Expandable>
  );
}
function MapView({ cityId, fit, focus, picked, pins = NO_PINS, route, paths, active, onPin, onHood, fill, height, names, full = false, inset = NO_INSET, onFull }: Props & { full?: boolean; inset?: Inset; onFull?: () => void }) {
  const t = useTheme(), still = useReducedMotion(), { data } = useCity(cityId), borders = data && bordersOf(data);
  const [w, setW] = useState(0);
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
  const { v, look, moving, go, by, tapped, gesture, box } = useCamera({ w, height, home, whole, bounds: borders?.box, most: home && whole ? Math.min(home.s * 6, whole.s * 60) : 1, full });
  // A borough on show stands out from the ones around it, and only its own neighborhoods get names.
  const group = useMemo(() => { const ids = focusKey?.split(','); return ids && ids.length > 1 ? new Set(ids) : null; }, [focusKey]), faded = t.dark ? '#19242B' : '#E3ECEC', land = t.c.land;
  const paint = useMemo(() => (group ? (h: Hood) => (group.has(h.id) ? fill?.(h) ?? land : faded) : fill), [group, fill, faded, land]);

  const tapHood = useMemo(() => (onHood ? (id: string) => { if (tapped()) onHood(id); } : undefined), [onHood, tapped]);

  const to = useMemo(() => (p: LatLng) => { const q = borders!.flat(p); return { x: (q.x - v!.x) * v!.s + w / 2, y: (q.y - v!.y) * v!.s + height / 2 }; }, [borders, v, w, height]);
  const ready = !!borders && !!v;
  // Pulled back far enough, a day's stops would pile up on each other. One marker says where they are instead.
  const hoodLines = !!borders?.shapes.some((s) => hoodLine(s.h.id));
  const pile = useMemo(() => {
    if (!ready || !home || pins.length < 2 || v.s > home.s * 0.6) return null;
    const q = pins.map(to), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    return Math.max(...xs) - Math.min(...xs) < 32 * Math.sqrt(pins.length) * 1.6 && Math.max(...ys) - Math.min(...ys) < 32 * Math.sqrt(pins.length) * 1.6 ? { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: Math.min(...ys) } : null;
  }, [ready, home, pins, v, to]);
  // Pins that would touch are drawn as one, which opens up when tapped. A day's stops are numbered, so those are nudged apart instead.
  const deepest = !!home && !!whole && !!v && v.s >= Math.min(home.s * 6, whole.s * 60) * 0.9, bunch = !route && !deepest;
  const groups = useMemo(() => {
    if (!ready || !bunch || pile) return [];
    const out: { x: number; y: number; at: number[] }[] = [];
    pins.map(to).forEach((q, i) => {
      const g = out.find((o) => Math.hypot(o.x - q.x, o.y - q.y) < 30);
      if (!g) { out.push({ ...q, at: [i] }); return; }
      g.x = (g.x * g.at.length + q.x) / (g.at.length + 1); g.y = (g.y * g.at.length + q.y) / (g.at.length + 1); g.at.push(i);
    });
    // A bubble is wider than a pin, and joining pins shifts it, so keep going until nothing touches.
    for (let again = true; again;) {
      again = false;
      for (let a = 0; a < out.length && !again; a++) for (let b = a + 1; b < out.length; b++) {
        const A = out[a], B = out[b], wide = 22 + (A.at.length > 1 ? 16 : 0) + (B.at.length > 1 ? 16 : 0) + 16;
        if (Math.abs(A.x - B.x) >= wide || Math.abs(A.y - B.y) >= 32) continue;
        const n = A.at.length + B.at.length;
        out[a] = { x: (A.x * A.at.length + B.x * B.at.length) / n, y: (A.y * A.at.length + B.y * B.at.length) / n, at: [...A.at, ...B.at] };
        out.splice(b, 1); again = true; break;
      }
    }
    return out;
  }, [ready, bunch, pile, pins, to]);
  // Nudge pins apart so every one can be read and tapped.
  const spots = useMemo(() => {
    if (!ready) return [];
    const q = pins.map((p) => ({ ...to(p) })), gap = 32;
    if (pile) return q;
    if (bunch) { groups.forEach((g) => g.at.forEach((i) => { q[i].x = g.x; q[i].y = g.y; })); return q; }
    for (let n = 0; n < 60; n++) for (let i = 0; i < q.length; i++) for (let j = 0; j < i; j++) {
      const dx = q[i].x - q[j].x || 0.1, dy = q[i].y - q[j].y || 0.1, d = Math.hypot(dx, dy);
      if (d < gap) { const k = (gap - d) / 2 / d; q[i].x += dx * k; q[i].y += dy * k; q[j].x -= dx * k; q[j].y -= dy * k; }
    }
    // Clamping after separation can stack stops along the same edge again.
    // Pick the nearest clear spot inside the route frame for each numbered pin.
    if (route && !look) {
      const placed: { x: number; y: number }[] = [];
      const bound = (x: number, y: number) => ({
        x: Math.max(22, Math.min(w - 22, x)),
        y: Math.max(top, Math.min(height - bottom, y)),
      });
      const clear = (p: typeof q[number]) => (p.x > 148 || p.y > 73 + inset.top) && placed.every(a => Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) >= 32);
      for (const point of q) {
        let best = bound(point.x, point.y);
        if (!clear(best)) {
          let distance = Infinity;
          for (let y = top; y <= height - bottom; y += 4) {
            for (let x = 22; x <= w - 22; x += 4) {
              const d = (point.x - x) ** 2 + (point.y - y) ** 2;
              if (d < distance && clear({ x, y })) { distance = d; best = { x, y }; }
            }
          }
        }
        placed.push(best);
      }
      return placed;
    }
    // In the starting view everything is meant to be visible. Once someone has moved the map, let pins leave the edge.
    return look ? q : q.map((o) => ({ x: Math.max(18, Math.min(w - 18, o.x)), y: Math.max(18, Math.min(height - (home === whole ? 18 : bottom - 4), o.y)) }));
  }, [ready, pins, to, pile, look, w, height, home, whole, bottom, bunch, groups, route, top, inset.top]);
  const legs = route && ready ? route.map((p, i) => [
    spots[i], ...(p.path?.slice(1).map(pt => to(pt)) ?? []), ...(spots[i + 1] ? [spots[i + 1]] : []),
  ]).filter(leg => leg.length > 1) : [];
  const [tracing, trace] = useState<number | null>(null);
  const pick = useRef(onPin);
  pick.current = onPin;
  useEffect(() => { trace(null); }, [route]);
  useEffect(() => {
    if (tracing === null || !route || !ready) return;
    const id = pins[tracing]?.id;
    if (id) pick.current?.(id);
    const timer = setTimeout(() => {
      if (tracing + 1 < legs.length) trace(tracing + 1);
      else { trace(null); if (pins[tracing + 1]) pick.current?.(pins[tracing + 1].id); }
    }, 1450);
    return () => clearTimeout(timer);
  }, [tracing, route, ready, legs.length]);
  const me = useSharedValue({ x: 0, y: 0 });
  const activePin = pile ? undefined : pins.find((p) => p.id === active);
  const at = activePin && ready ? spots[pins.indexOf(activePin)] : undefined;
  const ax = at?.x, ay = at?.y, loose = still || moving || !!look;
  useEffect(() => { if (ax !== undefined && ay !== undefined) me.value = loose ? { x: ax, y: ay } : withTiming({ x: ax, y: ay }, { duration: MOTION.slow, easing: MOTION.inOut }); }, [ax, ay, loose, me]);
  const meStyle = useAnimatedStyle(() => ({ transform: [{ translateX: me.value.x - 24 }, { translateY: me.value.y - 24 }] }));
  const openGroup = (at: number[]) => {
    const q = at.map((i) => borders!.flat(pins[i])), l = frame(around(q.map((p): Box => [p.x, p.y, p.x, p.y])), 60, top, bottom), s = Math.min(Math.max(l.s, v!.s * 2), Math.min(home!.s * 6, whole!.s * 60));
    go({ ...l, s }, { ...l, s });
  };
  // Pulled back, only a handful of names people would look for. Closer in, a neighborhood is named once its name fits inside it.
  const labels = useMemo(() => {
    if (!ready || moving) return [];
    const wideView = !group && v.s < whole!.s * 1.6, boroughs = wideView ? [...new Set(borders.shapes.flatMap((s) => s.h.borough ?? []))] : [];
    const taken = pile ? [[pile.x - 50, pile.y - 46, pile.x + 50, pile.y + 14]] : spots.map((p) => [p.x - 17, p.y - 15, p.x + 17, p.y + 15]);
    taken.push([w - 64, height - 120 - inset.bottom, w, height], [w - 64, 0, w, 64 + inset.top], [0, height - 64 - inset.bottom, 210, height]);
    if (boroughs.length > 1) return boroughs.flatMap((name) => {
      const b = around(borders.shapes.filter((s) => s.h.borough === name).map((s) => s.box)), half = name.length * 4.4 + 6, x = ((b[0] + b[2]) / 2 - v.x) * v.s + w / 2, y0 = ((b[1] + b[3]) / 2 - v.y) * v.s + height / 2;
      for (const dy of [0, 24, -24, 46, -46, 68, -68]) { const y = y0 + dy, c = [x - half, y - 11, x + half, y + 11]; if (taken.some((q) => c[0] < q[2] && c[2] > q[0] && c[1] < q[3] && c[3] > q[1])) continue; taken.push(c); return [{ id: name, name, x, y, half, big: true, h: undefined }]; }
      return [];
    });
    const fits = (s: (typeof borders.shapes)[number]) => (s.box[2] - s.box[0]) * v.s > s.h.name.length * 7 + 6 && (s.box[3] - s.box[1]) * v.s > 20, air = wideView ? 16 : 7, known = (h: Hood) => Number(!!hoodLine(h.id));
    return borders.shapes.filter((s) => (!group || group.has(s.h.id)) && (s.h.id === picked || fits(s) || (wideView && (known(s.h) || !hoodLines)))).sort((a, b) => Number(b.h.id === picked) - Number(a.h.id === picked) || known(b.h) - known(a.h) || b.h.count - a.h.count || a.h.name.length - b.h.name.length).flatMap(({ h }) => {
      const half = h.name.length * 3.5 + 4, p = to(h);
      for (const dy of pins.length ? [0, 26, -26] : [0]) {
        const b = [p.x - half - air, p.y + dy - 9 - air / 2, p.x + half + air, p.y + dy + 9 + air / 2];
        if (b[0] < 0 || b[2] > w || b[1] < 6 || b[3] > height - 6 || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
        taken.push(b);
        return [{ id: h.id, name: h.name, h, x: p.x, y: p.y + dy, half, big: false }];
      }
      return [];
    }).slice(0, wideView ? (w > 500 ? 9 : 6) : w > 500 ? 22 : 11);
  }, [ready, moving, borders, group, spots, pile, picked, to, w, height, pins.length, inset, v, whole, hoodLines]);
  const bunched = new Set(groups.flatMap((g) => (g.at.length > 1 ? g.at : [])));
  const seen = (q: { x: number; y: number }) => q.x > -20 && q.y > -20 && q.x < w + 20 && q.y < height + 20;
  const away = !!look && !moving, pileName = names?.pile ?? `${pins.length} places`;
  return (
    <GestureDetector gesture={gesture}>
      <View ref={box} accessibilityLabel="Neighborhood map" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ height, backgroundColor: WATERY.includes(cityId) ? t.c.water : t.dark ? '#161D23' : '#E9EEEE', borderRadius: full ? 0 : t.radius, overflow: 'hidden' }, Platform.OS === 'web' && ({ userSelect: 'none', cursor: 'grab' } as object)]}>
        {ready && <>
          <Svg width={w} height={height} style={{ position: 'absolute' }}>
            <G transform={`translate(${w / 2 - v.x * v.s} ${height / 2 - v.y * v.s}) scale(${v.s})`}><Land borders={borders} px={1 / v.s} fill={paint} onHood={tapHood} picked={picked} shanghai={cityId === 'shanghai'} /></G>
            {paths?.map((path, i) => { const q = path.map(to), ends = [q[0], q[q.length - 1]]; return <G key={i}><Path d={`M${q.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`} fill="none" stroke={t.c.ink} strokeWidth={pile ? 3 : 5} strokeLinejoin="round" strokeLinecap="round" />{!pile && ends.map((p, k) => <Circle key={k} cx={p.x} cy={p.y} r={7} fill={k ? t.c.ink : t.c.accent} stroke={t.c.card} strokeWidth={2.5} />)}</G>; })}
            {legs.map((leg, i) => <G key={i}>
              <Path d={lineD(leg)} fill="none" stroke={t.c.card} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
              <Path d={lineD(leg)} fill="none" stroke={t.c.route} strokeOpacity={tracing !== null && i >= tracing ? .25 : 1}
                strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
            </G>)}
            {!still && tracing !== null && legs[tracing] && <Tracer key={tracing} points={legs[tracing]} color={t.c.route} outline={t.c.card} />}
          </Svg>
          {labels.map(({ id, name, h, x, y, half, big }) => { const onDark = !!h && !!fill && fill(h) === t.c.levels[4]; return <View key={id} style={{ position: 'absolute', left: x - half - 10, top: y - 9, width: half * 2 + 20, pointerEvents: 'none' }}><T v="small" bold center lines={1} color={onDark ? t.c.onLevels[4] : t.c.ink} style={{ fontSize: big ? 14 : 12, lineHeight: 18, ...(!onDark && { textShadowColor: t.c.land, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }) }}>{name}</T></View>; })}
          {activePin && at && seen(at) && <Animated.View style={[{ position: 'absolute', width: 48, height: 48, borderRadius: 24, borderWidth: 4, borderColor: t.c.accent, pointerEvents: 'none' }, meStyle]} />}
          {groups.filter((g) => g.at.length > 1 && seen(g)).map((g) => <Bunch key={g.at.join()} n={g.at.length} on={g.at.some((i) => pins[i].id === active)} x={g.x} y={g.y} onPress={() => { if (tapped()) openGroup(g.at); }} />)}
          {!pile && pins.map((p, i) => { const q = spots[i]; return !bunched.has(i) && seen(q) && <PinDot key={p.id} pin={p} x={q.x} y={q.y} i={i} on={p.id === active} onPress={onPin ? () => { if (tapped()) { trace(null); onPin(p.id); } } : undefined} />; })}
          {pile && seen(pile) && <Press label={`Zoom in to ${pileName.toLowerCase()}`} onPress={() => go(home!, null)} style={{ position: 'absolute', left: pile.x - 60, top: pile.y - 50, width: 120, minHeight: 44, alignItems: 'center' }}><View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: t.c.accent, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}><T v="small" bold color={t.c.onAccent} style={{ lineHeight: 18 }}>{pileName}</T></View></Press>}
          {!!legs.length && <View style={{ position: 'absolute', left: 12, top: 12 + inset.top }}>
            <Pill title={tracing === null ? 'Trace route' : 'Stop trace'} onPress={() => trace(tracing === null ? 0 : null)} />
          </View>}
          {onFull && <View style={{ position: 'absolute', right: 12, top: 12 }}><OpenFull onPress={onFull} /></View>}
          <View style={{ position: 'absolute', right: 12, bottom: 12 + inset.bottom }}><ZoomButtons by={by} least={v.s <= whole!.s * 1.001} /></View>
          {(away || home !== whole) && <View style={{ position: 'absolute', left: 12, bottom: 12 + inset.bottom }}><Pill title={away ? names?.back ?? 'Reset the map' : `See all of ${data.city.name}`} onPress={() => (away ? go(home!, null) : go(whole!, whole!))} /></View>}
        </>}
      </View>
    </GestureDetector>
  );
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
/** Several pins in one spot. */
function Bunch({ n, x, y, on, onPress }: { n: number; x: number; y: number; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={{ position: 'absolute', left: x - 40, top: y - 22, width: 80, alignItems: 'center', zIndex: on ? 5 : 3, pointerEvents: 'box-none' }}>
      <Press label={`${n} places close together. Zoom in`} onPress={onPress} style={{ height: 44, alignItems: 'center' }}>
        <View style={{ height: 28, paddingHorizontal: 10, borderRadius: 14, justifyContent: 'center', backgroundColor: t.c.ink, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}><T v="small" bold color={t.c.bg} lines={1} style={{ lineHeight: 18 }}>{n} spots</T></View>
      </Press>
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
