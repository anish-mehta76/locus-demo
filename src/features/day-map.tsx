import { memo, useMemo, useState } from 'react';
import { Modal, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { place, useCity } from '@/data';
import { around, bordersOf, type Box } from '@/data/borders';
import { clock, type DayOptions, type Plan } from '@/logic/itinerary';
import { spread } from '@/logic/day-pages';
import { routeParts } from '@/logic/walks';
import { CityMap, type Pin } from '@/ui/city-map';
import { Maximize2, X } from '@/ui/icons';
import { IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { NO_INSET } from '@/ui/map-camera';
import { StreetCredit, StreetLayer } from '@/ui/street-layer';
import { useLayout, useTheme } from '@/ui/theme';
import { stopLook } from './day-view';

/** Cities whose surroundings are mostly water. */
const WATERY = ['new-york-ny', 'long-island-ny', 'shanghai'];
/** A day's route as a still picture. It has no gestures of its own, so a sideways swipe over it turns the page. Tapping opens the real map. */
export function DayMap({ plan, height, onOpen, label, streets, style }: { plan: Plan; /** Real streets under it, where they load. */ streets?: boolean; /** Fills what it's given when missing. */ height?: number; onOpen: () => void; label: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme(), [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <Press label={label} onPress={onOpen} style={[{ height, flex: height ? undefined : 1, borderRadius: 20, overflow: 'hidden', backgroundColor: t.c.surface }, style]}>
      <View onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, pointerEvents: 'none' }}>
        {box.w > 40 && box.h > 40 && <Picture plan={plan} w={box.w} h={box.h} streets={!!streets} />}
        <View style={{ position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.card }}><Maximize2 size={16} color={t.c.ink} strokeWidth={2.4} /></View>
      </View>
    </Press>
  );
}
const Picture = memo(function Picture({ plan, w, h, streets }: { plan: Plan; w: number; h: number; streets: boolean }) {
  const t = useTheme(), stops = useMemo(() => plan.stops.flatMap((s) => place(s.placeId) ?? []), [plan]), cityId = stops[0]?.cityId, { data } = useCity(cityId), [lit, setLit] = useState(false);
  const drawn = useMemo(() => {
    if (!data || stops.length !== plan.stops.length) return null;
    const b = bordersOf(data), route = routeParts(stops, plan.stops), flat = route.map(b.flat), paths = route.map((p) => p.path?.map(b.flat) ?? []);
    const all = around([...flat, ...paths.flat()].map((p): Box => [p.x, p.y, p.x, p.y])), r = h < 120 ? 11 : w > 380 ? 14 : 12, pad = r + 12, foot = streets ? 14 : 0;
    const s = Math.min((w - pad * 2) / Math.max(400, all[2] - all[0]), (h - pad * 2 - foot) / Math.max(400, all[3] - all[1])), x = (all[0] + all[2]) / 2, y = (all[1] + all[3]) / 2 + foot / 2 / s;
    const to = (p: { x: number; y: number }) => ({ x: (p.x - x) * s + w / 2, y: (p.y - y) * s + h / 2 });
    const pins = spread(flat.map(to), w, h, r, 44, foot), line = pins.flatMap((p, i) => [p, ...paths[i].slice(1).map(to)]);
    const view: Box = [x - w / 2 / s, y - h / 2 / s, x + w / 2 / s, y + h / 2 / s], near = b.shapes.filter(({ box: q }) => q[0] < view[2] && q[2] > view[0] && q[1] < view[3] && q[3] > view[1]);
    return { k: b.k, look: { x, y, s }, avoid: pins.map((p) => [p.x - r, p.y - r, p.x + r, p.y + r]), r, s, pins, near, parks: b.parks, d: `M${line.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`, move: `translate(${w / 2 - x * s} ${h / 2 - y * s}) scale(${s})` };
  }, [data, stops, plan, w, h, streets]);
  if (!drawn) return null;
  const { r, s, pins, near, parks, d, move, k, look, avoid } = drawn, water = WATERY.includes(cityId);
  return (
    <View style={{ width: w, height: h, backgroundColor: water && !lit ? t.c.water : t.dark ? '#161D23' : '#E9EEEE' }}>
      <Svg width={w} height={h} style={{ position: 'absolute' }}>
        <G transform={move}>
          {near.map((n) => <Path key={n.h.id} d={n.d} fillRule="evenodd" fill={plan.areas.includes(n.h.id) ? t.c.accentSoft : t.c.land} stroke={t.dark ? '#46565F' : '#C3D0CF'} strokeWidth={1.3 / s} strokeLinejoin="round" />)}
          {parks.map((p, i) => <Path key={`${p.name}${i}`} d={p.d} fill={t.dark ? '#1F3A2C' : '#D3E9C6'} />)}
        </G>
      </Svg>
      {streets && cityId !== 'shanghai' && <StreetLayer v={look} moving={false} w={w} height={h} k={k} avoid={avoid} onShown={setLit} />}
      <Svg width={w} height={h} style={{ position: 'absolute' }}>
        {pins.length > 1 && <><Path d={d} fill="none" stroke={t.c.card} strokeWidth={7} strokeLinejoin="round" /><Path d={d} fill="none" stroke={t.c.route} strokeWidth={3.6} strokeLinejoin="round" /></>}
        {pins.map((p, i) => { const { bg, fg } = stopLook(stops[i], plan.stops[i], t.dark); return <G key={i}><Circle cx={p.x} cy={p.y} r={r} fill={bg} stroke={fg} strokeWidth={1.8} /><SvgText x={p.x} y={p.y + r * 0.38} fontSize={r * 1.12} fontFamily={t.font.bold} fontWeight="700" textAnchor="middle" fill={fg}>{i + 1}</SvgText></G>; })}
      </Svg>
      {lit && <View style={{ position: 'absolute', left: 8, bottom: 4 }}><StreetCredit /></View>}
    </View>
  );
});

/** The whole map: drag it, zoom, trace the route, and tap the finds beside it. */
export function FullMap({ open, onClose, title, plan, options, extras, onExtra, active, select }: { open: boolean; onClose: () => void; title: string; plan?: Plan; options: DayOptions; extras?: Pin[]; onExtra?: (id: string) => void; active?: string; select?: (id: string) => void }) {
  const still = useReducedMotion();
  return <Modal visible={open && !!plan} animationType={still ? 'none' : 'slide'} onRequestClose={onClose}>{open && plan && <GestureHandlerRootView style={{ flex: 1 }}><Whole {...{ onClose, title, plan, options, extras, onExtra, active, select }} /></GestureHandlerRootView>}</Modal>;
}
function Whole({ onClose, title, plan, options, extras, onExtra, active, select }: { onClose: () => void; title: string; plan: Plan; options: DayOptions; extras?: Pin[]; onExtra?: (id: string) => void; active?: string; select?: (id: string) => void }) {
  const t = useTheme(), { gutter } = useLayout(), inset = useSafeAreaInsets(), [h, setH] = useState(0), [own, setOwn] = useState(active ?? plan.stops[0].placeId);
  const places = useMemo(() => plan.stops.map((s) => place(s.placeId)!), [plan]), route = useMemo(() => routeParts(places, plan.stops), [places, plan]), fit = useMemo(() => route.flatMap((p) => [p, ...(p.path ?? [])]), [route]);
  const loop = places.find((p) => p.path), on = Math.max(0, places.findIndex((p) => p.id === own));
  const pins = useMemo(() => places.map((p, i): Pin => ({ id: p.id, lat: p.lat, lng: p.lng, label: String(i + 1), name: `Stop ${i + 1}, ${p.name}`, tone: i === on ? 'hot' : 'soft', colors: stopLook(p, plan.stops[i], t.dark) })), [places, on, plan, t.dark]);
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, paddingTop: inset.top + 8, paddingBottom: Math.max(16, inset.bottom), paddingHorizontal: gutter, gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="heading" style={{ flex: 1 }}>{title}</T><IconButton icon={X} size={44} label="Close the map" onPress={onClose} /></Row>
      <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>{h > 120 && <CityMap cover={NO_INSET} cityId={places[0].cityId} fit={fit} fill={(n) => (plan.areas.includes(n.id) ? t.c.accentSoft : t.c.land)} pins={pins} route={route} active={own} height={h} names={{ back: 'Back to your day', pile: 'Your day' }} streets travel={options.travel}
        onPin={(id) => { setOwn(id); select?.(id); }} extras={extras} onExtra={onExtra} />}</View>
      <Row gap={8}><T bold lines={1} style={{ flex: 1 }}>{on + 1}. {plan.stops[on].game?.name ?? places[on].name}</T><Muted>{clock(plan.stops[on].arrive)}</Muted></Row>
      <Muted>Solid lines follow streets you can walk. Dashed lines only join two stops: a ride, or a walk we couldn’t trace.{loop ? ` The long line is ${loop.name}, one of your stops.` : ''}{extras?.length ? ' The small pins are finds near the route.' : ''}</Muted>
    </View>
  );
}
