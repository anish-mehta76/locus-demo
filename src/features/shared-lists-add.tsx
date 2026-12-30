import { useDeferredValue, useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, cityOfPlace, hood, inCity, place, useCity } from '@/data';
import { findPlaces, NO_FILTERS } from '@/logic/find';
import type { Op, SharedItem, SharedList } from '@/logic/shared-lists';
import { useStore } from '@/store';
import { canShare } from '@/store/shared-lists';
import { Button, Col, Muted, Row, Segments, Sheet, T } from '@/ui/kit';
import { CityResults, Loading, SearchBox } from './shared';
import { PlaceTick } from './shared-lists-parts';

type Do = (op: Op) => void;
/** Add places by searching a city, or from the ones you've saved. */
export function AddPlaces({ list, me, open, onClose, act, remove, problem }: { list: SharedList; me: string; open: boolean; onClose: () => void; act: Do; remove: (it: SharedItem) => void; problem: string }) {
  return <Sheet open={open} onClose={onClose} title="Add places">{open && <Body list={list} me={me} act={act} remove={remove} problem={problem} />}</Sheet>;
}
function Body({ list, me, act, remove, problem }: { list: SharedList; me: string; act: Do; remove: (it: SharedItem) => void; problem: string }) {
  const wants = useStore((s) => s.wants), home = useStore((s) => s.homeHood), [from, setFrom] = useState<'search' | 'wants'>('search');
  const [cityId, setCity] = useState(() => list.cityId ?? (list.items.length ? city(cityOfPlace(list.items[list.items.length - 1].placeId)).id : hood(home).cityId)), [picking, setPicking] = useState(false), [cityQ, setCityQ] = useState(''), [q, setQ] = useState('');
  const { data, failed, retry } = useCity(cityId), asked = useDeferredValue(q), c = city(cityId);
  const found = useMemo(() => (data ? findPlaces(data.places, { ...NO_FILTERS, q: asked }, asked.trim() ? 'best' : 'known', { scoreOf: () => 6, hoodName: (id) => { const h = hood(id); return `${h.name} ${h.borough ?? ''}`; } }).list.slice(0, asked.trim() ? 15 : 8) : []), [data, asked]);
  const saved = wants.flatMap((id) => (canShare(id) ? place(id) ?? [] : [])).sort((a, b) => Number(b.cityId === cityId) - Number(a.cityId === cityId));
  const row = (id: string, withCity: boolean) => {
    const p = place(id)!, it = list.items.find((x) => x.placeId === id), stuck = !!it && it.by !== me && list.owner !== me;
    return <PlaceTick key={id} p={p} withCity={withCity} on={!!it} disabled={stuck} onPress={() => (it ? remove(it) : act({ do: 'add', place: id }))} />;
  };
  return (
    <>
      <Segments label="Add from" value={from} onChange={setFrom} options={[{ id: 'search', title: 'Search' }, { id: 'wants', title: 'Want to go' }]} />
      {!!problem && <T>{problem}</T>}
      {from === 'wants' ? (saved.length ? <View>{saved.map((p) => row(p.id, true))}</View> : <Muted>Nothing saved yet. Tap “Want to go” on a place and it shows up here.</Muted>)
        : picking ? <><SearchBox label="City" placeholder="Search for a city" value={cityQ} onChange={setCityQ} /><CityResults q={cityQ} onPick={(x) => { setCity(x.id); setPicking(false); setCityQ(''); }} /><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`Stay ${inCity(c)}`} onPress={() => setPicking(false)} /></View></>
          : <>
            <Row style={{ justifyContent: 'space-between' }}><T bold style={{ flexShrink: 1 }}>{c.name}</T><Button kind="plain" title="Another city" onPress={() => setPicking(true)} /></Row>
            {!canShare(`${cityId}~`) ? <T>The places here are made up, so they can’t go on a list with real friends.</T> : !data ? <Loading name={c.name} failed={failed} retry={retry} /> : <>
              <SearchBox label={`Search ${c.name}`} placeholder="Parks, jazz, a name" value={q} onChange={setQ} />
              {found.length ? <Col gap={2}>{!asked.trim() && <Muted>Well known here</Muted>}{found.map((p) => row(p.id, false))}</Col> : <Muted>Nothing by that name here. Try a shorter one, or another city.</Muted>}</>}
          </>}
    </>
  );
}
