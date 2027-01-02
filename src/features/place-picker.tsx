import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { hood, useCity } from '@/data';
import { startNear, useStartHere } from '@/data/location';
import { knowsTaste, placeIdeas, type Day, type Idea } from '@/logic/day-ideas';
import { searchPoints, warmSearch, type Found } from '@/logic/place-search';
import type { ScoreInput } from '@/logic/score';
import { useScoreInput } from '@/store';
import type { LatLng, StartPoint, Swipe } from '@/types';
import { CityMap, type Pin } from '@/ui/city-map';
import { BusFront, ChevronLeft, ChevronRight, Compass, House, MapPin, Sparkles, type LucideIcon } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { KindDot, SearchBox } from './shared';

const NO_SWIPES: Record<string, Swipe> = {}, NONE: Idea[] = [];
const ICON: Record<Found['icon'], LucideIcon> = { area: MapPin, station: BusFront, address: House, place: MapPin };
/** A dropped point, moved to the closest place on our map, the same way "where I am" is. Null when nothing is close. */
export const dropNear = (at: LatLng, cityId: string): StartPoint | null => { const p = startNear(at, cityId); return p && { ...p, id: 'drop' }; };

function Line({ icon: Icon, title, line, on, onPress, dot }: { icon: LucideIcon; title: string; line?: string; on?: boolean; onPress: () => void; dot?: Found['place'] }) {
  const t = useTheme();
  return (
    <Press label={line ? `${title}. ${line}` : title} selected={on} onPress={onPress} style={{ borderRadius: 18, paddingHorizontal: 8, marginHorizontal: -8, backgroundColor: on ? t.c.accentSoft : 'transparent' }}>
      <Row gap={12} style={{ minHeight: 56, paddingVertical: 6 }}>
        {dot ? <KindDot kind={dot.kind} size={38} /> : <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon size={17} color={t.c.ink} strokeWidth={2.2} /></View>}
        <View style={{ flex: 1 }}><T v="item" lines={1} style={{ fontSize: 16 }}>{title}</T>{!!line && <Muted lines={2}>{line}</Muted>}</View>
      </Row>
    </Press>
  );
}
/** On its own, because finding the closest place looks through the whole city and shouldn't happen on every letter typed. */
function HereLine({ cityId, role, on, onPick }: { cityId: string; role: 'start' | 'end'; on: boolean; onPick: (p: StartPoint) => void }) {
  const here = useStartHere(cityId);
  const note = here.note.startsWith('You’re not close') ? 'You’re not close to anything on this map. Pick a place instead.' : here.note;
  return <>
    <Line icon={Compass} title={here.asking ? 'Finding you…' : 'Where I am'} on={on} line={on && here.point ? here.point.name : undefined} onPress={() => { if (!here.asking) here.ask().then((p) => { if (p) onPick(p); }); }} />
    {!!note && <Muted>{note}</Muted>}
  </>;
}

/**
 * Where a day starts or ends. Everything it gives back is a place, a neighborhood or a station on our own map: a typed
 * address, a dropped point and where someone is standing all become the closest place, so nobody's door is saved or shared.
 */
