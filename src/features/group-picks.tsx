import { tourUrl } from '@/logic/games';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityData, hood, place } from '@/data';
import { ROUTE } from '@/config/rules';
import { Button, Chip, Col, Input, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { KindDot, SearchBox } from './shared';

const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().trim();

export function GroupPicks({ cityId, ids, owners, change }: {
  cityId: string; ids: string[]; owners: Record<string, string>; change: (ids: string[], owners: Record<string, string>) => void;
}) {
  const t = useTheme(), [open, show] = useState(false), [who, setWho] = useState('Me'), [q, search] = useState('');
  const [limit, setLimit] = useState(6);
  const people = [...new Set(['Me', ...ids.map(id => owners[id] || 'Me')])];
  const results = useMemo(() => {
    const key = clean(q).replace(/\b(zoos|aquariums)\b/g, s => s.slice(0, -1));
    if (!key) return [];
    const words = key.split(/\s+/);
    const seen = new Set(ids);
    return (cityData(cityId)?.places ?? []).flatMap(p => {
      if (seen.has(p.id)) return [];
      const name = clean(p.name);
      const text = name + ' ' + clean([p.kind, tourUrl(p) ? 'stadium tours ballpark' : '', ...(p.more?.cuisine ?? []), p.kind === 'coffee' ? 'coffee shop cafe' : '', hood(p.hoodId).name, p.address].join(' '));
      if (!words.every(w => text.includes(w))) return [];
      seen.add(p.id);
      return [{ p, rank: name === key ? 20 : name.startsWith(key) ? 10 : name.includes(key) ? 5 : p.fame }];
    }).sort((a, b) => b.rank - a.rank);
  }, [q, cityId, ids]);
  return <Col gap={10} style={{ backgroundColor: t.c.card, borderRadius: t.radius, borderWidth: 1, borderColor: t.c.line, padding: 16 }}>
    <Row gap={8}><View style={{ flex: 1 }}><T v="item">Everyone’s must-sees</T><Muted>{ids.length ? `Every plan includes all ${ids.length} ${ids.length === 1 ? 'pick' : 'picks'}.` : 'Add places for you and your friends.'}</Muted></View>
      <Button kind="quiet" title={open ? 'Done' : 'Add picks'} onPress={() => { show(!open); search(''); }} /></Row>
    {ids.map(id => <Row key={id} gap={10}>
      <View style={{ flex: 1 }}><T bold>{place(id)?.name}</T><Muted>{owners[id] || 'Me'} · {hood(place(id)!.hoodId).name}</Muted></View>
      <Press label={'Remove ' + place(id)?.name} onPress={() => { const next = { ...owners }; delete next[id]; change(ids.filter(x => x !== id), next); }}><T v="small" bold>Remove</T></Press>
    </Row>)}
    {open && (ids.length >= ROUTE.maxStops ? <Muted>This day has room for {ROUTE.maxStops} picks. Remove one to choose another.</Muted> : <>
      <T bold>Who’s picking?</T>
      <Row wrap gap={6}>{people.map(n => <Chip key={n} title={n} on={who === n} onPress={() => setWho(n)} />)}
        <Chip role="button" title="+ Friend" onPress={() => setWho('')} /></Row>
      {!people.includes(who) && <Input label="Friend’s name" placeholder="Friend’s name" value={who} maxLength={32} onChangeText={setWho} />}
      <SearchBox label="Search for a must-see" placeholder="Place, activity or neighborhood" value={q} onChange={s => { search(s); setLimit(6); }} />
      {!!q.trim() && !results.length && <Muted>No new matches in this city. Try a shorter name or a category.</Muted>}
      {results.slice(0, limit).map(({ p }) => <Press key={p.id} label={'Add ' + p.name} disabled={!who.trim()} onPress={() => {
        change([...ids, p.id], { ...owners, [p.id]: who.trim() }); setWho(who.trim()); search(''); setLimit(6);
      }}><Row gap={10}><KindDot category={p.category} kind={p.kind} /><View style={{ flex: 1 }}><T bold>{p.name}</T>
        <Muted>{hood(p.hoodId).name} · {p.address || p.kind} · {p.minutes} min</Muted></View><T bold>＋</T></Row></Press>)}
      {results.length > limit && <Button kind="plain" title="More places" onPress={() => setLimit(limit + 10)} />}
    </>)}
  </Col>;
}
