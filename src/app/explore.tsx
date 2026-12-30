import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { city, cityData, CITIES, loadCity, loadedCities, searchCities, stateName } from '@/data';
import { STATE_NAMES } from '@/data/state-names';
import { FinderBar, FinderResults, useFinder } from '@/features/finder';
import { Nearby } from '@/features/nearby';
import { cityLine, CityResults, CityRow, homeCity, SearchBox } from '@/features/shared';
import { useStore } from '@/store';
import type { Place } from '@/types';
import { Chip, Col, Page, Press, Section, T, Muted, Button } from '@/ui/kit';
import { useLayout } from '@/ui/theme';
import { USMap } from '@/ui/us-map';

const NEARBY = ['new-york-ny', 'westchester-ny', 'long-island-ny'];
const NONE: Place[] = [];
const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island'];
const open = (id: string) => router.push({ pathname: '/city/[id]', params: { id } });
const openHood = (id: string) => router.push({ pathname: '/hood/[id]', params: { id } });
export default function Explore() {
  const { wide } = useLayout(), [q, setQ] = useState(''), home = homeCity(useStore((s) => s.homeHood)), checkins = useStore((s) => s.checkins);
  const [state, setState] = useState(home.state), [all, setAll] = useState(false);
  const k = q.trim().toLowerCase();
  // Cities can be found by name anywhere; neighborhoods and places in the New York area and in cities already opened.
  const [, opened] = useState(0), [where, setWhere] = useState<string | null>(null);
  useEffect(() => { let on = true; Promise.all(NEARBY.map(loadCity)).then(() => { if (on) opened((n) => n + 1); }, () => {}); return () => { on = false; }; }, []);
  const ready = loadedCities(), openKey = ready.map((c) => c.city.id).join(), asked = where && cityData(where) ? where : null;
  const pool = useMemo(() => openKey.split(',').filter((id) => !asked || id === asked).flatMap((id) => cityData(id)?.places ?? []), [openKey, asked]);
  const finder = useFinder(k ? pool : NONE, q);
  const hoods = useMemo(() => (k.length > 1 ? loadedCities().flatMap((c) => c.hoods).filter((h) => h.name.toLowerCase().includes(k)).slice(0, 6) : []), [k, openKey]);
  const boroughs = k.length > 2 ? BOROUGHS.filter((b) => b.toLowerCase().includes(k)) : [];
  const been = useMemo(() => [...new Set(checkins.map((c) => CITIES.find((x) => x.id === c.split('~')[0])?.state ?? ''))], [checkins]);
  const inState = CITIES.filter((c) => c.state === state), pick = (code: string) => { setState(code); setAll(false); };
  const list = <Section title={stateName(state)} action={<Muted>{inState.length} {inState.length === 1 ? 'city' : 'cities'}</Muted>}>
    <View>{(all ? inState : inState.slice(0, 8)).map((c) => <CityRow key={c.id} c={c} onPress={() => open(c.id)} />)}</View>
    {!all && inState.length > 8 && <Button kind="quiet" title={`Show all ${inState.length}`} onPress={() => setAll(true)} />}
  </Section>;
  return (
    <Page max={wide ? 1120 : 760}>
      <T v="title">Where to?</T>
      <SearchBox label="Search a city or place" placeholder="A city, a place, or “ramen in Queens”" value={q} onChange={setQ} />
      {k ? <>
        {boroughs.map((b) => <CityRow key={b} c={{ ...city('new-york-ny'), name: b }} note="New York City" onPress={() => router.push({ pathname: '/city/[id]', params: { id: 'new-york-ny', borough: b } })} />)}
        {(!boroughs.length || searchCities(q).length > 0) && <CityResults q={q} quiet={finder.found.list.length > 0} onPick={(c) => open(c.id)} />}
        {!!hoods.length && <Section title="Neighborhoods">{hoods.map((h) => <Press key={h.id} label={h.name} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })}><T v="item">{h.name}</T><Muted>{h.borough ? `${h.borough}, ` : ''}{cityData(h.cityId)?.city.name}</Muted></Press>)}</Section>}
        <Section title="Places">
          {ready.length > 1 && <Col gap={8}><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="Everywhere" on={!asked} onPress={() => setWhere(null)} />{ready.map((c) => <Chip key={c.city.id} title={c.city.name} on={asked === c.city.id} onPress={() => setWhere(c.city.id)} />)}</ScrollView></Col>}
          <FinderBar finder={finder} search={false} /><FinderResults finder={finder} withCity group={false} />
        </Section>
      </> : <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 44 : 22 }}>
        <View style={{ flex: wide ? 1.5 : undefined, gap: 14 }}>
          <USMap state={state} onState={pick} been={been} onCity={open} onHood={openHood} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>{Object.entries(STATE_NAMES).map(([code, name]) => <Chip key={code} title={name} on={code === state} onPress={() => pick(code)} />)}</ScrollView>
        </View>
        <View style={{ flex: wide ? 1 : undefined, gap: 26 }}><Nearby />{list}
          <Section title="Further out"><CityRow c={CITIES[CITIES.length - 1]} note={`${cityLine(CITIES[CITIES.length - 1])} (demo)`} onPress={() => open('shanghai')} /></Section>
        </View>
      </View>}
    </Page>
  );
}
