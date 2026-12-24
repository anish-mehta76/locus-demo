import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { hood, placeSource } from '@/data';
import { openPlace, RankedList, StatusBadge, useRatedPins, ViewSwitcher } from '@/features/shared';
import { Tips } from '@/features/tips';
import { useStatus } from '@/store';
import { CityMap } from '@/ui/city-map';
import { Bar, Col, Muted, Page, Row, Section, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';

export default function HoodPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), { wide } = useLayout();
  const h = placeSource.hoods.find((x) => x.id === id) ?? hood('forest-hills'), s = useStatus(h.id);
  const places = useMemo(() => placeSource.inHoods([h.id]), [h.id]), hoods = useMemo(() => [h], [h]);
  const map = <CityMap hoods={hoods} pins={useRatedPins(places, 16)} height={wide ? 520 : 300} onPin={openPlace} hoodLabels={false} />;
  return (
    <Page back max={wide ? 1180 : 760}>
      <Col gap={4}><T v="title">{h.name}</T><T>{h.line}</T></Col>
      <ViewSwitcher cityId={h.cityId} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 24 }}>
        <Col gap={24} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Row gap={14}><StatusBadge level={s.level} size={64} /><Col gap={5} style={{ flex: 1 }}><T v="item">{s.label}. {s.visited} of {s.total} places</T><Bar value={s.share} /><Muted>{s.next ? `${s.need} more to reach ${s.next}` : 'Top of the ladder.'}</Muted></Col></Row>
          <Section title="Top picks"><RankedList places={places} limit={8} /></Section>
          <Section title="What people say"><Tips places={places} limit={4} showPlace /></Section>
        </Col>
        {wide && <View style={{ flex: 1 }}>{map}</View>}
      </View>
    </Page>
  );
}
