import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { hood, place, useCity } from '@/data';
import { ROUTE } from '@/config/rules';
import { knowsTaste, mustIdeas, type Day, type MustIdea } from '@/logic/day-ideas';
import { searchPlaces, warmSearch } from '@/logic/place-search';
import type { ScoreInput } from '@/logic/score';
import { useScoreInput, useStore } from '@/store';
import type { Swipe } from '@/types';
import { Button, Chip, Col, Input, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { KindDot, SearchBox } from './shared';

const NO_SWIPES: Record<string, Swipe> = {}, SHOWN = 4;

export function GroupPicks({ cityId, ids, owners, change, day, hoodIds, score, ready }: {
  /** Open from the start and without its own heading, where this is all the page is for. */ ready?: boolean;
  cityId: string; ids: string[]; owners: Record<string, string>; change: (ids: string[], owners: Record<string, string>) => void;
  /** With this, ideas are only places open long enough to visit that day. */ day?: Day; /** Only suggest these neighborhoods. */ hoodIds?: string[]; /** The page's own scoring. Worked out here when left out. */ score?: ScoreInput;
}) {
  const t = useTheme(), [open, show] = useState(!!ready), [who, setWho] = useState('Me'), [q, search] = useState('');
  const [limit, setLimit] = useState(6);
  const people = [...new Set(['Me', ...ids.map(id => owners[id] || 'Me')])];
  const { data } = useCity(cityId), own = useScoreInput('mix', NO_SWIPES), input = score ?? own, been = useStore((x) => x.checkins), least = useStore((x) => x.least);
  const words = useDeferredValue(q), { list, total } = useMemo(() => (data ? searchPlaces(cityId, words, { limit, skip: new Set(ids) }) : { list: [], total: 0 }), [data, cityId, words, limit, ids]);
  // Once added, a place is never offered again here, even if it's taken back out.
  const [had, setHad] = useState<string[]>(ids), [ideas, setIdeas] = useState<MustIdea[]>([]), full = ids.length >= ROUTE.maxStops;
  const key = day && [day.weekday, day.start, day.end].join(), areas = hoodIds?.join();
  useEffect(() => { setHad((x) => (ids.every((id) => x.includes(id)) ? x : [...new Set([...x, ...ids])])); }, [ids]);
  useEffect(() => {
    if (!open || !data) return;
    // Worked out once the panel is up, and kept in order, so adding one doesn't shuffle the rest.
    const id = setTimeout(() => {
      const [weekday, start, end] = key?.split(',').map(Number) ?? [];
      setIdeas(mustIdeas(cityId, input, { day: key ? { weekday, start, end } : undefined, hoodIds: areas?.split(','), skip: new Set([...been, ...least]) }));
    }, 60);
    return () => clearTimeout(id);
  }, [open, data, cityId, input, key, areas, been, least]);
  useEffect(() => (open && data ? warmSearch(cityId) : undefined), [open, data, cityId]);
  const gone = new Set([...had, ...ids]), offered = ideas.filter((x) => !gone.has(x.place.id)).slice(0, SHOWN);
  const add = (id: string) => { change([...ids, id], { ...owners, [id]: who.trim() }); setWho(who.trim()); search(''); setLimit(6); };
  return <Col gap={10} style={!ready && { backgroundColor: t.c.card, borderRadius: t.radius, borderWidth: 1, borderColor: t.c.line, padding: 16 }}>
    {!ready && <Row gap={8}><View style={{ flex: 1 }}><T v="item">Everyone’s must-sees</T><Muted>{ids.length ? `Every plan includes all ${ids.length} ${ids.length === 1 ? 'pick' : 'picks'}.` : 'Add places for you and your friends.'}</Muted></View>
      <Button kind="quiet" title={open ? 'Done' : 'Add picks'} onPress={() => { show(!open); search(''); }} /></Row>}
    {ids.map(id => <Row key={id} gap={10}>
      <View style={{ flex: 1 }}><T bold>{place(id)?.name}</T><Muted>{owners[id] || 'Me'} · {hood(place(id)!.hoodId).name}</Muted></View>
      <Press label={'Remove ' + place(id)?.name} onPress={() => { const next = { ...owners }; delete next[id]; change(ids.filter(x => x !== id), next); }}><T v="small" bold>Remove</T></Press>
    </Row>)}
    {open && (full ? <Muted>This day has room for {ROUTE.maxStops} picks. Remove one to choose another.</Muted> : <>
      <T bold>Who’s picking?</T>
      <Row wrap gap={6}>{people.map(n => <Chip key={n} title={n} on={who === n} onPress={() => setWho(n)} />)}
        <Chip role="button" title="+ Friend" onPress={() => setWho('')} /></Row>
      {!people.includes(who) && <Input label="Friend’s name" placeholder="Friend’s name" value={who} maxLength={32} onChangeText={setWho} />}
      <SearchBox label="Search for a must-see" placeholder="Place, activity or neighborhood" value={q} onChange={s => { search(s); setLimit(6); }} />
      {!!q.trim() && words === q && !list.length && <Muted>No new matches in this city. Try a shorter name or a category.</Muted>}
      {list.map(p => <Press key={p.id} label={'Add ' + p.name} disabled={!who.trim()} onPress={() => add(p.id)}><Row gap={10}><KindDot category={p.category} kind={p.kind} /><View style={{ flex: 1 }}><T bold>{p.name}</T>
        <Muted>{hood(p.hoodId).name} · {p.address || p.kind} · {p.minutes} min</Muted></View><T bold>＋</T></Row></Press>)}
      {total > limit && <Button kind="plain" title="More places" onPress={() => setLimit(limit + 10)} />}
      {!q.trim() && offered.length > 0 && <Col gap={8}>
        <T bold>{knowsTaste(input) ? 'Ideas for you' : 'Worth seeing here'}</T>
        {offered.map(({ place: p, line }) => <Press key={p.id} label={`Add ${p.name}. ${line}`} disabled={!who.trim()} onPress={() => add(p.id)}><Row gap={10}><KindDot category={p.category} kind={p.kind} /><View style={{ flex: 1 }}><T bold lines={2}>{p.name}</T>
          <Muted lines={2}>{hood(p.hoodId).name}. {line}</Muted></View><T bold>＋</T></Row></Press>)}
      </Col>}
    </>)}
  </Col>;
}
