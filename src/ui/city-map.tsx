import { memo, useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { hoodLine, useCity } from '@/data';
import { around, bordersOf, type Borders, type Box } from '@/data/borders';
import { useStreetRoutes } from '@/logic/street-route';
import type { Hood, LatLng, Place, TravelMode } from '@/types';
import { Press, T } from './kit';
import { Expandable, NO_INSET, OpenFull, Pill, useCamera, ZoomButtons, type Inset, type Look } from './map-camera';
import { MOTION } from './motion';
import { StreetCredit, StreetLayer } from './street-layer';
import { svgPress } from './svg-press';
import { useTheme } from './theme';

export type Pin = LatLng & { id: string; label: string; name: string; tone?: 'hot' | 'soft' | 'ink'; /** For a soft pin, in place of plain. */ colors?: { bg: string; fg: string } };
/**
 * The one map component every screen uses. It draws each neighborhood's real shape, coastline and all, and real
 * streets under them where `streets` asks for it. Without a connection the shapes still show.
 */
type Props = {
  cityId: string; /** Zoom to these points instead of the whole city. */ fit?: LatLng[]; /** Zoom to these neighborhoods instead. */ focus?: string[];
  /** Drawn with a dark edge, like a picked state on the US map. */ picked?: string;
  pins?: Pin[]; route?: (LatLng & { path?: LatLng[] })[]; /** Walks and rides, drawn as lines with a dot at each end. */ paths?: LatLng[][]; active?: string;
  /** Tapping a pin opens another page, even though one is marked active. */ leaves?: boolean;
  onPin?: (id: string) => void; onHood?: (id: string) => void; fill?: (h: Hood) => string; height: number;
  /** Draw real streets. Always on at full size; leave it off for small previews. */ streets?: boolean;
  /** How the day gets around. With streets on, legs short enough to walk follow real streets, and the rest are dashed. */ travel?: TravelMode;
  /** Optional finds near the route: small outlined pins that give way to the numbered stops. */ extras?: Pin[]; onExtra?: (id: string) => void;
  /** Open close in and pull back while the neighborhoods appear. For landing in a city. */ arrive?: boolean;
  /** What to call the starting view and the pins when they are too close together to draw apart. */ names?: { back?: string; pile?: string };
  /** Tapping anywhere that isn't a pin or a button gives the spot itself. It takes the place of `onHood`. Moving the map never counts as a tap. */ onPoint?: (at: LatLng) => void;
  /** Fill a screen with the map instead of sitting in a page: no rounded corners, one finger moves it, and no button to open it full size. The numbers are how much of the top and bottom is covered by other things. */ cover?: Inset;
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
/** The whole day drawn once, start to finish. Only this redraws while it runs. */
function DrawIn({ lines, color, outline, onDone }: { lines: Line[]; color: string; outline: string; onDone: () => void }) {
  const [f, setF] = useState(0), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const start = Date.now(), time = Math.min(1900, 700 + lines.length * 220);
    let frame = requestAnimationFrame(function tick() {
      const p = Math.min(1, (Date.now() - start) / time);
      setF(p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2);
      if (p < 1) frame = requestAnimationFrame(tick); else done.current();
    });
    return () => cancelAnimationFrame(frame);
    // Runs once each time a route is drawn, even if the map moves meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lengths = lines.map((l) => l.pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - l.pts[i].x, p.y - l.pts[i].y), 0));
  let left = f * lengths.reduce((a, b) => a + b, 0);
  return <>{lines.map((l, i) => {
    if (left <= 0) return null;
    const share = Math.min(1, left / (lengths[i] || 1)), last = left <= lengths[i], pts = cutAt(l.pts, share * lengths[i]), tip = pts[pts.length - 1];
    left -= lengths[i];
    return <G key={i}><Leg line={{ ...l, pts }} color={color} outline={outline} />{last && f < 1 && <Circle cx={tip.x} cy={tip.y} r={7} fill={color} stroke={outline} strokeWidth={3} />}</G>;
  })}</>;
}
/** The first `length` pixels of a line. */
function cutAt(pts: Point[], length: number) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d >= length) { const f = d ? length / d : 0; out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }); break; }
    out.push(b); length -= d;
  }
  return out;
}
/** Dashed means "you get from here to there", not "go this way". */
type Line = { pts: Point[]; dashed: boolean };
function Leg({ line: { pts, dashed }, color, outline, faint }: { line: Line; color: string; outline: string; faint?: boolean }) {
  return <>
    <Path d={lineD(pts)} fill="none" stroke={outline} strokeWidth={dashed ? 6 : 8} strokeOpacity={dashed ? 0.7 : 1} strokeLinejoin="round" strokeLinecap="round" />
    <Path d={lineD(pts)} fill="none" stroke={color} strokeOpacity={faint ? 0.25 : 1} strokeWidth={dashed ? 3 : 4} strokeDasharray={dashed ? [1, 8] : undefined} strokeLinejoin="round" strokeLinecap="round" />
  </>;
}
const HUANGPU: [number, number][] = [[121.515, 31.29], [121.508, 31.255], [121.496, 31.246], [121.4935, 31.236], [121.5, 31.222], [121.499, 31.2], [121.49, 31.17], [121.496, 31.17], [121.506, 31.2], [121.5065, 31.222], [121.499, 31.236], [121.501, 31.243], [121.513, 31.252], [121.521, 31.29]];
/** Mostly surrounded by water, so the space around them is drawn as water until the real map arrives. */
const WATERY = ['new-york-ny', 'long-island-ny', 'shanghai'];
const NO_PINS: Pin[] = [];
/** How many steps the neighborhoods of a new city appear in. */
const WAVES = 9;

