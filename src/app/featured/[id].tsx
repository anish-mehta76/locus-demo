import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ListArt, tally, useBeen, useFeatured } from '@/features/feed-lists';
import { Loading, PlaceRow } from '@/features/shared';
import { beenOn } from '@/logic/featured';
import { useStore } from '@/store';
import type { Place } from '@/types';
import { Check, Heart } from '@/ui/icons';
import { Bar, Button, Chip, Col, Muted, Page, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** One of the lists made from the map, with what they've been to ticked off. */
export default function FeaturedList() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme(), { lists, ready, failed, retry } = useFeatured(), been = useBeen(), [todo, setTodo] = useState(false), l = lists.find((x) => x.key === id);
  if (!ready) return <Page back><Loading name="this list" failed={failed} retry={retry} /></Page>;
  if (!l) return <Page back><T v="title">That list isn’t here</T><T>These follow your home neighborhood, so they change if you move.</T><View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="See all lists" onPress={() => router.replace('/featured')} /></View></Page>;
  const n = beenOn(l, been), rows = l.places.filter((p) => !todo || !been.has(p.id));
  return (
    <Page back>
      <Col gap={16}>
        <View style={{ borderRadius: t.radius, overflow: 'hidden' }}><ListArt l={l} height={196} /></View>
        <Col gap={4}><T v="title">{l.title}</T><Muted>{l.line}</Muted></Col>
        <Col gap={8}><T bold>{n === l.places.length ? 'You’ve been to all of them' : tally(l, been)}</T><Bar value={n / l.places.length} /></Col>
        {n > 0 && n < l.places.length && <Row wrap><Chip role="checkbox" title="Only ones I haven’t been to" on={todo} onPress={() => setTodo(!todo)} /></Row>}
      </Col>
      <View>{rows.map((p) => <PlaceRow key={p.id} place={p} right={been.has(p.id) ? <Been name={p.name} /> : <Save p={p} />} />)}</View>
    </Page>
  );
}
function Been({ name }: { name: string }) {
  const t = useTheme();
  return <View accessible accessibilityLabel={`You’ve been to ${name}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.accent }}><Check size={18} color={t.c.onAccent} strokeWidth={3} /></View></View>;
}
function Save({ p }: { p: Place }) {
  const t = useTheme(), on = useStore((s) => s.wants.includes(p.id)), toggle = useStore((s) => s.toggleWant);
  return <Press role="checkbox" selected={on} label={`Want to go to ${p.name}`} onPress={() => toggle(p.id)} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', backgroundColor: t.c.surface }}><Heart size={19} color={on ? t.c.route : t.c.ink} fill={on ? t.c.route : 'none'} strokeWidth={2.2} /></Press>;
}
