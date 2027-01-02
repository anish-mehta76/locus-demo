import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { city } from '@/data';
import { cityIn } from '@/logic/find-city';
import { LIMITS, type Op } from '@/logic/shared-lists';
import { useMutuals, useWorld } from '@/store';
import { canShare, change, refreshLists, startList, undoFor, useMe, useMyLists } from '@/store/shared-lists';
import { Button, Chip, Col, Input, Muted, Row, Sheet, T } from '@/ui/kit';
import { CityResults, SearchBox } from './shared';
import { DatesField, namesLine, TickRow } from './shared-lists-parts';

const openList = (id: string) => router.push({ pathname: '/shared-list/[id]', params: { id } });
/** Starting one, maybe with somebody already ticked. */
export function StartList({ open, onClose, with: picked }: { open: boolean; onClose: () => void; with?: string }) {
  return <Sheet open={open} onClose={onClose} title="Build a list together">{open && <StartForm picked={picked} done={(id) => { onClose(); setTimeout(() => openList(id), 0); }} />}</Sheet>;
}
function StartForm({ done, picked }: { done: (id: string) => void; picked?: string }) {
  const w = useWorld(), real = useMe() !== 'me', friends = useMutuals().flatMap((id) => w.user(id) ?? []);
  const [title, setTitle] = useState(''), [chosen, setCity] = useState<string | null | undefined>(), [q, setQ] = useState(''), [starts, setStarts] = useState<string | null>(null), [days, setDays] = useState(1), [who, setWho] = useState<string[]>(picked ? [picked] : []);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  // "Chicago weekend" already says where, until they say otherwise.
  const cityId = chosen === undefined ? cityIn(title)?.id ?? null : chosen;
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