/** Drag it, pinch it, or open it full size with the button in the corner. */
export function CityMap(props: Props) {
  const top = props.cover?.top, bottom = props.cover?.bottom;
  // Kept by its numbers, so a page can write it inline without the map working everything out again.
  const cover = useMemo((): Inset | undefined => (top === undefined || bottom === undefined ? undefined : { top, bottom }), [top, bottom]);
  return cover ? <MapView {...props} full inset={cover} /> : <PageMap {...props} />;
}
function PageMap(props: Props) {
  const on = props.pins?.find((p) => p.id === props.active);
  return (
    <Expandable title={on?.name} full={(size, close) => {
      // Tapping something either picks it here or leads to another page, and then this has to get out of the way.
      const leave = (f?: (id: string) => void) => f && ((id: string) => { if (props.active === undefined || props.leaves) close(() => f(id)); else f(id); });
      return <MapView {...props} {...size} full onPin={leave(props.onPin)} onHood={leave(props.onHood)} onExtra={props.onExtra && ((id) => close(() => props.onExtra!(id)))} onPoint={props.onPoint && ((at) => close(() => props.onPoint!(at)))} arrive={false} streets />;
    }}>{(open) => <MapView {...props} onFull={open} />}</Expandable>
  );
}
function MapView({ cityId, fit, focus, picked, pins = NO_PINS, route, paths, active, onPin, onHood, fill, height, names, streets, travel, extras = NO_PINS, onExtra, onPoint, cover, arrive, full = false, inset = NO_INSET, onFull }: Props & { full?: boolean; inset?: Inset; onFull?: () => void }) {
  const t = useTheme(), still = useReducedMotion(), { data } = useCity(cityId), borders = data && bordersOf(data);
  const [w, setW] = useState(0);
  // Close-up views leave room for the buttons along the bottom, and for the name at the top when full size.
  // The made-up city's borders don't line up with real streets.
  const wantStreets = !!streets && cityId !== 'shanghai', [streetsOn, setStreetsOn] = useState(false), credit = wantStreets && streetsOn ? 14 : 0;
  const covered = !!cover, top = 20 + inset.top + (full ? 52 : 0), bottom = 76 + inset.bottom;
  const frame = useCallback((b: Box, pad: number, up = 20, down = 20): Look => {
    const s = Math.min((w - 36) / (b[2] - b[0] + pad * 2), (height - up - down) / (b[3] - b[1] + pad * 2));
    return { s, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 + (down - up) / 2 / s };
  }, [w, height]);
  const focusKey = focus?.join();
  const { home, whole } = useMemo(() => {
    if (!borders || !w) return { home: null, whole: null };
    // Behind a sheet, the whole city has to fit in what's left showing.
    const all = covered ? frame(borders.box, 0, 20 + inset.top, 20 + inset.bottom) : frame(borders.box, 0), near = focusKey ? borders.shapes.filter((s) => focusKey.split(',').includes(s.h.id)) : [];
    const pts = fit?.map(borders.flat);
    return { whole: all, home: pts?.length ? frame(around(pts.map((p): Box => [p.x, p.y, p.x, p.y])), 220, top, bottom) : near.length ? frame(around(near.map((s) => s.box)), 60, top, bottom) : all };
  }, [borders, w, fit, focusKey, frame, top, bottom, covered, inset]);
  // Streets are worth getting close to: about a block across the screen.
  const most = home && whole ? (wantStreets ? Math.max(home.s, Math.min(whole.s * 160, 2.4)) : Math.min(home.s * 6, whole.s * 60)) : 1;
  const [landing] = useState(!!arrive && !still), first = useMemo(() => (landing && borders ? { x: borders.flat(data!.city).x, y: borders.flat(data!.city).y, s: 5 } : undefined), [landing, borders, data]);
  const { v, look, moving, go, by, tapped, gesture, box } = useCamera({ w, height, home, whole, bounds: borders?.box, most, full, first });
  // A borough on show stands out from the ones around it, and only its own neighborhoods get names.
  const group = useMemo(() => { const ids = focusKey?.split(','); return ids && ids.length > 1 ? new Set(ids) : null; }, [focusKey]), faded = t.dark ? '#19242B' : '#E3ECEC', land = t.c.land;
  const [wave, setWave] = useState(landing ? 0 : WAVES);
  const turn = useMemo(() => {
    if (!landing || !borders) return null;
    const c = borders.flat(data!.city), far = borders.shapes.map((s) => ({ id: s.h.id, d: Math.hypot((s.box[0] + s.box[2]) / 2 - c.x, (s.box[1] + s.box[3]) / 2 - c.y) })).sort((a, b) => a.d - b.d);
    return new Map(far.map((x, i) => [x.id, Math.floor((i / far.length) * WAVES)]));
  }, [landing, borders, data]);
  const paint = useMemo(() => {
    const base = group ? (h: Hood) => (group.has(h.id) ? fill?.(h) ?? land : faded) : fill;
    return turn && wave < WAVES ? (h: Hood) => (turn.get(h.id)! < wave ? base?.(h) ?? land : faded) : base;
  }, [group, fill, faded, land, turn, wave]);

  const tapHood = useMemo(() => (onHood ? (id: string) => { if (tapped()) onHood(id); } : undefined), [onHood, tapped]);

  const to = useMemo(() => (p: LatLng) => { const q = borders!.flat(p); return { x: (q.x - v!.x) * v!.s + w / 2, y: (q.y - v!.y) * v!.s + height / 2 }; }, [borders, v, w, height]);
  const ready = !!borders && !!v;
  /** Where on earth a tap landed. A keyboard has no finger, so there it's the middle of the map. */
  const pointAt = (e: GestureResponderEvent) => {
    if (!onPoint || !borders || !v || !tapped()) return;
    let x = w / 2, y = height / 2;
    const n = e.nativeEvent as unknown as { locationX?: number; locationY?: number; clientX?: number; clientY?: number; detail?: number };
    if (Platform.OS === 'web') {
      // A click made by the Enter key arrives with no position.
      const r = (box.current as unknown as HTMLElement).getBoundingClientRect();
      if (n.detail !== 0 && typeof n.clientX === 'number' && typeof n.clientY === 'number') { x = n.clientX - r.left; y = n.clientY - r.top; }
    } else if (typeof n.locationX === 'number' && typeof n.locationY === 'number') { x = n.locationX; y = n.locationY; }
    onPoint({ lat: -((y - height / 2) / v.s + v.y) / 1e5, lng: ((x - w / 2) / v.s + v.x) / (borders.k * 1e5) });
  };
  const landed = useRef(!landing);
  useEffect(() => {
    if (landed.current || !ready || !home) return;
    landed.current = true;
    const pull = setTimeout(() => go(home, null), 260);
    let n = 0;
    const id = setInterval(() => { n++; setWave(n); if (n >= WAVES) clearInterval(id); }, 95);
    return () => { clearTimeout(pull); clearInterval(id); landed.current = false; setWave(WAVES); };
    // Once per landing. `home` is settled by the time the map is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // Pulled back far enough, a day's stops would pile up on each other. One marker says where they are instead.
  const hoodLines = !!borders?.shapes.some((s) => hoodLine(s.h.id));
  const pile = useMemo(() => {
    if (!ready || !home || pins.length < 2 || v.s > home.s * 0.6) return null;
    const q = pins.map(to), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    return Math.max(...xs) - Math.min(...xs) < 32 * Math.sqrt(pins.length) * 1.6 && Math.max(...ys) - Math.min(...ys) < 32 * Math.sqrt(pins.length) * 1.6 ? { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: Math.min(...ys) } : null;
  }, [ready, home, pins, v, to]);
  // Pins that would touch are drawn as one, which opens up when tapped. A day's stops are numbered, so those are nudged apart instead.
  const deepest = !!home && !!whole && !!v && v.s >= most * 0.9, bunch = !route && !deepest;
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
  const walks = useStreetRoutes(wantStreets ? route : undefined, travel);
  const legs = useMemo(() => {
    if (!route || !ready) return [];
    return route.flatMap((p, i): (Line & { i: number })[] => {
      const own = p.path?.slice(1).map((q) => to(q)) ?? [], /* pins past the route aren't on it */ next = i + 1 < route.length ? spots[i + 1] : undefined, street = walks.legs[i], start = [spots[i], ...own];
      if (!next) return own.length ? [{ pts: start, dashed: false, i }] : [];
      if (street) return [{ pts: [...start, ...street.path.map((q) => to(q)), next], dashed: false, i }];
      // A preview without streets only shows the order, so one kind of line will do.
      if (!wantStreets || !travel) return [{ pts: [...start, next], dashed: false, i }];
      return [...(own.length ? [{ pts: start, dashed: false, i }] : []), { pts: [start[start.length - 1], next], dashed: true, i }];
    });
  }, [route, ready, spots, to, walks.legs, wantStreets, travel]);
  const count = route ? Math.max(0, route.length - 1) + (route[route.length - 1]?.path ? 1 : 0) : 0;
  const lineOf = (i: number) => legs.filter((l) => l.i === i).flatMap((l) => l.pts);
  // A new route waits a moment for its streets, then draws itself once.
  const routeKey = route?.map((p) => `${p.lat},${p.lng}`).join('|') ?? '', [drawn, setDrawn] = useState(''), [late, setLate] = useState('');
  useEffect(() => { const id = setTimeout(() => setLate(routeKey), 2500); return () => clearTimeout(id); }, [routeKey]);
  const undrawn = !still && !!routeKey && drawn !== routeKey, drawing = undrawn && !moving && (!walks.loading || late === routeKey);
  const [tracing, trace] = useState<number | null>(null);
  const pick = useRef(onPin);
  pick.current = onPin;
  useEffect(() => { trace(null); }, [route]);
  useEffect(() => {
    if (tracing === null || !route || !ready) return;
    const id = pins[tracing]?.id;
    if (id) pick.current?.(id);
    const timer = setTimeout(() => {
      if (tracing + 1 < count) trace(tracing + 1);
      else { trace(null); if (pins[tracing + 1]) pick.current?.(pins[tracing + 1].id); }
    }, 1450);
    return () => clearTimeout(timer);
  }, [tracing, route, ready, count]);
  const me = useSharedValue({ x: 0, y: 0 });
  const activePin = pile ? undefined : pins.find((p) => p.id === active);
  const at = activePin && ready ? spots[pins.indexOf(activePin)] : undefined;
  const ax = at?.x, ay = at?.y, loose = still || moving || !!look;
  useEffect(() => { if (ax !== undefined && ay !== undefined) me.value = loose ? { x: ax, y: ay } : withTiming({ x: ax, y: ay }, { duration: MOTION.slow, easing: MOTION.inOut }); }, [ax, ay, loose, me]);
  const meStyle = useAnimatedStyle(() => ({ transform: [{ translateX: me.value.x - 24 }, { translateY: me.value.y - 24 }] }));
  const openGroup = (at: number[]) => {
    const q = at.map((i) => borders!.flat(pins[i])), l = frame(around(q.map((p): Box => [p.x, p.y, p.x, p.y])), 60, top, bottom), s = Math.min(Math.max(l.s, v!.s * 2), most);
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
  // A few places people would recognize, to get their bearings by. Stops, finds and neighborhood names come first.
  const finds = useMemo(() => {
    if (!ready || pile || moving) return [];
    const room = spots.map((p) => ({ ...p }));
    return extras.filter((p) => !pins.some((q) => q.id === p.id)).flatMap((pin) => {
      const q = to(pin);
      if (q.x < 14 || q.y < 14 || q.x > w - 14 || q.y > height - 14 || room.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 30)) return [];
      room.push(q);
      return [{ pin, ...q }];
    });
  }, [ready, pile, moving, extras, pins, spots, to, w, height]);
  const marks = useMemo(() => {
    if (!ready || moving || pile || !data) return [];
    const wide = v.s < whole!.s * 1.6, busy = [...spots.map((p) => [p.x - 20, p.y - 18, p.x + 20, p.y + 18]), ...finds.map((p) => [p.x - 13, p.y - 13, p.x + 13, p.y + 13]), ...labels.map((l) => [l.x - l.half - 4, l.y - 11, l.x + l.half + 4, l.y + 11]), [w - 64, height - 134 - inset.bottom, w, height], [w - 64, 0, w, 64 + inset.top], [0, height - 78 - inset.bottom, 210, height], [0, 0, 150, 64 + inset.top]];
    const shown = new Set([...pins, ...extras].map((p) => p.id)), known = famous(data.places);
    return known.filter((p) => !shown.has(p.id) && (!wide || p.fame === 3)).flatMap((p) => {
      const q = to(p), half = p.name.length * 3.1 + 2, b = [q.x - half - 5, q.y - 8, q.x + half + 5, q.y + 21];
      if (p.name.length > 26 || b[0] < 0 || b[2] > w || b[1] < 0 || b[3] > height || busy.some((c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])) return [];
      busy.push(b);
      return [{ id: p.id, name: p.name, x: q.x, y: q.y, half }];
    }).slice(0, wide ? 3 : w > 500 ? 9 : 5);
  }, [ready, moving, pile, data, v, whole, spots, finds, labels, pins, extras, to, w, height, inset]);
  const blocked = useMemo(() => [...spots.map((p) => [p.x - 17, p.y - 15, p.x + 17, p.y + 15]), ...labels.map((l) => [l.x - l.half, l.y - 9, l.x + l.half, l.y + 9]), ...marks.map((m) => [m.x - m.half, m.y - 6, m.x + m.half, m.y + 20]), ...finds.map((f) => [f.x - 12, f.y - 12, f.x + 12, f.y + 12])], [spots, labels, marks, finds]);
  const bunched = new Set(groups.flatMap((g) => (g.at.length > 1 ? g.at : [])));
  const seen = (q: { x: number; y: number }) => q.x > -20 && q.y > -20 && q.x < w + 20 && q.y < height + 20;
  const away = !!look && !moving, pileName = names?.pile ?? `${pins.length} places`;
  return (
    <GestureDetector gesture={gesture}>
      <View ref={box} accessibilityLabel="Neighborhood map" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ height, backgroundColor: WATERY.includes(cityId) && !streetsOn ? t.c.water : t.dark ? '#161D23' : '#E9EEEE', borderRadius: full ? 0 : t.radius, overflow: 'hidden' }, Platform.OS === 'web' && ({ userSelect: 'none', cursor: 'grab' } as object)]}>
        {ready && <>
          <Svg width={w} height={height} style={{ position: 'absolute' }}>
            <G transform={`translate(${w / 2 - v.x * v.s} ${height / 2 - v.y * v.s}) scale(${v.s})`}><Land borders={borders} px={1 / v.s} fill={paint} onHood={tapHood} picked={picked} shanghai={cityId === 'shanghai'} /></G>
          </Svg>
          {wantStreets && <StreetLayer v={v} moving={moving} w={w} height={height} k={borders.k} avoid={blocked} next={home} onShown={setStreetsOn} />}
          <View style={{ position: 'absolute', pointerEvents: 'none' }}><Svg width={w} height={height}>
            {picked && wantStreets && <G transform={`translate(${w / 2 - v.x * v.s} ${height / 2 - v.y * v.s}) scale(${v.s})`}><Path d={borders.shapes.find((s) => s.h.id === picked)?.d} fill="none" stroke={t.c.ink} strokeWidth={2.4 / v.s} strokeLinejoin="round" /></G>}
            {paths?.map((path, i) => { const q = path.map(to), ends = [q[0], q[q.length - 1]]; return <G key={i}><Path d={`M${q.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`} fill="none" stroke={t.c.ink} strokeWidth={pile ? 3 : 5} strokeLinejoin="round" strokeLinecap="round" />{!pile && ends.map((p, k) => <Circle key={k} cx={p.x} cy={p.y} r={7} fill={k ? t.c.ink : t.c.accent} stroke={t.c.card} strokeWidth={2.5} />)}</G>; })}
            {!undrawn && legs.map((l, i) => <Leg key={i} line={l} color={t.c.route} outline={t.c.card} faint={tracing !== null && l.i >= tracing} />)}
            {drawing && <DrawIn key={routeKey} lines={legs} color={t.c.route} outline={t.c.card} onDone={() => setDrawn(routeKey)} />}
            {!still && tracing !== null && lineOf(tracing).length > 1 && <Tracer key={tracing} points={lineOf(tracing)} color={t.c.route} outline={t.c.card} />}
          </Svg></View>
          {/* Over the shapes and streets, under every pin and button, so those still get their own taps. */}
          {onPoint && <Pressable accessibilityRole="button" accessibilityLabel="Choose this spot on the map" accessibilityHint="Picks the middle of the map" onPress={pointAt} style={StyleSheet.absoluteFill} />}
          {marks.map((m) => <View key={m.id} style={{ position: 'absolute', left: m.x - m.half - 6, top: m.y - 4, width: m.half * 2 + 12, alignItems: 'center', pointerEvents: 'none' }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.muted, borderWidth: 1.5, borderColor: t.c.card }} /><T v="small" bold center lines={1} color={t.c.muted} style={{ fontSize: 11, lineHeight: 15, textShadowColor: t.c.land, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }}>{m.name}</T></View>)}
          {finds.map((f) => <Find key={f.pin.id} pin={f.pin} x={f.x} y={f.y} on={f.pin.id === active} onPress={onExtra ? () => { if (tapped()) { trace(null); onExtra(f.pin.id); } } : undefined} />)}
          {labels.map(({ id, name, h, x, y, half, big }) => { const onDark = !!h && !!fill && fill(h) === t.c.levels[4]; return <View key={id} style={{ position: 'absolute', left: x - half - 10, top: y - 9, width: half * 2 + 20, pointerEvents: 'none' }}><T v="small" bold center lines={1} color={onDark ? t.c.onLevels[4] : t.c.ink} style={{ fontSize: big ? 14 : 12, lineHeight: 18, ...(!onDark && { textShadowColor: t.c.land, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }) }}>{name}</T></View>; })}
          {activePin && at && seen(at) && <Animated.View style={[{ position: 'absolute', width: 48, height: 48, borderRadius: 24, borderWidth: 4, borderColor: t.c.accent, pointerEvents: 'none' }, meStyle]} />}
          {groups.filter((g) => g.at.length > 1 && seen(g)).map((g) => <Bunch key={g.at.join()} n={g.at.length} on={g.at.some((i) => pins[i].id === active)} x={g.x} y={g.y} onPress={() => { if (tapped()) openGroup(g.at); }} />)}
          {!pile && pins.map((p, i) => { const q = spots[i]; return !bunched.has(i) && seen(q) && <PinDot key={p.id} pin={p} x={q.x} y={q.y} i={i} on={p.id === active} onPress={onPin ? () => { if (tapped()) { trace(null); onPin(p.id); } } : undefined} />; })}
          {pile && seen(pile) && <Press label={`Zoom in to ${pileName.toLowerCase()}`} onPress={() => go(home!, null)} style={{ position: 'absolute', left: pile.x - 60, top: pile.y - 50, width: 120, minHeight: 44, alignItems: 'center' }}><View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: t.c.accent, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}><T v="small" bold color={t.c.onAccent} style={{ lineHeight: 18 }}>{pileName}</T></View></Press>}
          {!!credit && <View style={{ position: 'absolute', right: 8, bottom: 5 + inset.bottom }}><StreetCredit /></View>}
          {!!legs.length && <View style={{ position: 'absolute', left: 12, top: 12 + inset.top }}>
            <Pill title={tracing === null ? 'Trace route' : 'Stop trace'} onPress={() => trace(tracing === null ? 0 : null)} />
          </View>}
          {onFull && <View style={{ position: 'absolute', right: 12, top: 12 }}><OpenFull onPress={onFull} /></View>}
          <View style={{ position: 'absolute', right: 12, bottom: 12 + credit + inset.bottom }}><ZoomButtons by={by} least={v.s <= whole!.s * 1.001} /></View>
          {(away || home !== whole) && <View style={{ position: 'absolute', left: 12, bottom: 12 + credit + inset.bottom }}><Pill title={away ? names?.back ?? 'Reset the map' : `See all of ${data.city.name}`} onPress={() => (away ? go(home!, null) : go(whole!, whole!))} /></View>}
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
const known = new WeakMap<Place[], Place[]>();
/** The city's best-known sights, most famous first. */
function famous(places: Place[]) {
  let list = known.get(places);
  if (!list) known.set(places, list = places.filter((p) => p.fame >= 2 && !p.path && !p.demo).sort((a, b) => b.fame - a.fame || Number(b.category === 'landmarks') - Number(a.category === 'landmarks')).slice(0, 60));
  return list;
}
/** Something optional: smaller than a stop, outlined, and underneath the stops. */
function Find({ pin, x, y, on, onPress }: { pin: Pin; x: number; y: number; on: boolean; onPress?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ position: 'absolute', left: x - 22, top: y - 22 }}>
      <Press label={`${pin.name}, optional`} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center' }}>
        <View style={{ minWidth: 20, height: 20, paddingHorizontal: 3, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.card, borderWidth: 1.5, borderColor: t.c.muted }}><T v="small" bold color={on ? t.c.onAccent : t.c.muted} style={{ fontSize: 11, lineHeight: 14 }}>{pin.label}</T></View>
      </Press>
    </View>
  );
}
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
  const s = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ scale: 0.6 + 0.4 * k.value }] })), wide = pin.label.length > 3 ? 72 : 44;
  const [bg, fg] = pin.tone === 'hot' ? [t.c.accent, t.c.onAccent] : pin.tone === 'ink' ? [t.c.ink, t.c.bg] : pin.colors ? [pin.colors.bg, pin.colors.fg] : [t.c.card, t.c.ink];
  return (
    <Animated.View style={[{ position: 'absolute', left: x - wide / 2, top: y - 22, zIndex: on ? 5 : pin.tone === 'hot' ? 2 : 1 }, s]}>
      <Press label={pin.name} onPress={onPress} disabled={false} style={{ width: wide, height: 44, alignItems: 'center' }}>
        <View style={{ minWidth: 30, height: 28, paddingHorizontal: wide > 44 ? 9 : 5, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: 2, borderColor: t.c.card, ...t.shadow }}>
          <T v="small" bold color={fg} style={{ lineHeight: 18 }}>{pin.label}</T>
        </View>
      </Press>
    </Animated.View>
  );
}
