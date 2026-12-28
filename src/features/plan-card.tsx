import { View } from 'react-native';
import { routeParts } from '@/logic/walks';
import { hood, place } from '@/data';
import { clock, type Plan } from '@/logic/itinerary';
import type { Place } from '@/types';
import { useMemo, useState } from 'react';
import { CityMap, type Pin } from '@/ui/city-map';
import { Button, Col, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { TagPill } from './shared';

export const span = (n: number) => `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ''}${n % 60 || n < 60 ? `${n % 60} min` : ''}`.trim();
/** A whole day at a glance, to compare with the others beside it. */
export function PlanCard({ title, line, plan, action, onPress, head, noteFor }: { title: string; line: string; plan: Plan; action: string; onPress: () => void; head?: React.ReactNode; noteFor?: (p: Place) => string | undefined }) {
  const t = useTheme(), [active, select] = useState(plan.stops[0]?.placeId);
  return (
    <Col gap={16} style={{ backgroundColor: t.c.card, borderWidth: 1, borderColor: t.c.line, borderRadius: t.radius, padding: 18, flexGrow: 1 }}>
      <Row gap={12}>{head}<View style={{ flex: 1, gap: 2 }}><T v="heading">{title}</T><Muted>{line}</Muted></View></Row>
      <PlanMap plan={plan} active={active} select={select} height={270} />
      <StopIndex plan={plan} active={active} select={select} noteFor={noteFor} />
      <Muted>{plan.areas.length === 1 ? `All in ${hood(plan.areas[0]).name}` : plan.areas.map((a) => hood(a).name).join(', ')}. {span(plan.travelTotal)} of travel, about ${plan.spend} each.</Muted>
      <Button title={action} onPress={onPress} style={{ marginTop: 'auto' }} />
    </Col>
  );
}

type Selection = { plan: Plan; active: string; select: (id: string) => void };
const names = { back: 'Back to your day', pile: 'Your day' };

export function PlanMap({ plan, active, select, height }: Selection & { height: number }) {
  const t = useTheme();
  const stops = useMemo(() => plan.stops.map(s => place(s.placeId)), [plan]);
  const route = useMemo(() => stops.every((p): p is Place => !!p) ? routeParts(stops, plan.stops) : [], [stops, plan]);
  const paths = useMemo(() => route.flatMap(p => p.path ? [p.path] : []), [route]);
  const fit = useMemo(() => [...route, ...paths.flat()], [route, paths]);
  if (!route.length || route.length !== stops.length) return null;
  const index = Math.max(0, route.findIndex(p => p.id === active)), current = route[index];
  const pins: Pin[] = route.map((p, i) => ({
    id: p.id, lat: p.lat, lng: p.lng, label: String(i + 1),
    name: `Stop ${i + 1}, ${p.name}`, tone: i === index ? 'hot' : 'soft',
  }));
  return <Col gap={6}>
    <CityMap cityId={current.cityId} fit={fit} fill={h => plan.areas.includes(h.id) ? t.c.accentSoft : t.c.land}
      pins={pins} route={route} active={current.id} height={height} onPin={select} names={names} />
    <Row gap={8}>
      <T bold lines={1} style={{ flex: 1 }}>{index + 1}. {current.name}</T>
      <Muted>{clock(plan.stops[index].arrive)}</Muted>
    </Row>
  </Col>;
}

export function StopIndex({ plan, active, select, noteFor }: Selection & { noteFor?: (p: Place) => string | undefined }) {
  const t = useTheme();
  return <Col gap={4}>
    {plan.stops.map((s, i) => {
      const p = place(s.placeId);
      if (!p) return null;
      const on = active === p.id;
      return <Press key={p.id} label={`Locate stop ${i + 1}, ${p.name}`} selected={on} onPress={() => select(p.id)}
        style={{ padding: 8, borderRadius: 14, backgroundColor: on ? t.c.accentSoft : 'transparent' }}>
        <Row gap={8}>
          <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}>
            <T bold color={on ? t.c.onAccent : t.c.ink}>{i + 1}</T>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            {i > 0 && <T v="small" color={t.c.muted}>{s.resume ? 'Along the walk' : `${s.travelFromPrev} min to get here`}</T>}
            <T bold>{p.name}</T>
            {s.resume && <T v="small" bold>Continue the walk for {s.resume.remaining} min after this stop</T>}
            <Row gap={6} wrap><TagPill place={p} /><Muted>{noteFor?.(p) ?? hood(p.hoodId).name}</Muted></Row>
          </View>
          <Muted>{clock(s.arrive)}</Muted>
        </Row>
      </Press>;
    })}
  </Col>;
}
