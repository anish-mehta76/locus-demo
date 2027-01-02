import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useStill, useTextSize } from '@/ui/look';
import { cityData, hoodsOf, isArea } from '@/data';
import { monthOf, useMonthGames } from '@/logic/game-months';
import { gameId, type Game } from '@/logic/games';
import type { DayOptions, Scope } from '@/logic/itinerary';
import type { Bit, WordKey } from '@/logic/plan-words';
import type { Mode } from '@/types';
import { ChevronRight, type LucideIcon } from '@/ui/icons';
import { Button, Chip, Col, Muted, Press, Row, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { BUDGET, SCOPE, TRAVEL } from './day-details';
import { HoodPicker } from './shared';
import { WhenPicker, type When } from './when-picker';

/** The size of the sentence, shared with the title that turns into it. */
export const SAY = { size: 29, line: 46 };
/** Large text still grows, but not so far that one phrase fills the page. */
const MOST = 1.2;

/** The day as a sentence. Green was chosen, pale green is kept from last time, and underlined is our guess. */
export function Sentence({ bits, onWord }: { bits: Bit[]; onWord: (k: WordKey) => void }) {
  const t = useTheme(), still = useStill(), by = Math.min(useTextSize(), MOST), type = { fontFamily: t.font.head, fontSize: SAY.size * by, lineHeight: SAY.line * by, letterSpacing: t.headTracking };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7 }}>
      {bits.map((b, i) => {
        const { key, tail = '' } = b;
        if (!key) return <Text key={`${b.say}>${bits[i + 1]?.key}`} maxFontSizeMultiplier={MOST} style={[type, { color: b.say === 'A day' ? t.c.ink : t.c.muted }]}>{b.say}{tail}</Text>;
        const filled = b.tone !== 'guess';
        return (
          <Animated.View key={`${key}${b.say}`} entering={still ? undefined : FadeInDown.duration(MOTION.slow)} style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%' }}>
            <Press label={`${b.say}. Change.`} onPress={() => onWord(key)} style={{ flexShrink: 1, minWidth: 0, minHeight: 46 }}>
              <View style={{ borderRadius: 11, paddingHorizontal: filled ? 8 : 0, backgroundColor: b.tone === 'set' ? t.c.accent : b.tone === 'kept' ? t.c.accentSoft : 'transparent' }}>
                <Text maxFontSizeMultiplier={MOST} style={[type, { lineHeight: 38 * by, color: b.tone === 'set' ? t.c.onAccent : t.c.ink }, !filled && { textDecorationLine: 'underline', textDecorationColor: t.c.muted }]}>{b.say}</Text>
              </View>
            </Press>
            {!!tail && <Text maxFontSizeMultiplier={MOST} style={[type, { color: t.c.muted }]}>{tail}</Text>}
          </Animated.View>
        );
      })}
    </View>
  );
}

const STEPS = [['say', 'The sentence'], ['map', 'The map'], ['day', 'The full day']] as const;
/** 1, 2, 3: where this is, and a way to any of them. */
export function Marks({ at, go }: { at: 'say' | 'map' | 'day'; go: (s: 'say' | 'map' | 'day') => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Steps" style={{ flexDirection: 'row', justifyContent: 'center', height: 44 }}>
      {STEPS.map(([id, name], i) => { const on = id === at; return (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          {i > 0 && <View style={{ width: 14, height: 2, marginHorizontal: -7, backgroundColor: t.dark ? '#46565F' : '#C9D3D5' }} />}
          <Press role="tab" label={`${i + 1}. ${name}`} selected={on} onPress={() => go(id)} style={{ width: 46, alignItems: 'center' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.ink : 'transparent' }}><Text allowFontScaling={false} style={{ fontFamily: t.font.bold, fontSize: 12, lineHeight: 16, color: on ? t.c.bg : t.c.muted }}>{i + 1}</Text></View>
          </Press>
        </View>); })}
    </View>
  );
}
/** One thing to open, with what it's set to underneath. */
export function Choice({ icon: Icon, title, line, onPress, first }: { icon: LucideIcon; title: string; line?: string; onPress: () => void; first?: boolean }) {
  const t = useTheme();
  return <Press label={line ? `${title}. ${line}` : title} onPress={onPress} style={{ minHeight: 54, paddingVertical: 6, borderTopWidth: first ? 0 : 1, borderColor: t.c.line }}><Row gap={12}><Icon size={19} color={t.c.ink} strokeWidth={2.4} /><View style={{ flex: 1 }}><T bold>{title}</T>{!!line && <Muted lines={2}>{line}</Muted>}</View><ChevronRight size={16} color={t.c.muted} strokeWidth={2.4} /></Row></Press>;
}
/** The calendar with its own games, which are only asked for while it's open. */
export function WhenBox({ cityId, o, date, added, onChange, onGame }: { cityId: string; o: DayOptions; date: string; added: Game[]; onChange: (w: When) => void; onGame: (g: Game, add: boolean) => void }) {
  const [month, setMonth] = useState(monthOf(date)), { games, loading, failed } = useMonthGames(cityId, month, !!cityData(cityId));
  return <WhenPicker cityId={cityId} date={date} start={o.start} end={o.end} onChange={onChange} month={month} onMonth={setMonth} games={games} loading={loading} failed={failed} added={added.map(gameId)} onGame={onGame} />;
}
type Pick = { o: DayOptions; set: (p: Partial<DayOptions>) => void };
export const BudgetPick = ({ o, set }: Pick) => <Row wrap>{(Object.keys(BUDGET) as (keyof typeof BUDGET)[]).map((id) => <Chip key={id} title={BUDGET[id]} on={o.budget === id} onPress={() => set({ budget: id })} />)}</Row>;
export const TravelPick = ({ o, set }: Pick) => <Row wrap>{(Object.keys(TRAVEL) as (keyof typeof TRAVEL)[]).map((id) => <Chip key={id} title={TRAVEL[id]} on={o.travel === id} onPress={() => set({ travel: id })} />)}</Row>;

