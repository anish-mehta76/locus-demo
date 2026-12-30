import { useDeferredValue, useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, cityData, hood, place, useCity } from '@/data';
import { add, isFull, LIMITS, suggest } from '@/logic/collections';
import { findPlaces, NO_FILTERS, plain } from '@/logic/find';
import { citiesOf } from '@/logic/visits';
import { citiesInUse, useStore } from '@/store';
import type { Collection, Place } from '@/types';
import { CityMap, type Pin } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Row, Sheet, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';
import { editList, PlacePick, useAutoLists, useLiked, useToggle } from './collections-parts';
import { PlacePhoto } from './photo';
import { factLine, openPlace, SearchBox } from './shared';

const FULL_LIST = `This list has ${LIMITS.places} places, the most it can hold. Take one off to add another.`;
const FIRST = 20;
/** Search every city they have something in. Before they type: where they've been and what they've saved. */
export function AddPlaces({ l, open, onClose }: { l: Collection; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Add places"><Finder l={l} /></Sheet>;
}
function Finder({ l }: { l: Collection }) {
  const [q, setQ] = useState(''), [tab, setTab] = useState<'been' | 'want'>('been'), [n, setN] = useState(FIRST), asked = useDeferredValue(q), toggle = useToggle();
  const [been, want] = useAutoLists(), home = hood(useStore((s) => s.homeHood)).cityId, { data, failed, retry } = useCity(home);
  // Read once: the cities they use don't change while this is open.
  const [ids] = useState(() => citiesInUse(useStore.getState()));
  const all = useMemo(() => [...new Set([...ids, ...(data ? [data.city.id] : [])])].flatMap((id) => cityData(city(id).id)?.places ?? []), [ids, data]);
  const found = useMemo(() => {
    if (!plain(asked)) return null;
    const went = new Set(been.placeIds), saved = new Set(want.placeIds);
    // Their own places come first when two match equally well.
    return findPlaces(all, { ...NO_FILTERS, q: asked }, 'best', { scoreOf: (p) => (went.has(p.id) ? 9 : saved.has(p.id) ? 8 : 5), hoodName: (id) => { const h = hood(id); return `${h.name} ${h.borough ?? ''}`; } }).list;
  }, [all, asked, been, want]);
  const list: Place[] = found ?? (tab === 'been' ? been : want).placeIds.flatMap((id) => place(id) ?? []), full = isFull(l);
  return (
    <Col gap={14}>
      <SearchBox label="Search for a place" placeholder="Search your cities" value={q} onChange={(x) => { setQ(x); setN(FIRST); }} />
      {full && <T bold>{FULL_LIST}</T>}
      {!found && <Row wrap><Chip title={`Been ${been.placeIds.length}`} on={tab === 'been'} onPress={() => { setTab('been'); setN(FIRST); }} /><Chip title={`Want to go ${want.placeIds.length}`} on={tab === 'want'} onPress={() => { setTab('want'); setN(FIRST); }} /></Row>}
      {failed && <Row wrap style={{ justifyContent: 'space-between' }}><Muted>We couldn’t load {city(home).name}.</Muted><Button kind="plain" title="Try again" onPress={retry} /></Row>}
      <View>{list.slice(0, n).map((p) => { const on = l.placeIds.includes(p.id); return <PlacePick key={p.id} p={p} on={on} disabled={full && !on} onPress={() => toggle(l.id, p.id)} />; })}</View>
      {!list.length && <T>{found ? `Nothing called “${asked.trim()}” in your cities.` : tab === 'been' ? 'Nowhere yet. Search for any place above.' : 'Nothing saved yet. Search for any place above.'}</T>}
      {list.length > n && <Button kind="quiet" title="Show more" onPress={() => setN(n + 30)} />}
      <Muted>For a place in another city, open its page and tap “Add to a list”.</Muted>
    </Col>
  );
}

/** Their own places that suit the list, one at a time. Only a yes adds one. */
export function SuggestSheet({ l, open, onClose }: { l: Collection; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Your places that fit"><Suggestions l={l} onClose={onClose} /></Sheet>;
}
function Suggestions({ l, onClose }: { l: Collection; onClose: () => void }) {
  const liked = useLiked(), [no, setNo] = useState<string[]>([]), [yes, setYes] = useState(0);
  const { places, sure } = useMemo(() => suggest(l, liked, place), [l, liked]), left = places.filter((p) => !no.includes(p.id)), p = left[0];
  if (isFull(l)) return <Col gap={14}><T>{FULL_LIST}</T><Button title="Done" onPress={onClose} /></Col>;
  if (!p) return <Col gap={14}><T>{yes || no.length ? `That’s all of them. You added ${yes}.` : 'Nothing to suggest yet. This looks at places you’ve been to and loved, so rank a few and come back.'}</T><Button title="Done" onPress={onClose} /></Col>;
  return (
    <Col gap={14}>
      <Muted>{sure ? 'Places you’ve been to and liked that suit this list.' : 'We couldn’t tell what fits from the name, so these are places you’ve been to and liked.'} {left.length} to look at.</Muted>
      <PlacePhoto key={p.id} place={p} height={150} radius={24} />
      <View accessibilityLiveRegion="polite"><T v="heading">{p.name}</T><T>{factLine(p, true)}</T></View>
      <Row><Button kind="quiet" title="Skip" style={{ flex: 1 }} onPress={() => setNo([...no, p.id])} /><Button title="Add it" style={{ flex: 1.4 }} onPress={() => { editList(l.id, (x) => add(x, p.id)); setYes(yes + 1); }} /></Row>
    </Col>
  );
}

/** Pins past this many only cover each other up. */
const MOST_PINS = 40, ROOM = 0.018, NAMES = { back: 'Back to the pins' };
/** Where they are, a city at a time. */
export function ListMap({ l, places, cityId, onCity }: { l: Collection; places: Place[]; cityId: string; onCity: (id: string) => void }) {
  const { wide } = useLayout(), cities = useMemo(() => citiesOf(places), [places]), here = useMemo(() => places.filter((p) => p.cityId === cityId), [places, cityId]);
  const pins = useMemo(() => { const at = new Map(l.placeIds.map((id, i) => [id, i + 1])); return here.slice(0, MOST_PINS).map((p, i): Pin => ({ id: p.id, lat: p.lat, lng: p.lng, name: p.name, label: l.ranked ? String(at.get(p.id)) : '★', tone: l.ranked && !i ? 'hot' : 'soft' })); }, [here, l.placeIds, l.ranked]);
  const fit = useMemo(() => pins.flatMap((p) => [{ lat: p.lat - ROOM, lng: p.lng - ROOM }, { lat: p.lat + ROOM, lng: p.lng + ROOM }]), [pins]);
  return (
    <Col gap={12}>
      {cities.length > 1 && <Row wrap>{cities.map((c) => <Chip key={c} title={city(c).name} on={c === cityId} onPress={() => onCity(c)} />)}</Row>}
      <CityMap key={cityId} cityId={cityId} height={wide ? 400 : 280} pins={pins} fit={fit} names={NAMES} onPin={openPlace} />
      {here.length > MOST_PINS && <Muted>The map shows the first {MOST_PINS} of {here.length} here.</Muted>}
    </Col>
  );
}
