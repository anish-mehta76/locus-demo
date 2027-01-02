import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { scheduleOnRN } from 'react-native-worklets';
import { place } from '@/data';
import { dateName, hoursFor, HOURS, monthName, moveHour, shortClock, type Hours } from '@/logic/day-hours';
import { addMonths, daysIn, monthOf, todayIn, weekdayOf } from '@/logic/game-months';
import { gameId, runsLate, type Game } from '@/logic/games';
import { ChevronLeft, ChevronRight } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { feel, MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { useShows } from './plan-day';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** One month at a time. Days that have gone, where the city is, can't be picked. */
export function MonthCalendar({ cityId, value, month, onMonth, onPick, games = [], loading, failed, ahead = 12 }: {
  cityId: string; /** "2027-01-30" */ value?: string; /** "2027-01" */ month: string; onMonth: (month: string) => void; onPick: (date: string) => void;
  /** Home games in this month. Days with one get a dot. */ games?: Game[]; loading?: boolean; /** Leagues that didn't answer. */ failed?: number; /** Months that can be looked at from now. */ ahead?: number;
}) {
  const t = useTheme(), still = useStill(), today = todayIn(cityId), first = monthOf(today), last = addMonths(first, ahead);
  const on = useMemo(() => { const by = new Map<string, Game[]>(); games.forEach((g) => by.set(g.date, [...(by.get(g.date) ?? []), g])); return by; }, [games]);
  const lead = weekdayOf(`${month}-01`), cells = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => cells[w * 7 + d] ?? null)).filter((w) => w.some(Boolean));
  const venues = [...new Set(games.filter((g) => monthOf(g.date) === month && g.date >= today).map((g) => place(g.venue)?.name).filter(Boolean))];
  const key = venues.length ? `Home game${venues.length === 1 ? ` at ${venues[0]}` : ''}` : '';
  return (
    <Col gap={6}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="item">{monthName(month)}</T>
        <Row gap={4}>
          <IconButton icon={ChevronLeft} label="Previous month" size={44} fill="transparent" disabled={month <= first} onPress={() => onMonth(addMonths(month, -1))} />
          <IconButton icon={ChevronRight} label="Next month" size={44} fill="transparent" disabled={month >= last} onPress={() => onMonth(addMonths(month, 1))} />
        </Row>
      </Row>
      <View aria-hidden style={{ flexDirection: 'row' }}>{LETTERS.map((d, i) => <View key={i} style={{ flex: 1 }}><Muted bold center style={{ fontSize: 13 }}>{d}</Muted></View>)}</View>
      {/* Six rows of room whatever the month, so the arrows and the hours stay put. */}
      <Animated.View key={month} entering={still ? undefined : FadeIn.duration(MOTION.quick)} style={{ minHeight: 44 * 6 }} accessibilityRole="radiogroup" accessibilityLabel={monthName(month)}>
        {weeks.map((week, w) => <View key={w} style={{ flexDirection: 'row' }}>{week.map((date, i) => {
          if (!date) return <View key={i} style={{ flex: 1, height: 44 }} />;
          const picked = date === value, gone = date < today, game = gone ? undefined : on.get(date);
          return (
            <Press key={date} role="radio" selected={picked} disabled={gone} onPress={() => onPick(date)} label={[dateName(date), date === today && 'today', game?.map((g) => g.name).join(' and ')].filter(Boolean).join(', ')} style={{ flex: 1, minWidth: 0, height: 44, alignItems: 'center' }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: picked ? t.c.accent : 'transparent', borderWidth: date === today && !picked ? 1.5 : 0, borderColor: t.c.muted }}>
                <T bold={picked || date === today} color={picked ? t.c.onAccent : t.c.ink} style={{ fontSize: 15, lineHeight: 20 }}>{Number(date.slice(8))}</T>
                {!!game && <View style={{ position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: t.c.route }} />}
              </View>
            </Press>
          );
        })}</View>)}
      </Animated.View>
      <Row gap={7} style={{ minHeight: 20 }}>
        {!!key && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.route }} />}
        <Muted style={{ flexShrink: 1 }}>{[key, loading ? (key ? 'Still checking' : 'Checking for games') : failed ? 'Some games may be missing' : ''].filter(Boolean).join('. ')}</Muted>
      </Row>
    </Col>
  );
}