export function PlacePicker({ cityId, role, value, onPick, day, near, hoodIds, score, onMap, mapHeight = 340 }: {
  cityId: string; role: 'start' | 'end'; /** What's chosen now. Null means wherever's best. */ value: StartPoint | null; onPick: (p: StartPoint | null) => void;
  /** Used to suggest places that are open and make sense at that hour. */ day: Day; /** The other end of the day, if it's chosen. */ near?: LatLng; /** Only suggest these neighborhoods. */ hoodIds?: string[];
  /** The page's own scoring, with who's coming and what they swiped. Worked out here when left out. */ score?: ScoreInput;
  /** The page already has a map behind this: called instead of opening one here. Turn its taps into a point with `dropNear`. */ onMap?: () => void; mapHeight?: number;
}) {
  const t = useTheme(), { data } = useCity(cityId), own = useScoreInput('mix', NO_SWIPES), input = score ?? own;
  const [typed, setTyped] = useState(''), q = useDeferredValue(typed), [map, setMap] = useState(false), [drop, setDrop] = useState<{ at: LatLng; point: StartPoint | null } | null>(null);
  const [ideas, setIdeas] = useState<Idea[] | null>(null), areas = hoodIds?.join(), nearLat = near?.lat, nearLng = near?.lng;
  const { weekday, start, end, travel } = day;
  useEffect(() => {
    if (!data) return;
    // After the sheet has drawn, so opening it is never held up.
    const id = setTimeout(() => setIdeas(placeIdeas(cityId, role, input, { weekday, start, end, travel }, { hoodIds: areas?.split(','), near: nearLat === undefined || nearLng === undefined ? undefined : { lat: nearLat, lng: nearLng } })), 60);
    return () => clearTimeout(id);
  }, [data, cityId, role, input, weekday, start, end, travel, areas, nearLat, nearLng]);
  useEffect(() => (data ? warmSearch(cityId) : undefined), [data, cityId]);
  const found = useMemo(() => (data && q.trim() ? searchPoints(cityId, q) : null), [data, cityId, q]);
  const dropped = useMemo((): Pin[] => { const p = drop?.point ?? (value && value.id !== 'here' ? value : null); return p ? [{ id: p.id, lat: p.lat, lng: p.lng, name: p.name, label: role === 'start' ? 'Start' : 'End', tone: 'ink' }] : []; }, [drop, value, role]);
  // Close in on the first tap, so a rough one from far out can be put right.
  const fit = useMemo(() => (drop?.point ? [-1, 1].map((k) => ({ lat: drop.point!.lat + k * 0.004, lng: drop.point!.lng + k * 0.005 })) : undefined), [drop]);
  const openMap = () => { if (onMap) onMap(); else setMap(true); }, verb = role === 'start' ? 'Start' : 'End';
  if (map) return (
    <GestureHandlerRootView style={{ flex: 0, gap: 12 }}>
      <View style={{ alignItems: 'flex-start' }}><Press label="Back to the list" onPress={() => { setMap(false); setDrop(null); }}><Row gap={2}><ChevronLeft size={20} color={t.c.ink} strokeWidth={2.4} /><T v="small" bold>Back to the list</T></Row></Press></View>
      <CityMap cityId={cityId} height={mapHeight} streets pins={dropped} fit={fit} onPoint={(at) => setDrop({ at, point: dropNear(at, cityId) })} names={{ back: 'Reset the map' }} />
      {drop?.point ? <>
        <Col gap={0}><T v="item">{drop.point.name[0].toUpperCase() + drop.point.name.slice(1)}</T><Muted>The closest place on our map to where you tapped. Tap again to move it.</Muted></Col>
        <Button title={`${verb} here`} onPress={() => onPick(drop.point)} />
      </> : <Muted>{drop ? 'There’s nothing on our map near there. Try closer to town.' : `Tap where the day should ${role === 'start' ? 'start' : 'end'}.`}</Muted>}
      <Muted>We keep the closest place, not the exact spot.</Muted>
    </GestureHandlerRootView>
  );
  return (
    <Col gap={10}>
      <SearchBox label={`Search for somewhere to ${role}`} placeholder="Place, neighborhood or address" value={typed} onChange={setTyped} />
      {found ? <Col gap={0}>
        {found.list.map((f) => <Line key={f.point.id + f.icon} icon={ICON[f.icon]} dot={f.icon === 'place' ? f.place : undefined} title={f.title} line={f.line} onPress={() => onPick(f.point)} />)}
        {found.lost && <Muted>We don’t know that address, or one close to it.</Muted>}
        {!found.list.length && !found.lost && <Muted>Nothing on our map matches that.</Muted>}
        {(!found.list.length || found.list.some((f) => f.icon === 'address')) && <Line icon={ChevronRight} title="Tap it on the map instead" onPress={openMap} />}
        {found.list.some((f) => f.icon === 'address') && <Muted>For an address, we keep the closest place, not the house number.</Muted>}
      </Col> : <>
        <Col gap={0}>
          <T v="item" style={{ marginBottom: 2 }}>Good places to {role}</T>
          {!knowsTaste(input) && <Muted style={{ marginBottom: 4 }}>Based on what’s well known here.</Muted>}
          {/* Room for four, so nothing jumps when they arrive. */}
          <View style={{ minHeight: ideas ? undefined : 224 }}>{(ideas ?? NONE).map((x) => <Line key={x.point.id} icon={x.icon === 'area' && x.personal ? Sparkles : ICON[x.icon]} dot={x.place} title={x.title} line={x.line} on={value?.id === x.point.id} onPress={() => onPick(x.point)} />)}</View>
        </Col>
        <View style={{ height: 1, backgroundColor: t.c.track }} />
        <Col gap={0}>
          <HereLine cityId={cityId} role={role} on={value?.id === 'here'} onPick={onPick} />
          <Line icon={MapPin} title="Choose on the map" line={value?.id === 'drop' ? value.name : undefined} on={value?.id === 'drop'} onPress={openMap} />
          <Line icon={ChevronRight} title={role === 'start' ? 'Wherever’s best' : 'Doesn’t matter'} on={!value} onPress={() => onPick(null)} />
        </Col>
        <Muted>Where you are and spots you tap become the closest place on our map. We never keep the exact spot.</Muted>
      </>}
    </Col>
  );
}