/** How much of the city to see, and which parts. */
export function ScopePick({ cityId, name, scope = 'near', areas, onScope, onAreas, fixed }: { cityId: string; name: string; scope?: Scope; areas: string[] | null; onScope: (s: Scope) => void; onAreas: (a: string[] | null) => void; /** A must-see already says which neighborhood. */ fixed?: boolean }) {
  const t = useTheme(), hoods = hoodsOf(cityId), area = isArea(cityId), one = scope === 'one';
  return (
    <Col gap={20}>
      <Col gap={8}>{(Object.keys(SCOPE) as Scope[]).filter((k) => k !== 'city' || hoods.length > 3).map((k) => { const on = scope === k, title = area ? SCOPE[k].town : SCOPE[k].title; return (
        <Press key={k} role="radio" selected={on} label={title} onPress={() => onScope(k)} style={{ borderRadius: t.radius, paddingHorizontal: 18, paddingVertical: 13, backgroundColor: on ? t.c.accent : t.c.surface }}>
          <T v="item" color={on ? t.c.onAccent : t.c.ink}>{title}</T><T v="small" color={on ? t.c.onAccent : t.c.muted}>{SCOPE[k].line}</T>
        </Press>); })}</Col>
      {scope !== 'city' && !(one && fixed) && <Col gap={8}>
        <Row style={{ justifyContent: 'space-between' }}><T v="item">{one ? `Which ${area ? 'town' : 'neighborhood'}?` : 'Only these areas'}</T>{!!areas?.length && <Button kind="plain" title="Clear" onPress={() => onAreas(null)} />}</Row>
        <HoodPicker hoods={hoods} role={one ? 'radio' : 'checkbox'} picked={areas ?? []} onPick={(id) => onAreas(areas?.includes(id) ? areas.filter((x) => x !== id) : one ? [id] : [...(areas ?? []), id])} />
        <Muted>{one ? 'Not sure? Leave it empty and we’ll suggest a few, each with its own day.' : `Leave this empty and we’ll use all of ${name}.`}</Muted>
      </Col>}
    </Col>
  );
}
export const MODES: { id: Mode; title: string; line: string }[] = [
  { id: 'mix', title: 'A mix', line: 'What you like, checked by people who live there.' },
  { id: 'taste', title: 'My taste', line: 'More of what you love at home.' },
  { id: 'local', title: 'Local picks', line: 'Forget me. What do locals rate highest?' },
];
/** Whose idea of fun the day goes by. */
export function TastePick({ mode, setMode, children }: { mode: Mode; setMode: (m: Mode) => void; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View>
      {MODES.map((m) => <Press key={m.id} role="radio" selected={mode === m.id} label={m.title} onPress={() => setMode(m.id)} style={{ paddingVertical: 10 }}><Row gap={14}><View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: mode === m.id ? 7 : 2, borderColor: mode === m.id ? t.c.ink : t.c.muted, backgroundColor: mode === m.id ? t.c.accent : 'transparent' }} /><View style={{ flex: 1 }}><T v="item">{m.title}</T><Muted>{m.line}</Muted></View></Row></Press>)}
      <Col gap={8} style={{ marginTop: 8, alignItems: 'flex-start' }}>{children}</Col>
    </View>
  );
}
