import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { city, CITIES, hoodWord, loadCity, stateName, type CityData } from '@/data';
import { citiesNear } from '@/data/location';
import { STATE_NAMES } from '@/data/state-names';
import { POPULAR } from '@/logic/find-city';
import { useStore } from '@/store';
import type { City, Place } from '@/types';
import { CityBanner } from '@/ui/city-banner';
import { ChevronRight, MapPin, Search } from '@/ui/icons';
import { Button, Chip, Col, Input, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { USMap } from '@/ui/us-map';
import { FriendGuides } from './friend-guides';
import { FriendsSaved } from './overlap';
import { Fold } from './places-panel';
import { SearchFound } from './search-found';
import { CityResults, CityRow, HoodPicker, SampleNote } from './shared';

/** The next cities over, closest first. */
const closeTo = (id: string, limit: number) => citiesNear(city(id), 60, limit + 1).filter((c) => c.id !== id).slice(0, limit);
const BIGGEST = POPULAR.slice(0, 9).map(city);
type Go = { onCity: (id: string, borough?: string) => void; onHood: (id: string) => void };

/** Cities by name anywhere; neighborhoods and places in this city, the next ones over and any already opened. */
export function ExploreSearch({ cityId, onCity, onHood, onPlace }: Go & { cityId: string; onPlace: (p: Place) => void }) {
  const [q, setQ] = useState(''), [load, opened] = useState(0), [failed, setFailed] = useState(false);
  useEffect(() => { let on = true; Promise.allSettled([cityId, ...closeTo(cityId, 2).map((c) => c.id)].map(loadCity)).then(([mine]) => { if (on) { opened((n) => n + 1); setFailed(mine.status === 'rejected'); } }); return () => { on = false; }; }, [cityId]);
  return (
    <Col gap={22}>
      <Input label="Search a city, neighborhood or place" placeholder="A city, a neighborhood, or “ramen”" value={q} onChangeText={setQ} autoCorrect={false} autoFocus returnKeyType="search" />
      {q.trim() ? <SearchFound q={q} from={cityId} load={load} bar failed={failed} onCity={onCity} onHood={onHood} onPlace={onPlace} /> : <CityResults q="" onPick={(c) => onCity(c.id)} />}
    </Col>
  );
}

function Line({ title, note, onPress }: { title: string; note?: string; onPress: () => void }) {
  const t = useTheme();
  return <Press label={note ? `${title}, ${note}` : title} onPress={onPress} style={{ minHeight: 60, borderTopWidth: 1, borderColor: t.c.line }}><Row gap={12}><T v="item" style={{ flexShrink: 1 }}>{title}</T><Muted lines={1} style={{ flex: 1, textAlign: 'right' }}>{note ?? ''}</Muted><ChevronRight size={18} color={t.c.muted} /></Row></Press>;
}
/** Behind the city's name: its boroughs and neighborhoods, what friends did here, and the way to every other city. */
export function ExploreWhere({ here, onSearch, cityId, borough, data, waiting, onCity, onHood, onAll, onCountry }: Go & { here: { go: () => void; asking: boolean; note: string }; onSearch: () => void; cityId: string; borough?: string; data?: CityData; waiting: React.ReactNode; onAll: () => void; onCountry: () => void }) {
  const c = city(cityId), every = data?.hoods, boroughs = useMemo(() => [...new Set((every ?? []).flatMap((h) => h.borough ?? []))].sort(), [every]);
  const hoods = useMemo(() => (every ?? []).filter((h) => !borough || h.borough === borough), [every, borough]), ids = useMemo(() => (borough ? hoods.map((h) => h.id) : undefined), [borough, hoods]);
  const word = hoodWord(c.id, 2), places = useMemo(() => hoods.reduce((n, h) => n + h.count, 0), [hoods]), near = closeTo(c.id, 3), big = BIGGEST.filter((x) => x.id !== c.id && !near.includes(x)).slice(0, 5);
  return (
    <>
      <Row><Button style={{ flex: 1 }} icon={MapPin} title={here.asking ? 'Finding you…' : 'Where I am'} disabled={here.asking} onPress={here.go} /><Button style={{ flex: 1 }} kind="quiet" icon={Search} title="Search" onPress={onSearch} /></Row>
      {!!here.note && <Muted>{here.note}</Muted>}
      <Col gap={8}><T v="item">Other cities</T><Row wrap>{[...near, ...big].map((x) => <Chip key={x.id} role="button" title={x.name} onPress={() => onCity(x.id)} />)}<Chip role="button" title="All cities" onPress={onCountry} /></Row></Col>
      {data ? <View>
        <Line title={`Every place in ${borough ?? c.name}`} note={places.toLocaleString('en-US')} onPress={onAll} />
        {boroughs.length > 1 && <Fold title="Boroughs" value={borough ?? String(boroughs.length)}><Row wrap><Chip title={`All of ${c.name}`} on={!borough} onPress={() => onCity(c.id)} />{boroughs.map((b) => <Chip key={b} title={b} on={borough === b} onPress={() => onCity(c.id, b)} />)}</Row></Fold>}
        <Fold title={word[0].toUpperCase() + word.slice(1)} value={String(hoods.length)}><HoodPicker key={borough} hoods={hoods} picked={[]} role="button" onPick={onHood} /></Fold>
        <Fold title="Friends’ guides"><FriendsSaved cityId={c.id} /><FriendGuides cityId={c.id} picked={ids} /></Fold>
      </View> : waiting}
      <Button kind="quiet" title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id } })} />
      <CityBanner id={c.id} title={borough} />
      <Muted>{c.id === 'shanghai' ? 'Demo data. Borders are made up.' : hoodWord(c.id, 1) === 'town' ? 'Land between towns goes with the nearest one.' : 'Neighborhoods have no official borders, so these are our best guess.'}</Muted>
      {c.id !== 'shanghai' && <SampleNote />}
    </>
  );
}

/** The country map, then the same cities as a list. */
export function ExploreCountry({ from, onSearch, onCity, onHood }: Go & { from: City; onSearch: () => void }) {
  const checkins = useStore((s) => s.checkins), [state, setState] = useState(from.id === 'shanghai' ? 'NY' : from.state), [all, setAll] = useState(false);
  const been = useMemo(() => [...new Set(checkins.map((c) => CITIES.find((x) => x.id === c.split('~')[0])?.state ?? ''))], [checkins]);
  const here = CITIES.filter((c) => c.state === state), pick = (code: string) => { setState(code); setAll(false); };
  return (
    <Col gap={18}>
      <Button kind="quiet" title="Search all of them" onPress={onSearch} />
      <USMap state={state} onState={pick} been={been} onCity={onCity} onHood={onHood} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>{Object.entries(STATE_NAMES).map(([code, name]) => <Chip key={code} title={name} on={code === state} onPress={() => pick(code)} />)}</ScrollView>
      <Section title={stateName(state)} action={<Muted>{here.length} {here.length === 1 ? 'city' : 'cities'}</Muted>}>
        <View>{(all ? here : here.slice(0, 5)).map((c) => <CityRow key={c.id} c={c} onPress={() => onCity(c.id)} />)}</View>
        {!all && here.length > 5 && <Button kind="quiet" title={`Show all ${here.length}`} onPress={() => setAll(true)} />}
      </Section>
    </Col>
  );
}
