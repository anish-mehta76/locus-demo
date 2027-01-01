import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, ScrollView, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { place } from '@/data';
import type { Confidence } from '@/logic/confidence';
import { count, mergeDays, pageAt, when } from '@/logic/day-pages';
import type { DayOptions } from '@/logic/itinerary';
import type { ScoreInput } from '@/logic/score';
import type { Place } from '@/types';
import { ChevronLeft, ChevronRight, type LucideIcon } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { ConfidenceTag } from './confidence-tag';
import { DayCard, DayFacts, DayWaiting, Frame, type PagerDay } from './day-card';
import { FullMap } from './day-map';
import { useOwnScreen } from './day-view';
import { StopSheet } from './stop-sheet';
import { DayIntro, useWhy } from './why';

/** Another way to a different day, on the last page. `body` opens as a page of its own over the pager. */
export type Way = { icon: LucideIcon; title: string; note?: string; body?: ReactNode; /** Goes somewhere else instead of opening here. */ go?: () => void };
type Props<D extends PagerDay> = {
  /** The days so far, best first. They can keep arriving, or be worked out again: the one on screen stays put. */ days: D[]; /** No more are on their way. */ done: boolean;
  /** Changes when someone changes what they asked for, which starts again at the first day. Leave out anything that changes by itself, such as game schedules. */ resetKey: string;
  /** With `date` filled in, so the top can show it. */ options: DayOptions; score?: ScoreInput; noteFor?: (p: Place) => string | undefined; sure?: Confidence | null;
  /** "Suggested days in Boston", for screen readers. */ label: string; onPick: (day: D) => void; onBack: () => void;
  /** The day, times and budget, opened from the top. */ details: ReactNode; ways?: Way[];
  /** Asks for more days, which join at the end of `days`. No button without it. */ onMore?: () => void;
  /** Things to know about every day here, such as a game that didn't fit. */ notes?: string[]; /** What to say when no day fits. */ none?: string; /** Sits under the buttons. */ foot?: ReactNode;
};
const WEB = Platform.OS === 'web', GAP = 8, LAST = 'last', WAITING = 'waiting';

/** One suggested day at a time. Swipe sideways, or use the arrows. */
export function DayPager<D extends PagerDay>(props: Props<D>) {
  const { options, details, ways = [], label, resetKey } = props, [panel, setPanel] = useState<number | 'details' | null>(null);
  const t = useTheme(), inset = useSafeAreaInsets(), { gutter } = useLayout(), w = when(options);
  useOwnScreen();
  const way = typeof panel === 'number' ? ways[panel] : undefined, open = panel === 'details' || !!way;
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, paddingTop: inset.top }}>
      <View {...hidden(open)} style={{ flex: 1 }}>
        <View style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}><T v="title">{label}</T></View>
        <Row style={{ paddingHorizontal: 18, paddingVertical: 4, justifyContent: 'center' }}>
          <IconButton icon={ChevronLeft} size={44} label="Back" fill="transparent" onPress={props.onBack} />
          <Press label={`${w.day}, ${w.hours}. Change the details`} onPress={() => setPanel('details')} style={{ flex: 1, maxWidth: 420, borderRadius: t.pill, backgroundColor: t.c.surface, paddingHorizontal: 16, paddingVertical: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="small" bold style={{ flexShrink: 1 }}>{w.day} <T v="small" color={t.c.muted}> {w.hours}</T></T><T v="small" bold>Change</T></Row>
          </Press>
        </Row>
        {props.notes?.map((x) => <View key={x} accessibilityLiveRegion="polite" style={{ alignSelf: 'center', maxWidth: 560, marginHorizontal: 22, marginBottom: 4, backgroundColor: t.c.fine, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7 }}><T v="small" bold color={t.c.onFine}>{x}</T></View>)}
        <Pages key={resetKey} {...props} covered={open} onWay={setPanel} />
      </View>
      {open && <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.c.bg, paddingTop: inset.top }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: '100%', maxWidth: 720 + gutter * 2, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 32, gap: 24 }}>
          <T v="title">{way ? way.title : 'Change the details'}</T>{way ? way.body : details}
        </ScrollView>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 8, paddingBottom: Math.max(14, inset.bottom) }}><Button title="Back to the days" onPress={() => setPanel(null)} /></View>
      </View>}
    </View>
  );
}
/** Kept from screen readers. In a browser, from the keyboard too. */
export function hidden(on: boolean) {
  return { accessibilityElementsHidden: on, importantForAccessibility: on ? 'no-hide-descendants' as const : 'auto' as const, 'aria-hidden': on, ...(WEB && { ref: (el: unknown) => { if (el) (el as HTMLElement).inert = on; } }) };
}

