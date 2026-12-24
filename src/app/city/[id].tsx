import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { city, hoodWord, stateName, useCity, type CityData } from '@/data';
import { HoodPicker, Loading, openPlace, PlaceRow, RankedList, SampleNote, useRatedPins, ViewSwitcher } from '@/features/shared';
import { categoryAverage, viewScore } from '@/logic/ratings';
import { useStore, useViewLabel, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Category, type Place } from '@/types';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Row, Score, Section, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';

export default function CityPage() {
  const { id, borough } = useLocalSearchParams<{ id: string; borough?: string }>(), c = city(id), { data, failed, retry } = useCity(c.id);
  if (!data) return <Page back><T v="title">{c.name}</T><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  return <Loaded key={c.id + (borough ?? '')} data={data} first={borough} />;
}
function Loaded({ data: { city: c, hoods: every, places }, first }: { data: CityData; first?: string }) {
  const boroughs = useMemo(() => [...new Set(every.flatMap((h) => h.borough ?? []))].sort(), [every]), [borough, setBorough] = useState<string | null>(first && boroughs.includes(first) ? first : null);
  const hoods = useMemo(() => (borough ? every.filter((h) => h.borough === borough) : every), [every, borough]), focus = useMemo(() => (borough ? hoods.map((h) => h.id) : undefined), [borough, hoods]);
  const all = useMemo(() => { if (!borough) return places; const ids = new Set(focus); return places.filter((p) => ids.has(p.hoodId)); }, [places, borough, focus]);
  const { wide } = useLayout(), [cat, setCat] = useState<Category | 'all'>('all');
  const world = useWorld(), v = useStore((s) => s.view), label = useViewLabel();
  const shown = useMemo(() => (cat === 'all' ? all : all.filter((p) => p.category === cat)), [all, cat]);
  const pins = useRatedPins(shown, wide ? 14 : 8);
  const averages = useMemo(() => CATEGORIES.map((k) => ({ k, a: categoryAverage(world, all, k, v) })).filter((x) => x.a), [world, all, v]);
  const known = useMemo(() => all.filter((p) => p.fame >= 2 && !p.path).sort((a, b) => b.fame - a.fame), [all]), walks = useMemo(() => all.filter((p) => p.path).sort((a, b) => b.fame - a.fame), [all]);
  const has = useMemo(() => new Set(all.map((p) => p.category)), [all]);
  const openHood = (id: string) => router.push({ pathname: '/hood/[id]', params: { id } });
  const map = <Col gap={10}>{boroughs.length > 1 && <Row wrap><Chip title={`All of ${c.name}`} on={!borough} onPress={() => setBorough(null)} />{boroughs.map((b) => <Chip key={b} title={b} on={borough === b} onPress={() => setBorough(b)} />)}</Row>}<CityMap cityId={c.id} focus={focus} pins={pins} height={wide ? 600 : 380} onPin={openPlace} onHood={openHood} names={{ back: `Back to ${borough ?? c.name}` }} /><Muted>Tap a {hoodWord(c.id, 1)} or a score to open it. {c.id === 'shanghai' ? 'Borders are made up.' : hoodWord(c.id, 1) === 'town' ? 'Land between towns goes with the nearest one.' : 'Neighborhoods have no official borders, so these are our best guess.'}</Muted></Col>;
  return (
    <Page back max={wide ? 1180 : 760}>
      <Row style={{ justifyContent: 'space-between' }} gap={14} wrap><View><T v="title">{borough ?? c.name}</T><Muted>{all.length.toLocaleString('en-US')} places in {hoods.length} {hoodWord(c.id, hoods.length)}{c.id === 'shanghai' ? '. All made up' : `, ${borough ? c.name : stateName(c.state)}`}</Muted></View><Button title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id } })} /></Row>
      <ViewSwitcher cityId={c.id} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 26 }}>
        <Col gap={28} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Shelf title="Well known" places={known} />
          <Shelf title="Walks and rides" places={walks} />
          <Section title={cat === 'all' ? 'Top places' : `Top for ${CATEGORY_LABEL[cat].toLowerCase()}`}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="All" on={cat === 'all'} onPress={() => setCat('all')} />{CATEGORIES.filter((k) => has.has(k)).map((k) => <Chip key={k} title={CATEGORY_LABEL[k]} on={cat === k} onPress={() => setCat(k)} />)}</ScrollView>
            <RankedList places={shown} limit={8} />
          </Section>
          <Section title={hoodWord(c.id, 2)[0].toUpperCase() + hoodWord(c.id, 2).slice(1)}><HoodPicker key={borough} hoods={hoods} picked={[]} role="button" onPick={openHood} /></Section>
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
/** A short list that opens up. Only shown where there's something to put on it. */
function Shelf({ title, places }: { title: string; places: Place[] }) {
  const [n, setN] = useState(5), world = useWorld(), v = useStore((s) => s.view);
  if (!places.length) return null;
  return <Section title={title}><View>{places.slice(0, n).map((p) => <PlaceRow key={p.id} place={p} score={viewScore(world, p, v)} />)}</View>{places.length > n && <Button kind="quiet" title={n === 5 ? `Show more of ${places.length}` : 'Show more'} onPress={() => setN(n + 15)} />}</Section>;
}
