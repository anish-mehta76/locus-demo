import { memo, useState, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop as Shade } from 'react-native-svg';
import { hood, place } from '@/data';
import { clock, type DayOptions, type Plan, type Stop } from '@/logic/itinerary';
import { BY, checkLine, count, dayCost, earlyNote, lateNote, span } from '@/logic/day-pages';
import { checkNote } from '@/logic/hours';
import type { Place } from '@/types';
import { Info, Lock, Maximize2 } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { DayMap } from './day-map';
import { stopLook } from './day-view';

const WEB = Platform.OS === 'web';
/** One of the days on offer. */
export type PagerDay = { id: string; title: string; line: string; plan: Plan; surprise?: boolean };

/** Stops, travel and cost, on one line. */
export function DayNums({ plan, options, big }: { plan: Plan; options: DayOptions; /** Large text puts each on its own line. */ big?: boolean }) {
  const t = useTheme(), { usd, ticket } = dayCost(plan, place);
  const part = (main: string, rest: string) => <T v="small" bold>{main}{rest ? <T v="small" color={t.c.muted}> {rest}</T> : null}</T>;
  return (
    <View style={{ flexDirection: big ? 'column' : 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 10, rowGap: 2, paddingHorizontal: 4, paddingTop: 11, paddingBottom: 7, borderBottomWidth: 1, borderColor: t.c.line }}>
      {part(count(plan.stops.length, 'stop'), '')}{part(span(plan.travelTotal), BY[options.travel])}{part(`$${usd}`, ticket ? '+ ticket' : 'each')}
    </View>
  );
}
/** One stop in a day: its number in the color of what it is, an icon for the same, its name and time. A game is marked, since its time is fixed. */
export function StopRow({ stop: s, i, last, options, onPress, note, big, wrong, check }: { stop: Stop; i: number; /** Where the line through the day ends. */ last: boolean; options: DayOptions; onPress: () => void; note?: string; big?: boolean; /** What's wrong with it, always in view. */ wrong?: string[]; /** Say when its hours are only a guess. 'shows' leaves that to one line for the day, and only points out what's-on listings. */ check?: boolean | 'shows' }) {
  const t = useTheme(), p = place(s.placeId);
  if (!p) return null;
  const { bg, fg, icon: Icon, name: kind } = stopLook(p, s, t.dark), event = s.game, name = event ? event.name : p.name, under = [event && `${p.name}, fixed time`, lateNote(s, options), s.resume && 'Along the walk', note].filter(Boolean).join('. ');
  const said = check && !event ? checkNote(p) : undefined, hours = check === 'shows' && said === 'Check hours' ? undefined : said;
  const time = <View style={{ alignItems: big ? 'flex-start' : 'flex-end' }}><Row gap={5}>{event && <Lock size={14} color={t.c.ink} strokeWidth={2.4} />}<T v="small" bold={!!event} color={event ? t.c.ink : t.c.muted}>{clock(s.arrive)}</T></Row>{!!hours && <Muted style={{ fontSize: 12, lineHeight: 15 }}>{hours}</Muted>}</View>;
  return (
    <Press label={`Stop ${i + 1}, ${name}, ${kind}${event ? ` at ${p.name}` : ''}, ${clock(s.arrive)}${event ? ', fixed time' : ''}${lateNote(s, options) ? `. ${lateNote(s, options)}` : ''}${hours ? `. ${hours}` : ''}${wrong?.length ? `. ${wrong.join('. ')}` : ''}`} onPress={onPress} style={{ marginHorizontal: -7, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 14, backgroundColor: event ? t.c.accentSoft : 'transparent' }}>
      {/* One line from the first stop to the last, behind the numbers. */}
      <View style={{ position: 'absolute', left: 21, width: 2, top: i ? 0 : big ? 16 : '50%', bottom: last ? (big ? undefined : '50%') : 0, height: last && big ? 16 : undefined, backgroundColor: t.c.track, pointerEvents: 'none' }} />
      <Row gap={11} style={{ alignItems: big ? 'flex-start' : 'center' }}>
        <View style={{ minWidth: 26, minHeight: 26, borderRadius: 20, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><T v="small" bold color={fg}>{i + 1}</T></View>
        <View style={{ width: 17, marginLeft: -1, marginRight: -2, height: big ? 26 : undefined, justifyContent: 'center' }}><Icon size={17} color={fg} strokeWidth={2.3} /></View>
        <View style={{ flex: 1 }}><T bold style={{ lineHeight: 20 }}>{name}</T>{!!under && <Muted style={{ fontSize: 13, lineHeight: 17 }}>{under}</Muted>}{big && time}
          {wrong?.map((x) => <View key={x} style={{ alignSelf: 'flex-start', marginVertical: 3, backgroundColor: t.c.fine, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}><T v="small" bold color={t.c.onFine}>{x}</T></View>)}</View>
        {!big && time}
      </Row>
    </Press>
  );
}
/** Room for the list to fade out where there's more below. */
function Fade() {
  const t = useTheme();
  return <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 36, pointerEvents: 'none' }}><Svg width="100%" height={36}><Defs><LinearGradient id="more" x1="0" y1="0" x2="0" y2="1"><Shade offset="0" stopColor={t.c.card} stopOpacity={0} /><Shade offset="1" stopColor={t.c.card} stopOpacity={1} /></LinearGradient></Defs><Rect width="100%" height={36} fill="url(#more)" /></Svg></View>;
}
/** The frame every page of the pager shares. */
export function Frame({ children, row }: { children: ReactNode; row?: boolean }) {
  const t = useTheme();
  return <View style={{ flex: 1, flexDirection: row ? 'row' : 'column', gap: row ? 20 : 0, overflow: 'hidden', backgroundColor: t.c.card, borderWidth: 1, borderColor: t.c.line, borderRadius: t.radius, paddingHorizontal: row ? 20 : 15, paddingTop: row ? 18 : 14, paddingBottom: row ? 18 : 6 }}>{children}</View>;
}
type Props = { day: PagerDay; options: DayOptions; height: number; /** Map beside the stops, on a computer. */ beside?: boolean; big: boolean; /** Off for cards further away than the next one. */ map: boolean; noteFor?: (p: Place) => string | undefined; onStop: (day: PagerDay, i: number) => void; onWhy: (day: PagerDay) => void; onMap: (day: PagerDay) => void };
/** A whole day with only what's needed to choose it. */
export const DayCard = memo(function DayCard({ day, options, height, beside, big, map, noteFor, onStop, onWhy, onMap }: Props) {
  const t = useTheme(), { plan } = day, [more, setMore] = useState(false), [room, setRoom] = useState(0), [full, setFull] = useState(0), notes = [earlyNote(plan, options), checkLine(plan, place)].filter(Boolean).join(' ');
  // The rows keep their size and the map takes what's left, within reason.
  const events = plan.stops.filter((s) => s.game).length, left = height - 116 - (notes ? 24 : 0) - plan.stops.length * 46 - events * 14, mapHeight = Math.round(Math.max(88, Math.min(190, left)));
  const flat = big || height < 330;
  const picture = (h?: number) => (map ? <DayMap streets plan={plan} height={h} onOpen={() => onMap(day)} label={`Open the map of ${day.title}`} style={h ? { marginTop: 10 } : undefined} /> : <View style={{ height: h, flex: h ? undefined : 1, marginTop: h ? 10 : 0 }} />);
  const over = full - room > 6;
  const text = <>
    <Row gap={4} style={{ alignItems: 'flex-start' }}><View style={{ flex: 1, minWidth: 0 }}><T v="heading" style={{ fontSize: 24, lineHeight: 28 }}>{day.title}</T><Muted>{day.line}</Muted></View><IconButton icon={Info} size={44} label={`Why ${day.title}`} fill="transparent" onPress={() => onWhy(day)} /></Row>
    {!beside && (flat ? <Button kind="quiet" icon={Maximize2} title="Open the map" onPress={() => onMap(day)} style={[{ minHeight: 44, marginTop: 8 }, t.dark && { backgroundColor: t.c.track }]} /> : picture(mapHeight))}
    <DayNums plan={plan} options={options} big={big} />
    {!!notes && <Muted style={{ fontSize: 13, lineHeight: 17, paddingHorizontal: 4, paddingTop: 7 }}>{notes}</Muted>}
    <View style={{ flex: 1, minHeight: 0 }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} scrollEnabled={WEB || over /* a browser turns off sideways swipes here too when this is off */} scrollEventThrottle={64} onContentSizeChange={(_, h) => setFull(h)} onScroll={(e) => { const x = e.nativeEvent; setMore(x.contentOffset.y + x.layoutMeasurement.height >= x.contentSize.height - 8); }} contentContainerStyle={{ paddingTop: 3, paddingBottom: 6, paddingHorizontal: 7 }}>
        {plan.stops.map((s, i) => <StopRow key={s.placeId} stop={s} i={i} last={i === plan.stops.length - 1} options={options} big={big} note={noteFor?.(place(s.placeId)!)} onPress={() => onStop(day, i)} />)}
      </ScrollView>
      {over && !more && <Fade />}
    </View>
  </>;
  return beside ? <Frame row><View style={{ flex: 0.8, minWidth: 0 }}>{text}</View><View style={{ flex: 1, minWidth: 0 }}>{picture()}</View></Frame> : <Frame>{text}</Frame>;
});
/** Holds a place for a day that's still being worked out. */
export function DayWaiting() {
  const t = useTheme(), bar = (height: number, width: '60%' | '85%' | '100%', key?: number) => <View key={key} style={{ height, width, borderRadius: height > 100 ? 20 : 12, backgroundColor: t.dark ? t.c.track : t.c.surface }} />;
  return <Frame><Col gap={12} style={{ paddingTop: 4 }}>{bar(26, '60%')}{bar(16, '85%')}{bar(150, '100%')}{[0, 1, 2, 3].map((k) => bar(30, '100%', k))}</Col></Frame>;
}
/** Where a day goes, and what its numbers leave out. */
export function DayFacts({ plan }: { plan: Plan }) {
  const { ticket } = dayCost(plan, place);
  return <Muted>{plan.areas.length === 1 ? `All in ${hood(plan.areas[0]).name}` : plan.areas.map((a) => hood(a).name).join(', ')}. Costs are typical prices for one person{ticket ? ', without the ticket' : ''}. Travel times are estimates.</Muted>;
}