/** A game, concert or show on the chosen day. When the hours don't reach it, it says what adding it will change. */
export function GameLine({ game, hours, added, onAdd }: { game: Game; hours?: Hours; added?: boolean; onAdd: () => void }) {
  const t = useTheme(), next = hours && hoursFor(hours, game), moves = !added && hours && next && (next.start !== hours.start || next.end !== hours.end);
  // A game may outlast the finish they chose. That's allowed, as long as it's said.
  const late = next && runsLate(game, next);
  return (
    <Row gap={10} style={{ backgroundColor: t.c.surface, borderRadius: 18, paddingLeft: 14, paddingRight: 8, paddingVertical: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.route }} />
      <View style={{ flex: 1 }}>
        <T bold style={{ fontSize: 15, lineHeight: 20 }}>{game.name}</T>
        <Muted>{shortClock(game.start)}, {place(game.venue)?.name}{game.url ? '. From Ticketmaster' : ''}</Muted>
        {moves && <Muted>Your day becomes {shortClock(next.start)} to {shortClock(next.end)}.</Muted>}
        {late && <Muted>Ends around {shortClock(game.start + game.minutes)}, after your finish.</Muted>}
      </View>
      <Press label={`${added ? 'Take out' : 'Add'} ${game.name}`} onPress={onAdd} style={{ paddingHorizontal: 16, borderRadius: t.pill, alignItems: 'center', backgroundColor: added ? t.c.accent : t.dark ? t.c.track : t.c.card }}><T v="small" bold color={added ? t.c.onAccent : t.c.ink}>{added ? 'Added' : 'Add'}</T></Press>
    </Row>
  );
}

const KNOB = 30;
/** Drag either end, or use the buttons under it. `onChange` runs when the finger lifts, so the page isn't rebuilt on every step. */
export function HoursSlider({ start, end, onChange }: Hours & { onChange: (h: Hours) => void }) {
  const t = useTheme(), [w, setW] = useState(0), [held, setHeld] = useState<Hours | null>(null), [focus, setFocus] = useState<keyof Hours | null>(null);
  const h = held ?? { start, end }, now = useRef(h), which = useRef<keyof Hours | null>(null), done = useRef(onChange);
  useEffect(() => { now.current = held ?? { start, end }; done.current = onChange; });
  const span = Math.max(1, w - KNOB), x = (m: number) => ((m - HOURS.first) / (HOURS.last - HOURS.first)) * span, minute = (px: number) => HOURS.first + ((px - KNOB / 2) / span) * (HOURS.last - HOURS.first);
  const grab = (px: number) => { const m = minute(px); which.current = Math.abs(m - now.current.start) <= Math.abs(m - now.current.end) ? 'start' : 'end'; setHeld(now.current); };
  const drag = (px: number) => {
    if (!which.current) return;
    const next = moveHour(now.current, which.current, minute(px));
    if (next.start === now.current.start && next.end === now.current.end) return;
    now.current = next; feel('tick', false); setHeld(next);
  };
  const drop = () => { if (!which.current) return; which.current = null; if (now.current.start !== start || now.current.end !== end) done.current(now.current); setHeld(null); };
  const pan = usePanGesture({
    activeOffsetX: [-4, 4], failOffsetY: [-16, 16], maxPointers: 1,
    onActivate: (e) => { 'worklet'; scheduleOnRN(grab, e.x - e.translationX); }, onUpdate: (e) => { 'worklet'; scheduleOnRN(drag, e.x); }, onFinalize: () => { 'worklet'; scheduleOnRN(drop); },
  });
  const nudge = (k: keyof Hours, by: number) => { const from = now.current, next = moveHour(from, k, from[k] + by); if (next.start !== from.start || next.end !== from.end) { feel('tick', false); done.current(next); } };
  const knob = (k: keyof Hours) => {
    const name = k === 'start' ? 'Start time' : 'Finish time', min = k === 'start' ? HOURS.first : h.start + HOURS.least, max = k === 'start' ? h.end - HOURS.least : HOURS.last;
    const keys: Record<string, number> = { ArrowLeft: -30, ArrowDown: -30, ArrowRight: 30, ArrowUp: 30, PageDown: -60, PageUp: 60, Home: min - h[k], End: max - h[k] };
    const web = Platform.OS === 'web' ? { tabIndex: 0, onFocus: (e: { target: unknown }) => setFocus((e.target as HTMLElement).matches(':focus-visible') ? k : null), onBlur: () => setFocus(null), onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key in keys) { e.preventDefault(); nudge(k, keys[e.key]); } } } : {};
    return (
      <View key={k} {...(web as object)} accessible role="slider" accessibilityRole="adjustable" aria-label={name} aria-valuemin={min} aria-valuemax={max} aria-valuenow={h[k]} aria-valuetext={shortClock(h[k])}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => nudge(k, e.nativeEvent.actionName === 'increment' ? 30 : -30)}
        style={[{ position: 'absolute', left: x(h[k]), top: (48 - KNOB) / 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: t.c.bg, borderWidth: 2.5, borderColor: t.c.ink }, Platform.OS === 'web' && ({ outlineStyle: 'solid', outlineWidth: focus === k ? 3 : 0, outlineColor: t.c.accent, outlineOffset: 2 } as object)]} />
    );
  };
  const buttons = (k: keyof Hours, name: string) => {
    const b = (sign: string, word: string, by: number) => <Press label={`${name} 30 minutes ${word}`} disabled={moveHour(h, k, h[k] + by)[k] === h[k]} onPress={() => nudge(k, by)} style={{ width: 44, alignItems: 'center', borderRadius: t.pill, backgroundColor: t.c.surface }}><T v="heading" style={{ lineHeight: 26 }}>{sign}</T></Press>;
    return <Row gap={2}>{b('−', 'earlier', -30)}<View accessibilityLiveRegion="polite" style={{ minWidth: 62 }}><T v="small" bold center>{shortClock(h[k])}</T></View>{b('+', 'later', 30)}</Row>;
  };
  return (
    <Col gap={2}>
      <GestureDetector gesture={pan}>
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ height: 48, justifyContent: 'center' }, Platform.OS === 'web' && ({ cursor: 'grab', userSelect: 'none' } as object)]}>
          <View style={{ height: 8, marginHorizontal: KNOB / 2, borderRadius: 4, backgroundColor: t.c.track }} />
          {w > 0 && <>
            <View style={{ position: 'absolute', left: x(h.start) + KNOB / 2, width: x(h.end) - x(h.start), height: 8, backgroundColor: t.c.accent }} />
            {knob('start')}{knob('end')}
          </>}
        </View>
      </GestureDetector>
      <Row wrap gap={4} style={{ justifyContent: 'space-between' }}>{buttons('start', 'Start')}{buttons('end', 'Finish')}</Row>
    </Col>
  );
}

