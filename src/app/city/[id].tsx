import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { city, stateName, useCity, type CityData } from '@/data';
import { HoodPicker, Loading, openPlace, RankedList, SampleNote, useRatedPins, ViewSwitcher } from '@/features/shared';
import { categoryAverage } from '@/logic/ratings';
import { useStore, useViewLabel, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '@/types';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Row, Score, Section, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';

export default function CityPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = city(id), { data, failed, retry } = useCity(c.id);
  if (!data) return <Page back><T v="title">{c.name}</T><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  return <Loaded key={c.id} data={data} />;
}
function Loaded({ data: { city: c, hoods, places: all } }: { data: CityData }) {
  const { wide } = useLayout(), [cat, setCat] = useState<Category | 'all'>('all');
  const world = useWorld(), v = useStore((s) => s.view), label = useViewLabel();
  const shown = useMemo(() => (cat === 'all' ? all : all.filter((p) => p.category === cat)), [all, cat]);
  const pins = useRatedPins(shown, wide ? 14 : 8);
  const averages = useMemo(() => CATEGORIES.map((k) => ({ k, a: categoryAverage(world, all, k, v) })).filter((x) => x.a), [world, all, v]);
  const openHood = (id: string) => router.push({ pathname: '/hood/[id]', params: { id } });
  const map = <Col gap={8}><CityMap cityId={c.id} pins={pins} height={wide ? 600 : 340} onPin={openPlace} onHood={openHood} /><Muted>Tap a neighborhood or a score to open it. Borders are approximate.</Muted></Col>;
  return (
    <Page back max={wide ? 1180 : 760}>
      <Row style={{ justifyContent: 'space-between' }} gap={14} wrap><View><T v="title">{c.name}</T><Muted>{all.length.toLocaleString('en-US')} places in {hoods.length} neighborhoods{c.id === 'shanghai' ? '. All made up' : `, ${stateName(c.state)}`}</Muted></View><Button title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id } })} /></Row>
      <ViewSwitcher cityId={c.id} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 26 }}>
        <Col gap={28} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Section title={cat === 'all' ? 'Top places' : `Top for ${CATEGORY_LABEL[cat].toLowerCase()}`}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="All" on={cat === 'all'} onPress={() => setCat('all')} />{CATEGORIES.map((k) => <Chip key={k} title={CATEGORY_LABEL[k]} on={cat === k} onPress={() => setCat(k)} />)}</ScrollView>
            <RankedList places={shown} limit={8} />
          </Section>
          <Section title="Neighborhoods"><HoodPicker hoods={hoods} picked={[]} role="button" onPick={openHood} /></Section>
          <Section title={v.view === 'person' ? `${label}’s averages here` : 'Averages here'}>
            {averages.length ? averages.map(({ k, a }) => <Row key={k} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{CATEGORY_LABEL[k]}</T><Muted>{a!.places} {a!.places === 1 ? 'place' : 'places'} scored</Muted></View><Score score={a!.score} size={42} /></Row>) : <T>Nothing scored in this view yet.</T>}
          </Section>
          <SampleNote />
        </Col>
        {wide && <View style={{ flex: 1 }}>{map}</View>}
      </View>
    </Page>
  );
}
