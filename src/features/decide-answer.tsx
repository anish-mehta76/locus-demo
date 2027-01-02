import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, hoodWord } from '@/data';
import { km } from '@/logic/geo';
import { DECK, LIMITS, NO_ANSWER, offered, pricesIn, type Answer, type Outing } from '@/logic/decide';
import { useStore } from '@/store';
import type { Hood, Place } from '@/types';
import { Button, Chip, Col, Muted, Row, Section, T } from '@/ui/kit';
import { Fold } from './places-panel';
import { HoodPicker } from './shared';

const PRICES = ['Free', '$', '$$', '$$$'];
/** One tap more drops the oldest, so nobody has to undo before changing their mind. */
const pick = (list: string[], x: string, most: number) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x].slice(-most));
const sameAreas = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** What one person is after. Every question already has an answer that's fine, so it can take five seconds. */
export function AnswerForm({ outing, places, hoods, initial, busy, problem, note, go, onSave }: { outing: Outing; places: Place[]; hoods: Hood[]; initial?: Answer | null; busy?: boolean; problem?: string; note: string; go: string; onSave: (a: Answer) => void }) {
  const homeId = useStore((s) => s.homeHood), home = hoods.find((h) => h.id === homeId);
  // Around home unless they say otherwise. A dozen places from one end of a big city to the other is no use to anyone.
  const near = useMemo(() => (home ? [home, ...hoods.filter((h) => h !== home && km(h, home) <= DECK.nearKm).sort((x, y) => km(x, home) - km(y, home))].slice(0, LIMITS.areas).map((h) => h.id) : []), [home, hoods]);
  const [a, setA] = useState<Answer>(initial ?? { ...NO_ANSWER, areas: near }), [where, setWhere] = useState<'near' | 'any' | 'pick'>(!initial ? (near.length ? 'near' : 'any') : !initial.areas.length ? 'any' : sameAreas(initial.areas, near) ? 'near' : 'pick');
  const { wants, nos } = useMemo(() => offered(outing, places), [outing, places]), prices = useMemo(() => pricesIn(outing, places), [outing, places]);
  const set = (p: Partial<Answer>) => setA((x) => ({ ...x, ...p }));
  // Only levels that change anything: "$$$ or less" is the same as any when nothing here costs more.
  const levels = prices.slice(0, -1).filter((p) => p <= 3);
  return (
    <>
      {hoods.length > 1 && <Section title="Whereabouts?">
        <Row wrap>{!!home && <Chip title={`Near ${home.name}`} on={where === 'near'} onPress={() => { setWhere('near'); set({ areas: near }); }} />}<Chip title={`Pick ${hoodWord(hoods[0].cityId, 2)}`} on={where === 'pick'} onPress={() => { if (where !== 'pick') set({ areas: [] }); setWhere('pick'); }} /><Chip title={`Anywhere in ${city(hoods[0].cityId).name}`} on={where === 'any'} onPress={() => { setWhere('any'); set({ areas: [] }); }} /></Row>
        {where === 'pick' && <HoodPicker hoods={hoods} picked={a.areas} role="checkbox" limit={12} onPick={(id) => set({ areas: pick(a.areas, id, LIMITS.areas) })} />}
      </Section>}
      {!!wants.length && <Section title="What are you in the mood for?">
        <Muted>Up to three. Skip it if you’re easy.</Muted>
        <Row wrap>{wants.map((w) => <Chip key={w.id} role="checkbox" title={w.title} on={a.wants.includes(w.id)} onPress={() => set({ wants: pick(a.wants, w.id, LIMITS.wants), nos: a.nos.filter((x) => x !== w.id) })} />)}</Row>
      </Section>}
      {!!levels.length && <Section title="How much is too much?">
        <Row wrap>{levels.map((p) => <Chip key={p} title={p ? `${PRICES[p]} or less` : 'Free only'} on={a.budget === p} onPress={() => set({ budget: p })} />)}<Chip title="Any price" on={a.budget === null} onPress={() => set({ budget: null })} /></Row>
      </Section>}
      {!!nos.length && <Fold title="Anything you really don’t want?" value={a.nos.length ? `${a.nos.length} ruled out` : 'No'}>
        <Muted>These are ruled out for the whole group, without saying who asked.</Muted>
        <Row wrap>{nos.map((w) => <Chip key={w.id} role="checkbox" title={w.title} on={a.nos.includes(w.id)} onPress={() => set({ nos: pick(a.nos, w.id, LIMITS.nos), wants: a.wants.filter((x) => x !== w.id) })} />)}</Row>
      </Fold>}
      <Col gap={10}>{!!problem && <T>{problem}</T>}<Button title={busy ? 'One moment…' : go} disabled={busy} onPress={() => onSave(a)} /><View><Muted center>{note}</Muted></View></Col>
    </>
  );
}
