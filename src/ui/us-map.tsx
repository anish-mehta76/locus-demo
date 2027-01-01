import { geoAlbersUsa, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import neighborsJson from '@/data/neighbors.json';
import statesJson from '@/data/states.json';
import { CITIES, cityData, isUS, loadCity, loadOutlines } from '@/data';
import type { Box } from '@/data/borders';
import type { OutlinesFile } from '@/data/format';
import { STATE_NAMES } from '@/data/state-names';
import type { City, LatLng } from '@/types';
import { Press, T } from './kit';
import { Expandable, NO_INSET, OpenFull, Pill, useCamera, ZoomButtons, type Inset, type Look } from './map-camera';
import { svgPress } from './svg-press';
import { useTheme } from './theme';

type Feature = GeoPermissibleObjects & { properties: { name: string } };
type Shape = { id: string; name: string; d: string; box: Box; x: number; y: number };
type CityShape = Shape & { st: string; people: number };
const features = (statesJson as unknown as { features: Feature[] }).features;
const codeOf = Object.fromEntries(Object.entries(STATE_NAMES).map(([c, n]) => [n, c]));
const W = 960, H = 590, SHEET: Box = [0, 0, W, H], proj = geoAlbersUsa().scale(1240).translate([W / 2, H / 2]);
const path = geoPath(proj).digits(1);
const STATES: Shape[] = features.map((f) => { const [[x0, y0], [x1, y1]] = path.bounds(f), [x, y] = path.centroid(f); return { id: codeOf[f.properties.name], name: f.properties.name, d: path(f) ?? '', box: [x0, y0, x1, y1] as Box, x, y }; }).filter((s) => s.id && s.d);
/** Canada and Mexico, so the land doesn't stop at the border. */
const NEXT_DOOR = path(neighborsJson as unknown as GeoPermissibleObjects) ?? '';
const stateOf = new Map(STATES.map((s) => [s.id, s]));

/** Rings of steps in 1/unit degree, drawn on the same sheet as the states. Its middle is the middle of its box. */
function draw(rings: number[][], unit: number): { d: string; box: Box; x: number; y: number } {
  let d = '', box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) {
    let lng = 0, lat = 0, pen = 'M';
    for (let i = 0; i < r.length; i += 2) {
      lng += r[i]; lat += r[i + 1];
      const p = proj([lng / unit, lat / unit]);
      if (!p) continue;
      d += `${pen}${p[0].toFixed(3)} ${p[1].toFixed(3)}`; pen = 'L';
      box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])];
    }
    if (pen === 'L') d += 'Z';
  }
  return { d, box, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
}
// Close-up shapes, made the first time each is needed and then kept.
let outlines: OutlinesFile | null = null, allCities: CityShape[] = [];
const fine = new Map<string, string>(), hoodShapes = new Map<string, { hoods: Shape[]; parks: string; edge: string }>();
const fineState = (code: string) => { if (!fine.has(code)) fine.set(code, draw(outlines!.states[code] ?? [], 1e4).d || stateOf.get(code)!.d); return fine.get(code)!; };
function hoodsIn(id: string) {
  const have = hoodShapes.get(id), data = cityData(id);
  if (have || !data) return have;
  const hoods = data.hoods.flatMap((h, i): Shape[] => { const p = proj([h.lng, h.lat]); return p && data.shapes?.[i]?.length ? [{ id: h.id, name: h.name, ...draw(data.shapes[i], 1e5), x: p[0], y: p[1] }] : []; }).sort((a, b) => cityWeight(b) - cityWeight(a));
  const made = { hoods, edge: hoods.map((h) => h.d).join(''), parks: (data.parks ?? []).map(([, ...rings]) => draw(rings, 1e5).d).join('') };
  hoodShapes.set(id, made);
  return made;
}
const cityWeight = (s: Shape) => (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]);
/** The outlines come in once someone looks closer. */
function useOutlines(want: boolean) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!want || outlines) return;
    let on = true;
    loadOutlines().then((f) => {
      if (!outlines) {
        outlines = f;
        allCities = CITIES.filter(isUS).flatMap((c: City) => { const o = draw(f.cities[c.id] ?? [], 1e4); return o.d ? [{ id: c.id, name: c.name, st: c.state, people: c.population, ...o }] : []; }).sort((a, b) => b.people - a.people);
      }
      if (on) bump((n) => n + 1);
    }, () => {}); // offline: the plain states still work
    return () => { on = false; };
  }, [want]);
  return !!outlines;
}

