import { View } from 'react-native';
import { hood, place } from '@/data';
import { clock, type Plan } from '@/logic/itinerary';
import type { Place } from '@/types';
import { Art } from '@/ui/art';
import { Button, Col, Muted, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { TagPill } from './shared';

export const span = (n: number) => `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ''}${n % 60 || n < 60 ? `${n % 60} min` : ''}`.trim();
/** A whole day at a glance, to compare with the others beside it. */
export function PlanCard({ title, line, plan, action, onPress, head, noteFor }: { title: string; line: string; plan: Plan; action: string; onPress: () => void; head?: React.ReactNode; noteFor?: (p: Place) => string | undefined }) {
  const t = useTheme(), stops = plan.stops.flatMap((s) => { const p = place(s.placeId); return p ? [{ s, p }] : []; });
  return (
    <Col gap={16} style={{ backgroundColor: t.c.card, borderWidth: 1, borderColor: t.c.line, borderRadius: t.radius, padding: 18, flexGrow: 1 }}>
      <Row gap={12}>{head}<View style={{ flex: 1, gap: 2 }}><T v="heading">{title}</T><Muted>{line}</Muted></View></Row>
      <View style={{ flexDirection: 'row', height: 70, borderRadius: 18, overflow: 'hidden', gap: 2 }}>{stops.slice(0, 6).map(({ p }) => <View key={p.id} style={{ flex: 1, overflow: 'hidden' }}><Art category={p.category} kind={p.kind} seed={p.id} height={70} /></View>)}</View>
      <Col gap={10}>{stops.map(({ s, p }) => { const note = noteFor?.(p); return (
        <Row key={p.id} gap={10} style={{ alignItems: 'flex-start' }}><Muted style={{ width: 66, lineHeight: 22 }}>{clock(s.arrive)}</Muted><View style={{ flex: 1, gap: 3 }}><T bold lines={1} style={{ lineHeight: 22 }}>{p.name}</T><Row gap={8}><TagPill place={p} /><Muted lines={1} style={{ flexShrink: 1 }}>{note ?? hood(p.hoodId).name}</Muted></Row></View></Row>); })}</Col>
      <Muted>{plan.areas.length === 1 ? `All in ${hood(plan.areas[0]).name}` : plan.areas.map((a) => hood(a).name).join(', ')}. {span(plan.travelTotal)} of travel, about ${plan.spend} each.</Muted>
      <Button title={action} onPress={onPress} style={{ marginTop: 'auto' }} />
    </Col>
  );
}
