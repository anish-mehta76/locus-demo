import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { city } from '@/data';
import { LIMITS, type Op } from '@/logic/shared-lists';
import { useMutuals, useWorld } from '@/store';
import { canShare, change, refreshLists, startList, undoFor, useMe, useMyLists } from '@/store/shared-lists';
import { ChevronRight, Users } from '@/ui/icons';
import { Button, Chip, Col, Input, Muted, Press, Row, Section, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { CityResults, SearchBox } from './shared';
import { DatesField, Faces, namesLine, TickRow } from './shared-lists-parts';

const openList = (id: string) => router.push({ pathname: '/shared-list/[id]', params: { id } });
/** On the Friends page: lists made with other people. */
export function SharedListsCard() {
  const t = useTheme(), me = useMe(), { lists, failed } = useMyLists(), [making, setMaking] = useState(false);
  useFocusEffect(useCallback(() => { void refreshLists(); }, [me])); // eslint-disable-line react-hooks/exhaustive-deps -- again for a different account
  return (
    <Section title="Shared lists">
      {!lists ? (failed ? <Col gap={8} style={{ alignItems: 'flex-start' }}><T>We couldn’t load your shared lists.</T><Button kind="quiet" title="Try again" onPress={() => void refreshLists()} /></Col> : <Muted>Finding your lists…</Muted>)
        : !lists.length ? <Muted>Plan a trip or a weekend with friends. Everyone adds places, votes and leaves notes, then you sort them into days.</Muted>
          : <View>{lists.map((l) => (
            <Press key={l.id} label={`Open ${l.title}, ${l.places.length} ${l.places.length === 1 ? 'place' : 'places'}`} onPress={() => openList(l.id)}>
              <Row gap={12} style={{ paddingVertical: 10 }}>
                <View style={{ flex: 1 }}><T v="item" lines={2}>{l.title}</T><Muted lines={2}>{[l.cityId && city(l.cityId).name, `${l.places.length} ${l.places.length === 1 ? 'place' : 'places'}`, namesLine(l.people, me)].filter(Boolean).join('. ')}</Muted></View>
                <Faces people={l.people} size={32} most={3} /><ChevronRight size={18} color={t.c.muted} />
              </Row>
            </Press>))}</View>}
      <View style={{ alignItems: 'flex-start' }}><Button kind="quiet" icon={Users} title="Start a shared list" onPress={() => setMaking(true)} /></View>
      <Sheet open={making} onClose={() => setMaking(false)} title="Start a shared list">{making && <StartForm done={(id) => { setMaking(false); openList(id); }} />}</Sheet>
    </Section>
  );
}
function StartForm({ done }: { done: (id: string) => void }) {
  const w = useWorld(), real = useMe() !== 'me', friends = useMutuals().flatMap((id) => w.user(id) ?? []);
  const [title, setTitle] = useState(''), [cityId, setCity] = useState<string | null>(null), [q, setQ] = useState(''), [starts, setStarts] = useState<string | null>(null), [days, setDays] = useState(1), [who, setWho] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const go = () => {
    setBusy(true); setProblem('');
    startList({ title: title.trim(), cityId, starts, days, friends: friends.filter((f) => who.includes(f.id)).map((f) => ({ id: f.id, name: f.name })) })
      .then((id) => (id ? done(id) : setProblem(`That list couldn’t be made. You can have up to ${LIMITS.owned} of your own, so you may need to delete one first.`)), () => setProblem('That didn’t go through. Check your connection and try again.')).finally(() => setBusy(false));
  };
  return (
    <>
      <Input label="Name" placeholder="Long weekend in Chicago" value={title} maxLength={LIMITS.title} onChangeText={setTitle} />
      <Col gap={8}><T v="item">Where? <Muted>Optional</Muted></T>
        {cityId ? <Row style={{ justifyContent: 'space-between' }}><T>{city(cityId).name}</T><Button kind="plain" title="Change" onPress={() => setCity(null)} /></Row>
          : <><SearchBox label="City" placeholder="Search for a city" value={q} onChange={(x) => { setQ(x); setProblem(''); }} /><CityResults q={q} onPick={(c) => { if (real && c.id === 'shanghai') return setProblem('The places in Shanghai are made up, so they can’t go on a list with real friends.'); setCity(c.id); setQ(''); }} /></>}</Col>
      <DatesField starts={starts} days={days} onChange={(s, n) => { setStarts(s); setDays(n); }} />
      <Col gap={8}><T v="item">With</T>
        {friends.length ? <Row wrap>{friends.map((f) => <Chip key={f.id} role="checkbox" title={f.name} on={who.includes(f.id)} onPress={() => setWho(who.includes(f.id) ? who.filter((x) => x !== f.id) : who.length < LIMITS.people - 1 ? [...who, f.id] : who)} />)}</Row> : <Muted>Friends show up here once you follow each other. {real ? 'You can send a link once the list is made.' : 'Add one on this page first.'}</Muted>}
        <Muted>{real ? 'Everyone on a list sees each other’s names, votes and notes.' : 'These friends are samples. They’ll add a few places and votes, and it all stays on this device.'}</Muted></Col>
      {!!problem && <T>{problem}</T>}
      <Button title={busy ? 'One moment…' : 'Start the list'} disabled={busy || !title.trim()} onPress={go} />
    </>
  );
}
/** Inside the "Add to a list" sheet: the shared lists this place could go on. */
export function SharedListPicker({ placeId }: { placeId: string }): React.ReactNode {
  const me = useMe(), { lists } = useMyLists(), [problem, setProblem] = useState(''), [taken, setTaken] = useState<Record<string, Op>>({});
  useEffect(() => { void refreshLists(); }, [me]);
  if (!lists?.length || !canShare(placeId)) return null;
  return (
    <Col gap={4}>
      <T v="item">Shared lists</T>
      {lists.map((l) => {
        const on = l.places.includes(placeId), stuck = on && !l.owner && !l.mine.includes(placeId);
        return <TickRow key={l.id} title={l.title} line={stuck ? 'Added by someone else' : namesLine(l.people, me)} on={on} disabled={stuck} onPress={() => {
          setProblem('');
          if (on) setTaken({ ...taken, [l.id]: undoFor(l, placeId) });
          // Ticking it again brings back the votes and notes it had.
          void change(l.id, on ? { do: 'remove', place: placeId } : taken[l.id] ?? { do: 'add', place: placeId }).then(setProblem);
          if (!on) setTaken(({ [l.id]: _, ...rest }) => rest);
        }} />;
      })}
      {!!problem && <T>{problem}</T>}
    </Col>
  );
}