type Props = {
  state?: string; onState: (code: string) => void; been?: string[];
  /** Zoomed in on a city, a button leads here. `cityLabel` says what it does. */ onCity?: (id: string) => void; cityLabel?: (name: string) => string;
  onHood?: (id: string) => void;
  /** Fill a screen with the map, as the city map does: how much of its top and bottom is covered by other things. */ cover?: Inset; height?: number;
  /** No state names, just the shapes. They can still be tapped. */ blank?: boolean;
  /** One place marked on it, such as home. */ mark?: LatLng & { label: string; say: string; onPress: () => void };
  /** Zooms toward a place as this goes from 0 to 1. The whole picture is scaled, so nothing is drawn again on the way. */ glide?: { to?: LatLng; by: SharedValue<number> };
};
/** The whole country, then a state's cities, then a city's neighborhoods, each drawn as you get close enough to see it. */
export const USMap = memo(function USMap(props: Props) {
  const [from, setFrom] = useState<Look>(), top = props.cover?.top, bottom = props.cover?.bottom;
  const inset = useMemo((): Inset | undefined => (top === undefined || bottom === undefined ? undefined : { top, bottom }), [top, bottom]);
  if (inset) return <States {...props} full covered inset={inset} />;
  return (
    <Expandable full={(size, close) => <States {...props} {...size} full from={from} onCity={props.onCity && ((id) => close(() => props.onCity!(id)))} onHood={props.onHood && ((id) => close(() => props.onHood!(id)))} />}>
      {(open) => <States {...props} onFull={(look) => { setFrom(look); open(); }} />}
    </Expandable>
  );
});
const NONE: string[] = [];
const touches = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
/** Pixels to one unit of the sheet from which cities, and then neighborhoods, are worth drawing. A degree is about 21 units. */
const CITY_AT = 2.4, HOOD_AT = 14;
function States({ state, onState, been = NONE, onCity, cityLabel = (n) => `Open ${n}`, onHood, full = false, height: tall = 0, inset = NO_INSET, from, onFull, covered = false, blank = false, mark, glide }: Props & { full?: boolean; covered?: boolean; inset?: Inset; from?: Look; onFull?: (look?: Look) => void }) {
  const t = useTheme(), [w, setW] = useState(0), height = full ? tall : (w * H) / W;
  // Behind a panel, everything is centered in what's left showing.
  const drop = covered ? (inset.bottom - inset.top) / 2 : 0, room = covered ? inset.top + inset.bottom + 24 : 0;
  const whole = useMemo((): Look | null => { if (!w) return null; const s = Math.min((w - (full ? 24 : 0)) / W, Math.max(80, height - room) / H); return { x: W / 2, y: H / 2 + drop / s, s }; }, [w, height, full, drop, room]);
  const { v, look, moving, go, by, tapped, gesture, box } = useCamera({ w, height, home: whole, whole, bounds: SHEET, most: 260, full, first: from });
  const s = v?.s ?? 1, zoom = v && whole ? s / whole.s : 1, px = 1 / s, least = zoom <= 1.001, near = zoom > 1.5, sea = near || covered;

  const aim = useCallback((b: Box) => { if (!w) return; const s = Math.min(260, (w - 40) / (b[2] - b[0]), Math.max(80, height - (covered ? room + 24 : full ? 180 : 36)) / (b[3] - b[1])), l = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 + drop / s, s }; go(l, l); }, [w, height, full, covered, drop, room, go]);
  // Picking a state goes there, whether on the map or in the list beside it.
  const was = useRef(state);
  useEffect(() => { if (was.current === state) return; was.current = state; const to = state && stateOf.get(state); if (to) aim(to.box); }, [state, aim]);
  const tapState = useCallback((code: string) => { if (!tapped()) return; onState(code); if (covered) return; /* what covers it may change with the state, so it's aimed after that */ was.current = code; aim(stateOf.get(code)!.box); }, [tapped, onState, aim, covered]);
  const tapCity = useCallback((c: Shape) => { if (tapped()) aim(c.box); }, [tapped, aim]);
  const tapHood = useCallback((id: string) => { if (tapped()) onHood?.(id); }, [tapped, onHood]);

  const detailed = useOutlines(near);
  // What is in view, worked out again only when the map comes to rest or crosses into a new level.
  const view: Box = v ? [v.x - w / 2 / s, v.y - height / 2 / s, v.x + w / 2 / s, v.y + height / 2 / s] : SHEET;
  const cities = detailed && near ? allCities.filter((c) => (s > CITY_AT || c.st === state) && touches(c.box, view)) : [];
  const split = s > HOOD_AT ? cities.filter((c) => (c.box[2] - c.box[0]) * s > 90 || (c.box[3] - c.box[1]) * s > 90) : [];
  const cityKey = cities.map((c) => c.id).join(), splitKey = split.map((c) => c.id).join(), closeKey = detailed && near ? STATES.filter((x) => touches(x.box, view)).map((x) => x.id).join() : '';
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (moving || !splitKey) return;
    let on = true;
    for (const id of splitKey.split(',')) if (!cityData(id)) loadCity(id).then(() => { if (on) setLoaded((n) => n + 1); }, () => {});
    return () => { on = false; };
  }, [splitKey, moving]);

  const edge = t.dark ? '#46565F' : '#C3D0CF', coast = t.dark ? '#5D717B' : '#93A8AB', thin = moving ? 1 / Math.max(s, HOOD_AT) : px;
  const plain = splitKey ? (t.dark ? '#19242B' : '#E3ECEC') : covered ? t.c.land : t.c.surface;
  const land = useMemo(() => {
    const close = new Set(closeKey.split(','));
    return STATES.map((x) => <Path key={x.id} d={close.has(x.id) ? fineState(x.id) : x.d} fillRule="evenodd" {...svgPress(() => tapState(x.id))} fill={near ? (x.id === state && !splitKey ? t.c.accentSoft : plain) : x.id === state ? t.c.accent : been.includes(x.id) ? t.c.levels[1] : plain} />);
  }, [closeKey, near, splitKey, plain, state, been, tapState, t]);
  const townLayer = useMemo(() => { const ids = new Set(cityKey.split(',')); for (const id of splitKey.split(',')) if (cityData(id)) ids.delete(id); return allCities.filter((c) => ids.has(c.id)).reverse().map((c) => <Path key={c.id} d={c.d} fillRule="evenodd" fill={t.c.card} {...svgPress(() => tapCity(c))} />); },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `loaded` says more cities have their neighborhoods
    [cityKey, splitKey, loaded, tapCity, t]);
  const hoodLayer = useMemo(() => (splitKey ? splitKey.split(',') : []).map((id) => { const x = hoodsIn(id); return x && <G key={id}><Path d={x.edge} fill="none" stroke={coast} strokeWidth={3 * thin} />{x.hoods.map((h) => <Path key={h.id} d={h.d} fillRule="evenodd" fill={t.c.land} {...svgPress(onHood ? () => tapHood(h.id) : undefined)} />)}<Path d={x.parks} fillRule="evenodd" fill={t.dark ? '#1F3A2C' : '#D3E9C6'} stroke="none" pointerEvents="none" /></G>; }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `loaded` says there are new neighborhoods to draw
    [splitKey, loaded, tapHood, onHood, t, thin]);
  const on = state ? stateOf.get(state) : undefined;

  // The city filling the view, if there is one. Nested or neighboring ones go to the smallest.
  const here = moving ? undefined : cities.filter((c) => c.box[0] < v!.x && c.box[2] > v!.x && c.box[1] < v!.y && c.box[3] > v!.y && Math.max((c.box[2] - c.box[0]) * s / w, (c.box[3] - c.box[1]) * s / height) > 0.45).sort((a, b) => cityWeight(a) - cityWeight(b))[0];
  // Reserve label space for the selected state’s biggest cities before nearby states.
  const labels = useMemo(() => {
    if (!v || !w || moving || (!full && !near)) return [];
    type Label = { key: string; name: string; x: number; y: number; half: number; kind: 'state' | 'city' | 'hood'; st?: string; shape: Shape };
    const out: Label[] = [], taken: number[][] = full ? [[w - 64, 0, w, 64 + inset.top], [w - 64, height - 120 - inset.bottom, w, height], [0, height - 116 - inset.bottom, 220, height]] : here && onCity ? [[0, height - 60, 230, height]] : [];
    const add = (kind: Label['kind'], x: Shape, name: string, st?: string) => {
      const half = name.length * 3.5 + 4, X = (x.x - v.x) * v.s + w / 2, small = kind === 'city' && (x.box[3] - x.box[1]) * v.s < 30, air = kind === 'state' ? 2 : 9, Y = ((small ? x.box[3] : x.y) - v.y) * v.s + height / 2 + (small ? 10 : 0), b = [X - half - air, Y - 9 - air / 2, X + half + air, Y + 9 + air / 2];
      if (b[0] < 0 || b[2] > w || b[1] < 0 || b[3] > height || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return;
      taken.push(b); out.push({ key: x.id, name, x: X, y: Y, half, kind, st, shape: x });
    };
    const splits = new Set(splitKey ? splitKey.split(',') : []), shown = new Set(cityKey.split(','));
    const addCities = (local: boolean) => {
      for (const c of allCities) {
        if (out.length > (w > 500 ? 22 : 10)) break;
        if ((c.st === state) === local && shown.has(c.id) && !(splits.has(c.id) && cityData(c.id))) add('city', c, c.name);
      }
    };
    addCities(true);
    if (!splits.size && !blank) for (const x of STATES) { const room = (x.box[2] - x.box[0]) * v.s; if (room > 30 && !(shown.size > 1 && x.id === state)) add('state', x, room > x.name.length * 7 + 14 ? x.name : x.id, x.id); }
    addCities(false);
    for (const id of splits) for (const h of hoodsIn(id)?.hoods ?? []) { if (out.length > (w > 500 ? 26 : 12)) break; if ((h.box[2] - h.box[0]) * v.s > h.name.length * 7 + 4) add('hood', h, h.name); }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [v, moving, full, near, w, height, inset, cityKey, splitKey, loaded, state, !!here, onCity, blank]);

  const spot = (p?: LatLng) => { const q = p && proj([p.lng, p.lat]); return q && v ? { x: (q[0] - v.x) * v.s + w / 2, y: (q[1] - v.y) * v.s + height / 2 } : null; };
  // Somewhere off this map, like Shanghai, is a drift out to sea.
  const aimed = spot(glide?.to), rest0 = useSharedValue(0), along = glide?.by ?? rest0, gx = aimed?.x ?? 0, gy = aimed?.y ?? height / 2, gz = aimed ? Math.max(1.2, 5 / zoom) : 1.5;
  const zooming = useAnimatedStyle(() => { const p = along.value, k = gz ** p; return { transform: [{ translateX: gx + (w / 2 - gx) * p - gx * k }, { translateY: gy + (height * 0.17 - gy) * p - gy * k }, { scale: k }] }; });
  const fading = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - along.value * 9) })), marked = spot(mark);
  const button = !sea ? t.c.surface : t.dark ? '#3A4750' : t.c.card; // has to stand out from the land behind it
  const away = !!look && !moving && !least, reset = <Pill title="See the whole country" fill={full ? button : t.c.surface} onPress={() => go(whole!, null)} />;
  const stateLine = splitKey ? edge : sea ? (t.dark ? '#5D717B' : '#AEBDBD') : t.dark ? t.c.bg : '#C6D1D1';
  const openCity = here && onCity && <Pill title={cityLabel(here.name)} dark onPress={() => onCity(here.id)} />;
  return (
    <View style={{ gap: 8 }}>
      <GestureDetector gesture={gesture}>
        <View ref={box} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityLabel={blank ? 'Map of the United States. Pick a city below to use a keyboard.' : 'Map of the United States. Pick a state in the list below to use a keyboard.'} style={[{ width: '100%', overflow: 'hidden', borderRadius: full || least ? 0 : t.radius, backgroundColor: sea ? t.c.water : t.c.bg }, full ? { height } : { aspectRatio: W / H }, Platform.OS === 'web' && ({ userSelect: 'none', cursor: 'grab' } as object)]}>
          {v && <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', width: w, height, transformOrigin: 'left top' }, zooming]}><Svg width={w} height={height} style={{ position: 'absolute' }}>
            <G transform={`translate(${w / 2 - v.x * s} ${height / 2 - v.y * s}) scale(${s})`} strokeLinejoin="round">
              {near && <Path d={NEXT_DOOR} fill={t.dark ? '#161D23' : '#E9EEEE'} pointerEvents="none" />}
              <G stroke={stateLine} strokeWidth={Math.max(1, near ? 1.6 : 1.6 * whole!.s) * px}>{land}</G>
              {on && <Path d={closeKey.split(',').includes(on.id) ? fineState(on.id) : on.d} fill="none" stroke={t.c.ink} strokeOpacity={splitKey ? 0.35 : 1} strokeWidth={(near || covered ? 2 : Math.max(1.6, 3 * whole!.s)) * px} pointerEvents="none" />}
              <G stroke={coast} strokeWidth={Math.min(1.3, 0.3 + 0.14 * s) * px}>{townLayer}</G>
              <G stroke={edge} strokeWidth={1.1 * px}>{hoodLayer}</G>
            </G>
          </Svg></Animated.View>}
          <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, glide && fading]}>
          {mark && marked && !moving && <Press label={mark.say} onPress={() => { if (tapped()) mark.onPress(); }} style={{ position: 'absolute', left: marked.x - 40, top: marked.y - 15, width: 80, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 7 }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: t.c.accent, borderWidth: 3, borderColor: t.c.ink }} /><T v="small" bold style={{ fontSize: 13, lineHeight: 18 }}>{mark.label}</T>
          </Press>}
          {labels.map((l) => {
            const press = l.kind === 'city' ? () => tapCity(l.shape)
              : l.kind === 'state' ? () => tapState(l.key)
              : onHood ? () => tapHood(l.key) : undefined;
            const text = <T v="small" bold={l.kind !== 'hood'} center lines={1} color={!near && l.st === state ? t.c.onAccent : l.kind === 'state' && near ? t.c.muted : t.c.ink} style={{ fontSize: 12, lineHeight: 18, ...(near && { textShadowColor: t.c.land, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }) }}>{l.name}</T>;
            const style = { position: 'absolute' as const, left: l.x - l.half - 6, top: l.y - 9, width: l.half * 2 + 12 };
            return press ? (
              <Pressable key={l.kind + l.key} accessibilityRole="button"
                accessibilityLabel={l.kind === 'hood' ? `Open ${l.name}` : `Zoom in to ${l.shape.name}`}
                hitSlop={4} onPress={press} style={style}>{text}</Pressable>
            ) : <View key={l.kind + l.key} pointerEvents="none" style={style}>{text}</View>;
          })}
          {full ? <>
            <View style={{ position: 'absolute', right: 12, bottom: 12 + inset.bottom }}><ZoomButtons by={by} least={least} fill={button} /></View>
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, bottom: 12 + inset.bottom, gap: 8, alignItems: 'flex-start' }}>{openCity}{away && reset}</View>
          </> : openCity && <View style={{ position: 'absolute', left: 10, bottom: 10 }}>{openCity}</View>}
          </Animated.View>
        </View>
      </GestureDetector>
      {/* Under the map, not on it: at this size the buttons would cover Florida and Maine. */}
      {!full && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ flex: 1, alignItems: 'flex-start' }}>{away && reset}</View><ZoomButtons row by={by} least={least} fill={t.c.surface} />{onFull && <OpenFull onPress={() => onFull(look && whole ? { ...look, s: look.s / whole.s } : undefined)} fill={t.c.surface} />}</View>}
    </View>
  );
}
