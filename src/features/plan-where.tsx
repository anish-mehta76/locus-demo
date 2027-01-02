import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { CITIES } from '@/data';
import { citiesNear, useHere } from '@/data/location';
import { useStore } from '@/store';
import { ChevronLeft, MapPin, Search } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, Section, T } from '@/ui/kit';
import { CityResults, CityRow, homeCity, SearchBox, useCityChoices } from './shared';

type Pick = (id: string, town?: string) => void;
/** Under "Where's the day?": the two quickest ways to a city, and a day they left unsaved, and the ones they kept. */
export function WhereStart({ onPick, onSearch }: { onPick: Pick; onSearch: (note?: string) => void }) {
  const draft = useStore((s) => s.draft), saved = useStore((s) => s.trips.some((x) => !x.guide)), { ask, state } = useHere(), busy = state === 'asking';
  const near = () => ask().then((at) => {
    const [c] = at ? citiesNear(at) : [];
    if (c) onPick(c.id); else onSearch(at ? 'We don’t have a city close to you yet. Pick one instead.' : useHere.getState().state === 'refused' ? 'Location is off. Pick a city instead.' : 'We couldn’t work out where you are. Pick a city instead.');
  });
  return (
    <Col gap={6}>
      <Row wrap><Button style={{ flexGrow: 1, paddingHorizontal: 14 }} icon={MapPin} title={busy ? 'Finding you…' : 'Near me'} disabled={busy} onPress={near} /><Button style={{ flexGrow: 1, paddingHorizontal: 14 }} kind="quiet" icon={Search} title="Pick a city" onPress={() => onSearch()} /></Row>
      {(!!draft || saved) && <Row wrap gap={20} style={{ justifyContent: 'center' }}>{draft && <Button kind="plain" title="Open the day you didn’t save" onPress={() => router.push({ pathname: '/trip/[id]', params: { id: draft.id } })} />}{saved && <Button kind="plain" title="Saved plans" onPress={() => onSearch()} />}</Row>}
    </Col>
  );
}
/** Every way to a city, once there's room for them. */
export function WhereList({ state, note, onPick, onClose }: { /** Tapped on the map. */ state?: string; note?: string; onPick: Pick; onClose: () => void }) {
  const [q, setQ] = useState(''), s = useStore(), home = homeCity(s.homeHood), saved = s.trips.filter((x) => !x.guide).slice(0, 5), choices = useCityChoices(), inState = state ? CITIES.filter((x) => x.state === state).slice(0, 5) : [];
  return (
    <Col gap={18}>
      <Row gap={8}><IconButton icon={ChevronLeft} label="Back to the map" onPress={onClose} /><View style={{ flex: 1 }}><SearchBox label="Search any city" placeholder="Any city or town" value={q} onChange={setQ} /></View></Row>
      {!!note && <View accessibilityLiveRegion="polite"><T>{note}</T></View>}
      {q.trim() ? <CityResults q={q} onPick={(c, town) => onPick(c.id, town)} /> : <>
        {inState.length > 0 && <View>{inState.map((x) => <CityRow key={x.id} c={x} onPress={() => onPick(x.id)} />)}</View>}
        <Section title={inState.length ? 'Other cities' : 'Pick one'}><View>{choices.filter((x) => !inState.includes(x)).slice(0, inState.length ? 5 : 9).map((x) => <CityRow key={x.id} c={x} note={s.onboarded && x.id === home.id ? 'Your home city' : undefined} onPress={() => onPick(x.id)} />)}</View></Section>
        {!state && <Muted>Or tap a state on the map to see its cities.</Muted>}
        {s.draft && <Section title="Not saved yet"><Col gap={4}><T v="item">{s.draft.title}</T><Muted>Pick it back up, or let it go.</Muted><Row gap={20}><Button kind="plain" title="Open the draft" onPress={() => router.push({ pathname: '/trip/[id]', params: { id: s.draft!.id } })} /><Button kind="plain" title="Don’t save" onPress={() => s.set({ draft: null })} /></Row></Col></Section>}
        {!!saved.length && <Section title="Saved plans"><View>{saved.map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })} style={{ paddingVertical: 6 }}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops</Muted></Press>)}</View></Section>}
      </>}
    </Col>
  );
}
