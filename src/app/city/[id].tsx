import { CityBanner } from '@/ui/city-banner';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, hoodWord, stateName, useCity, type CityData } from '@/data';
import { FinderBar, FinderResults, useFinder } from '@/features/finder';
import { FriendsSaved } from '@/features/overlap';
import { FriendGuides } from '@/features/friend-guides';
import { HoodPicker, Loading, openPlace, SampleNote, useRatedPins, ViewSwitcher } from '@/features/shared';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Row, Section, Segments, T } from '@/ui/kit';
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
  const { wide } = useLayout(), [tab, setTab] = useState<'places' | 'areas' | 'friends'>('places'), finder = useFinder(all), { plain } = finder;
  // The map shows whatever the list does: the best-loved places at first, then the top of any search.
  const listed = finder.found.list, top = useMemo(() => (plain ? listed : listed.slice(0, 40)), [plain, listed]), pins = useRatedPins(top, wide ? 14 : 8);
  const word = hoodWord(c.id, 2)[0].toUpperCase() + hoodWord(c.id, 2).slice(1);
  const openHood = (id: string) => router.push({ pathname: '/hood/[id]', params: { id } });
  const map = <Col gap={10}>{boroughs.length > 1 && <Row wrap><Chip title={`All of ${c.name}`} on={!borough} onPress={() => setBorough(null)} />{boroughs.map((b) => <Chip key={b} title={b} on={borough === b} onPress={() => setBorough(b)} />)}</Row>}<CityMap streets={c.id !== 'shanghai'} cityId={c.id} focus={focus} pins={pins} height={wide ? 600 : 380} onPin={openPlace} onHood={openHood} names={{ back: `Back to ${borough ?? c.name}` }} /><Muted>Tap a {hoodWord(c.id, 1)} or a score to open it. {c.id === 'shanghai' ? 'Borders are made up.' : hoodWord(c.id, 1) === 'town' ? 'Land between towns goes with the nearest one.' : 'Neighborhoods have no official borders, so these are our best guess.'}</Muted></Col>;
  return (
    <Page back max={wide ? 1180 : 760}>
      <CityBanner id={c.id} title={borough ?? undefined} />
      <Row style={{ justifyContent: 'space-between' }} gap={14} wrap><View><Muted>{all.length.toLocaleString('en-US')} places in {hoods.length} {hoodWord(c.id, hoods.length)}{c.id === 'shanghai' ? '. Demo data' : `, ${borough ? c.name : stateName(c.state)}`}</Muted></View><Button title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id } })} /></Row>
      <ViewSwitcher cityId={c.id} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 40 : 26 }}>
        <Col gap={28} style={{ flex: wide ? 1 : undefined }}>
          {!wide && map}
          <Segments label="What to look at" value={tab} onChange={setTab} options={[{ id: 'places', title: 'Places' }, { id: 'areas', title: word }, { id: 'friends', title: 'Friends’ guides' }]} />
          {tab === 'places' && <><FinderBar finder={finder} /><FinderResults finder={finder} /></>}
          {tab === 'areas' && <Section title={word}><HoodPicker key={borough} hoods={hoods} picked={[]} role="button" onPick={openHood} /></Section>}
          {tab === 'friends' && <><FriendsSaved cityId={c.id} /><FriendGuides cityId={c.id} picked={borough ? focus : undefined} /></>}
          <SampleNote />
        </Col>
        {wide && <View style={{ flex: 1 }}>{map}</View>}
      </View>
    </Page>
  );
}
