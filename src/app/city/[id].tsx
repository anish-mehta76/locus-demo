import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { hoodsOf, placeSource } from '@/data';
import { openPlace, RankedList, useRatedPins, ViewSwitcher } from '@/features/shared';
import { categoryAverage } from '@/logic/ratings';
import { cityHoodIds, useStore, useViewLabel, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '@/types';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Row, Score, Section, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';

export default function CityPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), { wide } = useLayout();
  const c = placeSource.cities.find((x) => x.id === id) ?? placeSource.cities[0];
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [by, setBy] = useState('all');
  const world = useWorld(), v = useStore((s) => s.view), label = useViewLabel(), hoods = hoodsOf(c.id);
  const all = useMemo(() => placeSource.inHoods(cityHoodIds(c.id)), [c.id]);
  const shown = all.filter((p) => (cat === 'all' || p.category === cat) && (by === 'all' || p.hoodId === by));
  const pins = useRatedPins(shown, 12);
  const map = <Col><CityMap hoods={hoods} pins={pins} height={wide ? 560 : 300} onPin={openPlace} /><Muted>Sketch map. Pins show {v.view === 'person' ? `${label}’s` : label.toLowerCase() + '’'} scores. Tap one to open it.</Muted></Col>;
  const averages = CATEGORIES.map((k) => ({ k, a: categoryAverage(world, all, k, v) })).filter((x) => x.a);
  return (
    <Page back max={wide ? 1180 : 760}>
      <Row style={{ justifyContent: 'space-between' }} wrap><View><T v="title">{c.name}</T><Muted>{all.length} demo places in {hoods.length} neighborhoods</Muted></View><Button title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id } })} /></Row>
      <ViewSwitcher cityId={c.id} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 24 }}>
        <Col gap={24} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Section title={cat === 'all' ? 'Top places' : `Top for ${CATEGORY_LABEL[cat].toLowerCase()}`}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}><Chip title="All" on={cat === 'all'} onPress={() => setCat('all')} />{CATEGORIES.map((k) => <Chip key={k} title={CATEGORY_LABEL[k]} on={cat === k} onPress={() => setCat(k)} />)}</ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}><Chip title="Whole city" on={by === 'all'} onPress={() => setBy('all')} />{hoods.map((h) => <Chip key={h.id} title={h.name} on={by === h.id} onPress={() => setBy(h.id)} />)}</ScrollView>
            <RankedList places={shown} limit={8} />
          </Section>
          <Section title={v.view === 'person' ? `${label}’s averages here` : 'Averages here'}>
            {averages.length ? averages.map(({ k, a }) => <Row key={k} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{CATEGORY_LABEL[k]}</T><Muted>{a!.places} {a!.places === 1 ? 'place' : 'places'} rated</Muted></View><Score score={a!.score} size={42} /></Row>) : <T>Nothing rated in this view yet.</T>}
          </Section>
          <Section title="Neighborhoods"><Row wrap>{hoods.map((h) => <Chip key={h.id} role="button" title={h.name} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })} />)}</Row></Section>
        </Col>
        {wide && <View style={{ flex: 1 }}>{map}</View>}
      </View>
    </Page>
  );
}
