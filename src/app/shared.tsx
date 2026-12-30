import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { BRAND } from '@/config/brand';
import { CITIES, city, loadMoved, place, useCity } from '@/data';
import { HoursPill } from '@/features/hours';
import { PlanMap, StopIndex } from '@/features/plan-card';
import { Loading } from '@/features/shared';
import { DAY_NAMES } from '@/logic/hours';
import { clock, type Plan } from '@/logic/itinerary';
import { decodePlan, rebuild, type Shared } from '@/logic/share';
import { useStore, type Trip } from '@/store';
import { Button, Col, Muted, Page, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const known = (id: string) => CITIES.some((c) => c.id === id);
/** A plan someone sent. It's all in the address, after the #. */
export default function SharedPage() {
  const params = useLocalSearchParams<{ '#'?: string }>();
  // The first thing in the address stands: moving on through the app mustn't swap the plan out from under this page.
  const [text] = useState(() => params['#'] ?? (Platform.OS === 'web' ? (globalThis as { location?: { hash: string } }).location?.hash.replace(/^#(plan=)?/, '') : '') ?? '');
  const shared = useMemo(() => decodePlan(text, known), [text]);
  if (!shared) return <Page><T v="title">This link doesn’t work</T><T>Part of it may be missing. Ask whoever sent it to copy it again.</T><Button title={`Open ${BRAND.name}`} onPress={() => router.replace('/')} /></Page>;
  return <Load shared={shared} />;
}
function Load({ shared }: { shared: Shared }) {
  const c = city(shared.cityId), { data, failed, retry } = useCity(c.id), [moved, setMoved] = useState<Record<string, string> | null>(null);
  const gone = !!data && shared.stops.some((s) => !place(s.id));
  // A map update can give a place a new id. Look there before saying it's gone.
  useEffect(() => { let on = true; if (gone) loadMoved().then((m) => { if (on) setMoved(m.places); }, () => { if (on) setMoved({}); }); return () => { on = false; }; }, [gone]);
  const got = useMemo(() => (data && (!gone || moved) ? rebuild(shared, (id) => place(id) ?? (moved && Object.hasOwn(moved, id) ? place(moved[id]) : undefined)) : null), [data, gone, moved, shared]);
  if (!got) return <Page><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  if (!got.plan) return <Page><T v="title">{shared.title}</T><T>None of these places are on our map any more, so there’s nothing left of this day to show.</T><Button title="Plan a new one" onPress={() => router.replace('/plan')} /></Page>;
  return <Day shared={shared} plan={got.plan} missing={got.missing} />;
}
function Day({ shared: s, plan, missing }: { shared: Shared; plan: Plan; missing: number }) {
  const t = useTheme(), { wide } = useLayout(), c = city(s.cityId), save = useStore((x) => x.saveTrip), [active, select] = useState(plan.stops[0].placeId), stop = plan.stops.find((x) => x.placeId === active) ?? plan.stops[0], on = place(stop.placeId)!;
  const keep = () => {
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: s.title, cityId: s.cityId, hoodIds: plan.areas, mode: 'mix', options: s.options, swipes: {}, must: [], later: [], plan, ...(missing > 0 && { own: true }), ...(s.by && { sharedBy: s.by }) };
    save(trip);
    router.replace({ pathname: '/trip/[id]', params: { id: trip.id } });
  };
  const map = <PlanMap plan={plan} active={active} select={select} height={wide ? 520 : 300} streets travel={s.options.travel} />;
  return (
    <Page max={wide ? 1080 : 720} footer={<Button title="Save a copy" onPress={keep} />}>
      <Col gap={4}><Muted>{s.by ? `The sender signed this “${s.by}”` : 'Someone shared a day with you'}</Muted><T v="title">{s.title}</T><Muted>{c.name}. {DAY_NAMES[s.options.weekday]}, {clock(s.options.start)} to {clock(s.options.end)}. {plan.stops.length} {plan.stops.length === 1 ? 'stop' : 'stops'}, about ${plan.spend} each.</Muted></Col>
      {missing > 0 && <View style={{ backgroundColor: t.c.fine, borderRadius: t.radius, padding: 16 }}><T color={t.c.onFine}>{missing === 1 ? 'One place in this day is' : `${missing} places in this day are`} no longer on our map. We left {missing === 1 ? 'it' : 'them'} out and worked out the times again.</T></View>}
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 20 }}>
        <View style={{ flex: wide ? 1.2 : undefined }}>{map}</View>
        <Col gap={14} style={{ flex: wide ? 1 : undefined }}>
          <Section title="The day"><StopIndex plan={plan} active={active} select={select} /></Section>
          <Row wrap gap={8}><Muted>{on.name} at {clock(stop.arrive)}:</Muted><HoursPill place={on} at={{ weekday: s.options.weekday, minutes: stop.arrive }} /></Row>
        </Col>
      </View>
      <Muted>Save a copy to change stops, get directions and keep it on this device. Times and travel are estimates{c.id === 'shanghai' ? ', and these places are made up' : ''}. Check hours before you go.</Muted>
      <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`What’s ${BRAND.name}?`} onPress={() => router.replace('/')} /></View>
    </Page>
  );
}
