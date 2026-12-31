import type { ReactNode } from 'react';
import { COMPANY } from '@/config/company';
import { clock, type DayOptions } from '@/logic/itinerary';
import { Chip, Col, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import type { Company } from '@/types';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const BUDGET = { low: 'About $60', medium: 'About $160', high: 'About $320' } as const, TRAVEL = { walk: 'Walk', transit: 'Transit', car: 'Car' } as const;
export const SCOPE = {
  one: { title: 'One neighborhood', town: 'One town', line: 'Stay put and get to know it, mostly on foot.' },
  near: { title: 'A few close together', town: 'A few towns close together', line: 'Up to three neighbors, with short hops between.' },
  city: { title: 'See the whole city', town: 'See the whole area', line: 'Stops from all over, without long rides between. Best for a first visit.' },
} as const;

/** Who the day is for. Tapping the picked one again clears it. */
export function CompanyPicker({ value, onChange }: { value?: Company; onChange: (c: Company | undefined) => void }) {
  return (
    <Col gap={8}>
      <T v="item">Who’s it for?</T>
      <Row wrap>{(Object.keys(COMPANY) as Company[]).map((c) => <Chip key={c} title={COMPANY[c].title} on={value === c} onPress={() => onChange(value === c ? undefined : c)} />)}</Row>
      <Muted>{value ? COMPANY[value].line : 'Optional. It changes what we pick and how full the day is.'}</Muted>
    </Col>
  );
}

export function Stepper({ label, text, less, more, onLess, onMore }: { label: string; text: string; less?: boolean; more?: boolean; onLess: () => void; onMore: () => void }) {
  const t = useTheme(), b = (sign: string, name: string, off: boolean | undefined, f: () => void) => <Press label={`${label} ${name}`} disabled={off} onPress={f} style={{ alignItems: 'center', backgroundColor: t.c.surface, borderRadius: t.pill }}><T v="heading">{sign}</T></Press>;
  return <Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{label}</T><Row gap={6}>{b('−', 'less', less, onLess)}<T bold center style={{ width: 84 }}>{text}</T>{b('+', 'more', more, onMore)}</Row></Row>;
}
/** Everything about a day that can be set, in one place, before planning it or after. */
export function DayDetails({ o, onChange, children, company = true }: { o: DayOptions; onChange: (o: DayOptions) => void; children?: ReactNode; /** Off when the page already asks who it's for. */ company?: boolean }) {
  const set = (p: Partial<DayOptions>) => onChange({ ...o, ...p });
  return (
    <Col gap={20}>
      {company && <CompanyPicker value={o.company} onChange={(c) => set({ company: c })} />}
      <Col gap={8}><T v="item">Day</T><Row gap={4}>{DAYS.map((d, i) => <Chip fit key={d} title={d} on={o.weekday === i} onPress={() => set({ weekday: i, date: undefined })} />)}</Row></Col>
      <Stepper label="Start" text={clock(o.start)} less={o.start <= 420} more={o.start + 30 > o.end - 180} onLess={() => set({ start: o.start - 30 })} onMore={() => set({ start: o.start + 30 })} />
      <Stepper label="Finish" text={clock(o.end)} less={o.end - 30 < o.start + 180} more={o.end >= 1410} onLess={() => set({ end: o.end - 30 })} onMore={() => set({ end: o.end + 30 })} />
      <Col gap={8}><T v="item">Budget per person</T><Row wrap>{(Object.keys(BUDGET) as (keyof typeof BUDGET)[]).map((id) => <Chip key={id} title={BUDGET[id]} on={o.budget === id} onPress={() => set({ budget: id })} />)}</Row></Col>
      <Col gap={8}><T v="item">Getting around</T><Row wrap>{(Object.keys(TRAVEL) as (keyof typeof TRAVEL)[]).map((id) => <Chip key={id} title={TRAVEL[id]} on={o.travel === id} onPress={() => set({ travel: id })} />)}</Row></Col>
      {children}
    </Col>
  );
}
