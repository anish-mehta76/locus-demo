import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { hoodWord } from '@/data';
import { LIMITS, NO_ANSWER, offered, pricesIn, type Answer, type Outing } from '@/logic/decide';
import type { Hood, Place } from '@/types';
import { Button, Chip, Col, Muted, Row, Section, T } from '@/ui/kit';
import { Fold } from './places-panel';
import { HoodPicker } from './shared';

const PRICES = ['Free', '$', '$$', '$$$'];
/** One tap more drops the oldest, so nobody has to undo before changing their mind. */
const pick = (list: string[], x: string, most: number) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x].slice(-most));
/** What one person is after. Every question already has an answer that's fine, so it can take five seconds. */
export function AnswerForm({ outing, places, hoods, initial, busy, problem, note, go, onSave }: { outing: Outing; places: Place[]; hoods: Hood[]; initial?: Answer | null; busy?: boolean; problem?: string; note: string; go: string; onSave: (a: Answer) => void }) {
  const [a, setA] = useState<Answer>(initial ?? NO_ANSWER), [where, setWhere] = useState(!!initial?.areas.length);
  const { wants, nos } = useMemo(() => offered(outing, places), [outing, places]), prices = useMemo(() => pricesIn(outing, places), [outing, places]);
  const set = (p: Partial<Answer>) => setA((x) => ({ ...x, ...p }));
  // Only levels that change anything: "$$$ or less" is the same as any when nothing here costs more.
  const levels = prices.slice(0, -1).filter((p) => p <= 3);
  return (
    <>
      {!!wants.length && <Section title="What are you in the mood for?">
        <Muted>Up to three. Skip it if you’re easy.</Muted>
        <Row wrap>{wants.map((w) => <Chip key={w.id} role="checkbox" title={w.title} on={a.wants.includes(w.id)} onPress={() => set({ wants: pick(a.wants, w.id, LIMITS.wants), nos: a.nos.filter((x) => x !== w.id) })} />)}</Row>
      </Section>}
      {!!levels.length && <Section title="How much is too much?">
        <Row wrap>{levels.map((p) => <Chip key={p} title={p ? `${PRICES[p]} or less` : 'Free only'} on={a.budget === p} onPress={() => set({ budget: p })} />)}<Chip title="Any price" on={a.budget === null} onPress={() => set({ budget: null })} /></Row>
      </Section>}
      {hoods.length > 1 && <Section title="Whereabouts?">
        <Row wrap><Chip title="Anywhere" on={!where} onPress={() => { setWhere(false); set({ areas: [] }); }} /><Chip title={`Pick ${hoodWord(hoods[0].cityId, 2)}`} on={where} onPress={() => setWhere(true)} /></Row>
        {where && <HoodPicker hoods={hoods} picked={a.areas} role="checkbox" limit={12} onPick={(id) => set({ areas: pick(a.areas, id, LIMITS.areas) })} />}
      </Section>}
      {!!nos.length && <Fold title="Anything you really don’t want?" value={a.nos.length ? `${a.nos.length} ruled out` : 'No'}>
        <Muted>These are ruled out for the whole group, without saying who asked.</Muted>
        <Row wrap>{nos.map((w) => <Chip key={w.id} role="checkbox" title={w.title} on={a.nos.includes(w.id)} onPress={() => set({ nos: pick(a.nos, w.id, LIMITS.nos), wants: a.wants.filter((x) => x !== w.id) })} />)}</Row>
      </Fold>}
      <Col gap={10}>{!!problem && <T>{problem}</T>}<Button title={busy ? 'One moment…' : go} disabled={busy} onPress={() => onSave(a)} /><View><Muted center>{note}</Muted></View></Col>
    </>
  );
}
