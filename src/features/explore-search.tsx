import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { city, cityData, CITIES, hoodWord, loadCity, loadedCities, searchCities, stateName, type CityData } from '@/data';
import { citiesNear } from '@/data/location';
import { STATE_NAMES } from '@/data/state-names';
import { useStore } from '@/store';
import type { City, Place } from '@/types';
import { CityBanner } from '@/ui/city-banner';
import { ChevronRight, MapPin, Search } from '@/ui/icons';
import { Button, Chip, Col, Input, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { USMap } from '@/ui/us-map';
import { FinderBar, FinderResults, useFinder } from './finder';
import { FriendGuides } from './friend-guides';
import { FriendsSaved } from './overlap';
import { Fold } from './places-panel';
import { cityLine, CityResults, CityRow, HoodPicker, SampleNote } from './shared';

const NONE: Place[] = [], NYC = 'new-york-ny';
/** The next cities over, closest first. */
const closeTo = (id: string, limit: number) => citiesNear(city(id), 60, limit + 1).filter((c) => c.id !== id).slice(0, limit);
const BIGGEST = CITIES.filter((c) => c.id !== 'shanghai').sort((a, b) => b.population - a.population).slice(0, 9);
const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island'];
type Go = { onCity: (id: string, borough?: string) => void; onHood: (id: string) => void };

/** Cities by name anywhere; neighborhoods and places in this city, the next ones over and any already opened. */
export function ExploreSearch({ cityId, onCity, onHood, onPlace }: Go & { cityId: string; onPlace: (p: Place) => void }) {
  const [q, setQ] = useState(''), k = q.trim().toLowerCase(), [, opened] = useState(0), [where, setWhere] = useState<string | null>(null);
  useEffect(() => { let on = true; Promise.allSettled([cityId, ...closeTo(cityId, 2).map((c) => c.id)].map(loadCity)).then(() => { if (on) opened((n) => n + 1); }); return () => { on = false; }; }, [cityId]);
  const ready = [...loadedCities()].sort((a, b) => Number(b.city.id === cityId) - Number(a.city.id === cityId)), openKey = ready.map((c) => c.city.id).join(), asked = where && cityData(where) ? where : null;
  const pool = useMemo(() => openKey.split(',').filter((id) => !asked || id === asked).flatMap((id) => cityData(id)?.places ?? []), [openKey, asked]);
  // One letter matches nearly everything, and scoring tens of thousands of places for it would freeze a phone.
  const finder = useFinder(k.length > 1 ? pool : NONE, q);
  const hoods = useMemo(() => (k.length > 1 ? openKey.split(',').flatMap((id) => cityData(id)?.hoods ?? []).filter((h) => h.name.toLowerCase().includes(k)).slice(0, 6) : []), [k, openKey]);
  const boroughs = k.length > 2 && cityData(NYC) ? BOROUGHS.filter((b) => b.toLowerCase().includes(k)) : [];
  return (
    <Col gap={22}>
      <Input label="Search a city, neighborhood or place" placeholder="A city, a neighborhood, or “ramen”" value={q} onChangeText={setQ} autoCorrect={false} autoFocus returnKeyType="search" />
      {!!k && <>
        {boroughs.map((b) => <CityRow key={b} c={{ ...city('new-york-ny'), name: b }} note="New York City" onPress={() => onCity('new-york-ny', b)} />)}
        {(!boroughs.length || searchCities(q).length > 0) && <CityResults q={q} quiet={finder.found.list.length > 0} onPick={(c) => onCity(c.id)} />}
        {!!hoods.length && <Section title="Neighborhoods"><View>{hoods.map((h) => <Press key={h.id} label={h.name} onPress={() => onHood(h.id)} style={{ minHeight: 56 }}><T v="item">{h.name}</T><Muted>{h.borough ? `${h.borough}, ` : ''}{city(h.cityId).name}</Muted></Press>)}</View></Section>}
        {k.length > 1 && <Section title="Places">
          {ready.length > 1 && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="Everywhere" on={!asked} onPress={() => setWhere(null)} />{ready.map((c) => <Chip key={c.city.id} title={c.city.name} on={asked === c.city.id} onPress={() => setWhere(c.city.id)} />)}</ScrollView>}
          <FinderBar finder={finder} search={false} /><FinderResults finder={finder} withCity group={false} onPick={onPlace} />
        </Section>}
      </>}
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
  const here = CITIES.filter((c) => c.state === state), pick = (code: string) => { setState(code); setAll(false); }, abroad = CITIES[CITIES.length - 1];
  return (
    <Col gap={18}>
      <Button kind="quiet" title="Search all of them" onPress={onSearch} />
      <USMap state={state} onState={pick} been={been} onCity={onCity} onHood={onHood} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>{Object.entries(STATE_NAMES).map(([code, name]) => <Chip key={code} title={name} on={code === state} onPress={() => pick(code)} />)}</ScrollView>
      <Section title={stateName(state)} action={<Muted>{here.length} {here.length === 1 ? 'city' : 'cities'}</Muted>}>
        <View>{(all ? here : here.slice(0, 5)).map((c) => <CityRow key={c.id} c={c} onPress={() => onCity(c.id)} />)}</View>
        {!all && here.length > 5 && <Button kind="quiet" title={`Show all ${here.length}`} onPress={() => setAll(true)} />}
      </Section>
      <Section title="Further out"><CityRow c={abroad} note={`${cityLine(abroad)} (demo)`} onPress={() => onCity(abroad.id)} /></Section>
    </Col>
  );
}