/** Concerts and shows on the chosen day, a few at a time, best known first. Ones in the day already always show. */
function ShowLines({ cityId, day, hours, added, onPress }: { cityId: string; day: string; hours: Hours; added: string[]; onPress: (g: Game, on: boolean) => void }) {
  const got = useShows(cityId, day), [most, setMost] = useState(3);
  const all = useMemo(() => [...(got?.shows ?? [])].sort((a, b) => (place(b.venue)?.fame ?? 0) - (place(a.venue)?.fame ?? 0)), [got]), list = all.filter((g, i) => i < most || added.includes(gameId(g)));
  if (!got || (!all.length && !got.failed)) return null;
  return (
    <>
      {list.map((g) => { const on = added.includes(gameId(g)); return <GameLine key={gameId(g)} game={g} hours={hours} added={on} onAdd={() => onPress(g, on)} />; })}
      {all.length > list.length && <Button kind="plain" title={`More concerts and shows (${all.length - list.length})`} onPress={() => setMost(most + 8)} />}
      {got.failed && <Muted>Concerts and shows didn’t load.</Muted>}
    </>
  );
}

export type When = Hours & { date: string; weekday: number };
/** The day, the games on it and its hours. Put it in a Sheet on a phone, or beside the plan. */
export function WhenPicker({ cityId, date, start, end, onChange, month, onMonth, games = [], loading, failed, added = [], onGame }: Hours & {
  cityId: string; /** Today in that city when left out. */ date?: string; onChange: (w: When) => void;
  /** The month showing, kept by the page so it can load that month's games. */ month: string; onMonth: (month: string) => void;
  games?: Game[]; loading?: boolean; failed?: number;
  /** `gameId`s already in the day. */ added?: string[]; /** Add a game, or take it out. If the hours have to change for it, `onChange` runs first. Leave it out to list no games. */ onGame?: (g: Game, add: boolean) => void;
}) {
  const day = date ?? todayIn(cityId), h = { start, end }, theirs = games.filter((g) => g.date === day);
  const send = (x: Partial<When>) => { const d = x.date ?? day; onChange({ start, end, ...x, date: d, weekday: weekdayOf(d) }); };
  const press = (g: Game, on: boolean) => { const next = hoursFor(h, g); if (!on && (next.start !== start || next.end !== end)) send(next); onGame?.(g, !on); };
  return (
    <GestureHandlerRootView style={{ flexGrow: 0, flexShrink: 0, flexBasis: 'auto', gap: 14 }}>
      <MonthCalendar cityId={cityId} value={day} month={month} onMonth={onMonth} onPick={(d) => send({ date: d })} games={games} loading={loading} failed={failed} />
      {!!onGame && theirs.map((g) => { const on = added.includes(gameId(g)); return <GameLine key={gameId(g)} game={g} hours={h} added={on} onAdd={() => press(g, on)} />; })}
      {!!onGame && <ShowLines key={day} cityId={cityId} day={day} hours={h} added={added} onPress={press} />}
      <HoursSlider start={start} end={end} onChange={send} />
    </GestureHandlerRootView>
  );
}
