import { memo, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { city, hood, inCity, isArea, place } from '@/data';
import type { DayOptions, Plan } from '@/logic/itinerary';
import type { ScoreInput } from '@/logic/score';
import { routeParts } from '@/logic/walks';
import type { Hood, LatLng, Place, StartPoint } from '@/types';
import { CityMap, type Pin } from '@/ui/city-map';
import { ChevronLeft } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, T } from '@/ui/kit';
import { LiftSheet } from '@/ui/lift-sheet';
import { useLayout, useTheme } from '@/ui/theme';
import { stopLook } from './day-view';
import { dropNear, PlacePicker } from './place-picker';
import { Marks } from './plan-parts';

const Backdrop = memo(CityMap), PANEL = 400, NO_PINS: Pin[] = [];
/** What the panel is asking. `drop` is the same question with the panel out of the way, so the map can be tapped. */
export type Asking = 'main' | 'start' | 'end' | 'must' | 'drop-start' | 'drop-end';
export type PlanMapProps = {
  cityId: string; ready: boolean; failed: boolean; retry: () => void; height: number; asking: Asking; ask: (a: Asking) => void;
  /** The day the route shows. */ plan?: Plan; /** Every day has been worked out. */ done: boolean; o: DayOptions; score: ScoreInput;
  from: StartPoint | null; to: StartPoint | null; onPoint: (role: 'start' | 'end', p: StartPoint | null) => void; /** Where it ends by itself, such as at a game. */ endsAt?: string;
  areas: string[] | null; best: string[]; onHood: (id: string) => void; must: string[]; mustBody: ReactNode; /** The sentence, small. */ line: string;
  onSentence: () => void; onDay: () => void; onBack: () => void;
};
/** Step 2: the day's route on the city, and a panel to say where it starts, ends and what it can't miss. */
export function PlanMap(p: PlanMapProps) {
  const t = useTheme(), inset = useSafeAreaInsets(), { wide } = useLayout(), { cityId, asking, ask, plan, from, to, areas, best, height } = p, c = city(cityId);
  const [rest, setRest] = useState(0), covered = wide ? 0 : Math.min(rest, Math.round(height * 0.62)), role = asking.endsWith('start') ? 'start' as const : asking.endsWith('end') ? 'end' as const : null, [miss, setMiss] = useState(false);
  const stops = useMemo(() => (plan?.stops ?? []).flatMap((s): Place[] => { const x = place(s.placeId); return x ? [x] : []; }), [plan]);
  const route = useMemo(() => (plan && stops.length === plan.stops.length && stops.length ? routeParts(stops, plan.stops) : undefined), [stops, plan]);
  const paths = useMemo(() => route?.flatMap((x) => (x.path ? [x.path] : [])), [route]);
  const pins = useMemo((): Pin[] => {
    if (!p.ready) return NO_PINS;
    const end = (label: string, x: StartPoint | null): Pin[] => (x ? [{ ...x, id: `${label}:${x.id}`, label, name: `${label}, ${x.name}`, tone: 'ink' }] : []);
    return [...end('Start', from), ...(route ?? []).map((x, i): Pin => ({ id: x.id, lat: x.lat, lng: x.lng, label: String(i + 1), name: `Stop ${i + 1}, ${x.name}`, tone: 'soft', colors: stopLook(x, plan?.stops[i], t.dark) })), ...end('End', to)];
  }, [p.ready, route, plan, from, to, t.dark]);
  // The line runs through the same points as the pins, in the same order.
  const line = useMemo(() => route && [...(from ? [from] : []), ...route, ...(to ? [to] : [])], [route, from, to]);
  const fit = useMemo((): LatLng[] | undefined => (route ? [...route, ...(paths ?? []).flat(), ...(from ? [from] : []), ...(to ? [to] : [])] : from || to ? [from, to].flatMap((x) => (x ? [-1, 1].map((k) => ({ lat: x.lat + k * 0.02, lng: x.lng + k * 0.02 })) : [])) : undefined), [route, paths, from, to]);
  const fill = useMemo(() => (h: Hood) => (areas?.includes(h.id) ? t.c.accent : plan?.areas.includes(h.id) ? t.c.accentSoft : !areas?.length && !plan && best.includes(h.id) ? t.c.levels[1] : t.c.land), [areas, plan, best, t]);
  const tap = role ? (at: LatLng) => { const near = dropNear(at, cityId); setMiss(!near); if (near) p.onPoint(role, near); } : undefined;
  const end = (title: string, value: string, a: Asking) => <Press label={`${title}. ${value}. Change.`} onPress={() => ask(a)} style={{ flex: 1, minWidth: 0, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 }}><Muted style={{ fontSize: 13, lineHeight: 17 }}>{title}</Muted><T bold lines={2} style={{ lineHeight: 20 }}>{value}</T></Press>;
  const foot = (button: ReactNode) => <Col gap={0}>{button}<Marks at="map" go={(s) => (s === 'say' ? p.onSentence() : s === 'day' ? p.onDay() : undefined)} /></Col>;
  const main = asking === 'main', dropping = asking.startsWith('drop');
  const words = areas?.length ? `Staying around ${areas.map((x) => hood(x).name).join(', ')}. Tap again to clear.` : p.done && !plan ? 'Nothing fits those details. A longer day, a bigger budget or a wider area usually fixes it.' : !plan ? 'Finding a day that suits you…' : `Tap a ${isArea(cityId) ? 'town' : 'neighborhood'} to stay there, or leave it to us.`;
  const sheet = !p.ready ? { id: 'wait', title: p.failed ? 'The map didn’t load' : `Opening ${c.name}…`, body: p.failed ? <><T>We couldn’t load {c.name}. Check your connection.</T><Button title="Try again" onPress={p.retry} /></> : <><Muted>Finding the good places.</Muted>{[0, 1].map((i) => <View key={i} style={{ height: 44, borderRadius: 16, backgroundColor: t.c.surface }} />)}</> }
    : main ? { id: 'main', label: `The map of your day ${inCity(c)}`, body: <>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 22, backgroundColor: t.c.surface }}>{end('Start', from?.name ?? 'Wherever’s best', 'start')}<View style={{ width: 1.5, height: 34, backgroundColor: t.c.track }} />{end('End', to?.name ?? p.endsAt ?? 'Doesn’t matter', 'end')}</View>
      <Press label={p.must.length ? `${p.must.length} must-sees. Change.` : 'Add must-sees, with ideas for you'} onPress={() => ask('must')} style={{ marginVertical: -4 }}><T bold lines={2}>{p.must.length ? `With ${p.must.flatMap((x) => place(x)?.name ?? []).join(', ')}` : '+ Must-sees, with ideas for you'}</T></Press>
      <Muted>{words}</Muted>
    </> }
    : dropping ? { id: asking, title: `Tap where it ${role}s`, body: <>{miss ? <T>There’s nothing on our map near there. Try closer to town.</T> : <T>{(role === 'start' ? from : to)?.name ?? 'Tap anywhere on the map.'}</T>}<Muted>We keep the closest place, not the exact spot.</Muted><Button kind="plain" title="Back to the list" onPress={() => ask(role!)} style={{ alignSelf: 'flex-start' }} /></> }
    : role ? { id: asking, title: role === 'start' ? 'Start where?' : 'End where?', body: <PlacePicker cityId={cityId} role={role} value={role === 'start' ? from : to} onPick={(x) => { p.onPoint(role, x); ask('main'); }} day={p.o} near={(role === 'start' ? to : from) ?? undefined} hoodIds={areas ?? undefined} score={p.score} onMap={() => { setMiss(false); ask(`drop-${role}`); }} /> }
    : { id: 'must', title: 'Must-sees', body: p.mustBody };
  const room = Math.max(0, inset.bottom - 8), slim = <View pointerEvents="box-none" style={{ position: 'absolute', top: (wide ? 0 : inset.top) + 6, left: 12, right: 14, flexDirection: 'row', gap: 8 }}>
    <View style={[{ borderRadius: 24 }, t.shadow]}><IconButton icon={ChevronLeft} label="Back" fill={t.c.card} onPress={() => (main ? p.onBack() : ask('main'))} /></View>
    <Press label={`${p.line} Go back to the sentence.`} onPress={p.onSentence} style={[{ flex: 1, maxWidth: 560, height: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: t.c.card }, t.shadow, t.edge]}><T lines={1} style={{ fontFamily: t.font.head, fontSize: 15 }}>{p.line}</T></Press>
  </View>;
  const map = <View style={{ flex: 1, overflow: 'hidden', backgroundColor: t.dark ? '#161D23' : '#E9EEEE' }}>
    {p.ready && (wide || rest > 0) && <Backdrop key={cityId} arrive cityId={cityId} height={height} streets={cityId !== 'shanghai'} cover={{ top: (wide ? 0 : inset.top) + 54, bottom: covered }} fit={fit} pins={pins} route={line} paths={paths} travel={p.o.travel} fill={fill} picked={areas?.length === 1 ? areas[0] : undefined} onHood={p.onHood} onPoint={tap} names={{ back: route ? 'Back to your day' : `Back to ${c.name}` }} />}
  </View>;
  const { body, ...top } = sheet, panel = <LiftSheet {...top} panel={wide} screen={height} room={room} onBack={main || !p.ready ? undefined : () => ask(dropping ? role! : 'main')} onRest={setRest}
    footer={main || !p.ready ? foot(<Button title="See the full day" onPress={p.onDay} />) : <Button title="Done" onPress={() => ask('main')} />}>{body}</LiftSheet>;
  if (wide) return <View style={{ flex: 1, flexDirection: 'row' }}><View style={{ width: PANEL, borderRightWidth: 1, borderColor: t.c.line }}>{panel}</View><View style={{ flex: 1 }}>{map}{slim}</View></View>;
  return <View style={{ flex: 1 }}>{map}{panel}{slim}</View>;
}

/** Holds a step of the plan. The map shrinks and is gone before the day rises into its place, so the two never show through each other, and is scaled rather than drawn again. */
export function Shrinks({ day, height, children }: { day: SharedValue<number>; height: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - day.value / 0.5), transform: [{ translateY: -height * 0.08 * day.value }, { scale: 1 - 0.14 * day.value }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, style]}>{children}</Animated.View>;
}
