import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { city, hood, placesIn, useCity } from '@/data';
import { Loading, openPlace, RankedList, SampleNote, StatusBadge, useRatedPins, ViewSwitcher } from '@/features/shared';
import { Tips } from '@/features/tips';
import { useStatus } from '@/store';
import { CityMap } from '@/ui/city-map';
import { Bar, Button, Col, Muted, Page, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

export default function HoodPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), cityId = id.split(':')[0], { data, failed, retry } = useCity(cityId);
  if (!data) return <Page back><Loading name={city(cityId).name} failed={failed} retry={retry} /></Page>;
  if (!data.hoods.some((h) => h.id === id)) return <Page back><T v="title">We don’t know that one</T><Button title={`See ${data.city.name}`} onPress={() => router.replace({ pathname: '/city/[id]', params: { id: cityId } })} /></Page>;
  return <Loaded key={id} id={id} />;
}
function Loaded({ id }: { id: string }) {
  const { wide } = useLayout(), t = useTheme(), h = hood(id), c = city(h.cityId), s = useStatus(id), places = useMemo(() => placesIn([id]), [id]);
  const focus = useMemo(() => [id], [id]);
  const map = <CityMap cityId={h.cityId} focus={focus} picked={id} names={{ back: `Back to ${h.name}` }} pins={useRatedPins(places, 14)} height={wide ? 560 : 320} fill={(x) => (x.id === id ? t.c.accentSoft : t.c.land)} onPin={openPlace} onHood={(x) => x !== id && router.push({ pathname: '/hood/[id]', params: { id: x } })} />;
  return (
    <Page back max={wide ? 1180 : 760}>
      <Col gap={2}><T v="title">{h.name}</T><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`${h.borough ? `${h.borough}, ` : ''}${c.name}`} onPress={() => router.push({ pathname: '/city/[id]', params: { id: c.id } })} /></View></Col>
      <ViewSwitcher cityId={h.cityId} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 26 }}>
        <Col gap={28} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Row gap={14}><StatusBadge level={s.level} size={64} /><Col gap={5} style={{ flex: 1 }}><T v="item">{s.label}. {s.visited} of {s.total} places</T><Bar value={s.share} /><Muted>{s.next ? `${s.need} more to reach ${s.next}` : 'Top of the ladder.'}</Muted></Col></Row>
          <Section title="Top picks"><RankedList places={places} limit={30} /></Section>
          <Section title="Tips"><Tips places={places} limit={4} showPlace /></Section>
          <SampleNote />
        </Col>
        {wide && <View style={{ flex: 1 }}>{map}</View>}
      </View>
    </Page>
  );
}