function Pages<D extends PagerDay>({ days, done, options, score, noteFor, sure, label, onPick, ways = [], onMore, none, foot, covered, onWay }: Props<D> & { covered: boolean; onWay: (i: number) => void }) {
  const t = useTheme(), { wide } = useLayout(), inset = useSafeAreaInsets(), still = useReducedMotion(), { fontScale } = useWindowDimensions(), front = useIsFocused();
  const [shown, setShown] = useState<D[]>(days), [at, setAt] = useState(0), [busy, setBusy] = useState(false), [box, setBox] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(done), [asked, setAsked] = useState<number | null>(null);
  const [stop, setStop] = useState<{ day: D; i: number } | null>(null), [why, setWhy] = useState<D | null>(null), [map, setMap] = useState<D | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null), x = useRef(0), touching = useRef(false), rest = useRef<ReturnType<typeof setTimeout>>(undefined), big = fontScale >= 1.35;
  // The page after the days is a placeholder while the first ones are worked out, and the way to different ones after that.
  const pages = useMemo(() => [...shown.map((d) => d.id), ready ? LAST : WAITING], [shown, ready]), end = pages.length - 1, day = shown[at], n = shown.length;
  const side = wide ? Math.max(24, Math.min(64, box.w * 0.05)) : 22, cardW = Math.max(0, Math.min(box.w - side * 2, wide ? 980 : 520)), pad = (box.w - cardW) / 2, step = cardW + GAP;

  // Which page is showing, by name, so a change to the list can find it again.
  const here = useRef<string>(pages[0]);
  const go = useCallback((k: number, animated = !still) => { list.current?.scrollTo({ x: k * step, animated }); }, [step, still]);
  const settle = useCallback(() => { clearTimeout(rest.current); rest.current = setTimeout(() => { if (!touching.current) setBusy(false); }, 140); }, []);
  useEffect(() => () => clearTimeout(rest.current), []);
  const onScroll = (left: number) => {
    x.current = left; setBusy(true); settle();
    const k = pageAt(left, step, pages.length);
    if (k !== at) { setAt(k); here.current = pages[k]; }
  };
  // Changes wait until the page is still. The day being read is never swapped or moved.
  useEffect(() => {
    if (busy) return;
    setShown((was) => mergeDays(was, days, done, was[at]?.id));
    if (done) setReady(true);
  }, [days, done, busy, at]);
  useEffect(() => {
    if (!step || busy) return;
    const was = here.current, found = was === WAITING ? at : pages.indexOf(was);
    // A placeholder gives its spot to whatever arrives.
    const k = asked !== null && n > asked ? asked : found >= 0 ? found : Math.min(at, end);
    if (asked !== null && n > asked) { setAsked(null); here.current = pages[k]; go(k); return; }
    here.current = pages[k];
    if (k !== at) setAt(k);
    if (Math.abs(x.current - k * step) > 2) go(k, false);
    // Only when the pages or their size change. Turning a page looks after itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, step, busy]);
  // If asking for more brought nothing new, say so rather than wait forever.
  const [dry, setDry] = useState(false), waited = useRef(false);
  useEffect(() => { if (asked === null) { waited.current = false; return; } if (!done) waited.current = true; else if (waited.current && !busy && n <= asked && days.length <= asked) { setAsked(null); setDry(true); } }, [asked, done, busy, n, days.length]);

  const said = at < n ? `Day ${at + 1} of ${n}, ${day.title}, ${count(day.plan.stops.length, 'stop')}` : ready ? (n ? `That’s all ${n}` : 'No days fit') : 'Finding a day';
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (!WEB && front) AccessibilityInfo.announceForAccessibility(said); }, [said, front]);
  const blocked = covered || !front || !!stop || !!why || !!map;
  useEffect(() => {
    if (!WEB || blocked) return;
    const f = (e: KeyboardEvent) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], on = e.target as HTMLElement | null;
      if (!by || e.altKey || e.metaKey || e.ctrlKey || on?.closest?.('input,textarea,select,[role=radiogroup],[role=dialog]')) return;
      e.preventDefault(); go(Math.max(0, Math.min(end, at + by)));
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [blocked, go, at, end]);

  const whys = useWhy((stop?.day ?? shown[0])?.plan ?? NO_PLAN, stop ? { ...options, ...(stop.day.surprise && { surprise: true }) } : undefined, score);
  const onStop = useCallback((d: PagerDay, i: number) => setStop({ day: d as D, i }), []), onWhy = useCallback((d: PagerDay) => setWhy(d as D), []), onMap = useCallback((d: PagerDay) => setMap(d as D), []);
  const line = at < n ? (ready ? `${at + 1} of ${n}` : `${n} ready, finding more`) : ready ? (n ? `That’s all ${n}` : 'No days yet') : n ? 'Finding more days…' : 'Putting a few days together…';
  const snap = { scrollSnapAlign: 'center', scrollSnapStop: 'always' } as unknown as ViewStyle;
  return (
    <>
      <View style={{ flex: 1, minHeight: 0 }} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setBox({ w, h }); }}>
        {box.w > 0 && <ScrollView ref={list} horizontal accessibilityLabel={label} showsHorizontalScrollIndicator={false} scrollEventThrottle={16} decelerationRate="fast" snapToInterval={step} disableIntervalMomentum
          onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)} onTouchStart={() => { touching.current = true; setBusy(true); }} onTouchEnd={() => { touching.current = false; settle(); }} onTouchCancel={() => { touching.current = false; settle(); }}
          style={[{ flex: 1 }, WEB && ({ scrollSnapType: 'x mandatory', overscrollBehaviorX: 'contain', overflowAnchor: 'none' } as unknown as ViewStyle)]} contentContainerStyle={{ paddingHorizontal: pad, gap: GAP, paddingTop: 4, paddingBottom: 6, height: '100%' }}>
          {pages.map((id, i) => (
            // Keyed by position: a browser keeps following the box it snapped to, and a new day joining before the placeholder would carry the page along.
            <View key={i} {...hidden(i !== at)} style={[{ width: cardW, height: '100%' }, WEB && snap]}>
              {i < n ? <DayCard key={id} day={shown[i]} options={options} height={box.h - 10} beside={wide} big={big} map={Math.abs(i - at) <= 1} noteFor={noteFor} onStop={onStop} onWhy={onWhy} onMap={onMap} />
                : id === WAITING ? <DayWaiting />
                : <Frame><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 12, paddingHorizontal: 7, paddingVertical: 10, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
                  <T v="title" style={{ fontSize: 28 }}>{n ? 'None of these?' : 'Nothing fits those details'}</T>
                  <T color={t.c.muted}>{n ? (dry ? 'We couldn’t find any more that are different enough. Try changing something below.' : `${n === 1 ? 'This day stays' : `These ${n} stay`} here. Swipe back any time.`) : none ?? 'A longer day, a bigger budget or a wider area usually fixes it.'}</T>
                  {onMore && n > 0 && !dry && <Button title={asked !== null ? 'Finding more…' : 'Make more days'} disabled={asked !== null} onPress={() => { setAsked(n); onMore(); }} />}
                  <View>{ways.map((w, k) => <Press key={w.title} label={w.title} onPress={() => (w.go ? w.go() : onWay(k))} style={{ minHeight: 54, paddingVertical: 6, borderTopWidth: k ? 1 : 0, borderColor: t.c.line }}><Row gap={12}><w.icon size={19} color={t.c.ink} strokeWidth={2.4} /><View style={{ flex: 1 }}><T bold>{w.title}</T>{!!w.note && <Muted>{w.note}</Muted>}</View><ChevronRight size={16} color={t.c.muted} strokeWidth={2.4} /></Row></Press>)}</View>
                </ScrollView></Frame>}
            </View>
          ))}
        </ScrollView>}
      </View>
      <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 2, paddingBottom: Math.max(foot ? 4 : 12, inset.bottom) }}>
        <Row gap={10} style={{ justifyContent: 'center', minHeight: 28 }}>
          {n > 0 && pages.length <= 10 && !big && <Row gap={5}>{pages.map((id, i) => <View key={id} style={{ width: i === at ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? t.c.ink : t.dark ? '#46565F' : '#C9D3D5', opacity: i === end && i !== at ? 0.5 : 1 }} />)}</Row>}
          <T v="small" bold>{line}</T>
        </Row>
        {WEB && <View accessibilityLiveRegion="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}><T v="small">{said}</T></View>}
        <Row gap={8}>
          <IconButton icon={ChevronLeft} size={54} label="Previous day" disabled={!at} onPress={() => go(at - 1)} />
          <Button title={at < n || !ready ? 'Pick this day' : 'Back to the first'} kind={at < n || !ready ? 'main' : 'quiet'} disabled={at >= n && (!ready || !n)} label={at < n ? `Pick this day, ${day.title}` : undefined} onPress={() => (at < n ? onPick(day) : go(0))} style={{ flex: 1 }} />
          <IconButton icon={ChevronRight} size={54} label="Next day" disabled={at >= end} onPress={() => go(at + 1)} />
        </Row>
        {foot}
      </View>
      <StopSheet plan={(stop?.day ?? shown[0])?.plan ?? NO_PLAN} options={options} index={stop ? stop.i : null} onIndex={(i) => setStop((s) => s && { ...s, i })} onClose={() => setStop(null)} why={stop ? whys?.[stop.i]?.why : undefined} note={stop ? noteFor?.(place(stop.day.plan.stops[stop.i].placeId)!) : undefined} />
      <Sheet open={!!why} onClose={() => setWhy(null)} title={why?.title ?? ''}>{why && <Col gap={14}><T>{why.line}</T><DayIntro plan={why.plan} options={why.surprise ? { ...options, surprise: true } : options} />{sure && <Row gap={12} style={{ alignItems: 'flex-start' }}><ConfidenceTag c={sure} /><Muted style={{ flex: 1 }}>{sure.why}</Muted></Row>}<DayFacts plan={why.plan} /><Muted>You can change anything after you pick it.</Muted></Col>}</Sheet>
      <FullMap open={!!map} onClose={() => setMap(null)} title={map?.title ?? ''} plan={map?.plan} options={options} />
    </>
  );
}
const NO_PLAN = { stops: [], areas: [], travelTotal: 0, travelToEnd: 0, spend: 0 };
