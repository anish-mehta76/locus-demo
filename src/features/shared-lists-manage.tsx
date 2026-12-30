import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ACCOUNTS } from '@/data/account';
import { arrivalUrl } from '@/data/arrivals';
import { hasPopup, send, whole } from '@/data/send';
import { LIMITS, type Op, type SharedList } from '@/logic/shared-lists';
import { useMutuals, useWorld } from '@/store';
import { blockPerson } from '@/store/friends';
import { letGo, newLink, refreshList } from '@/store/shared-lists';
import { Button, Chip, Col, Input, Muted, Row, Rule, Sheet, T } from '@/ui/kit';
import { DatesField, Face } from './shared-lists-parts';

type Do = (op: Op) => void;
const OFFLINE = 'That didn’t go through. Check your connection and try again.';
/** Who's on the list, and ways to bring more people in. */
export function PeopleSheet({ list, me, open, onClose, act, problem }: { list: SharedList; me: string; open: boolean; onClose: () => void; act: Do; problem: string }) {
  return <Sheet open={open} onClose={onClose} title="People">{open && <People list={list} me={me} act={act} problem={problem} />}</Sheet>;
}
function People({ list, me, act, problem }: { list: SharedList; me: string; act: Do; problem: string }) {
  const w = useWorld(), real = me !== 'me', mine = list.owner === me, [sure, setSure] = useState<{ id: string; how: 'remove' | 'block' } | null>(null), [said, setSaid] = useState(''), [show, setShow] = useState(''), [busy, setBusy] = useState(false);
  const mutual = useMutuals(), more = mutual.flatMap((id) => (list.people.some((p) => p.id === id) ? [] : w.user(id) ?? [])), full = list.people.length >= LIMITS.people;
  const share = async () => {
    const m = { text: `Help plan “${list.title}” with me. Add places, vote and leave notes.`, url: arrivalUrl({ to: 'list', code: list.code! }) }, how = await send(m);
    setSaid({ popup: '', copied: 'Link copied. Paste it to whoever’s coming.', failed: 'Copy it from here:' }[how]); setShow(how === 'failed' ? whole(m) : '');
  };
  const block = (id: string) => { setBusy(true); setSaid(''); blockPerson(id).then(() => { setSure(null); void refreshList(list.id); }, () => setSaid(OFFLINE)).finally(() => setBusy(false)); };
  return (
    <>
      {!!problem && <T>{problem}</T>}
      {list.people.map((p) => (
        <Col key={p.id} gap={6}>
          <Row gap={12}>
            <Face who={p} /><View style={{ flex: 1 }}><T v="item" lines={1}>{p.id === me ? 'You' : p.name}</T>{p.id === list.owner && <Muted>Owner</Muted>}</View>
            {p.id !== me && sure?.id !== p.id && <Row gap={16}>{mine && <Button kind="plain" title="Remove" onPress={() => setSure({ id: p.id, how: 'remove' })} />}{real && !w.friendIds.has(p.id) && <Button kind="plain" title="Block" onPress={() => setSure({ id: p.id, how: 'block' })} />}</Row>}
          </Row>
          {sure?.id === p.id && <Col gap={8}><Muted>{sure.how === 'remove' ? `${p.name}’s votes and notes go too. Places they added stay.${real ? ' The invite link changes, so the old one stops working.' : ''}` : 'You won’t see each other’s names, votes or notes on any list, and they can’t join yours.'}</Muted>
            <Row gap={18}><Button kind="plain" title={sure.how === 'remove' ? `Remove ${p.name}` : `Block ${p.name}`} disabled={busy} onPress={() => { if (sure.how === 'block') return block(p.id); act({ do: 'part', who: p.id }); setSure(null); }} /><Button kind="plain" title="Cancel" onPress={() => setSure(null)} /></Row></Col>}
        </Col>))}
      <Rule />
      {full ? <Muted>This list has all {LIMITS.people} people it can hold.</Muted> : <>
        <Col gap={8}><T v="item">Add a friend</T>{more.length ? <Row wrap>{more.map((u) => <Chip key={u.id} role="button" title={u.name} onPress={() => act({ do: 'join', who: { id: u.id, name: u.name } })} />)}</Row> : <Muted>{mutual.length ? 'All your friends are on it.' : 'Friends show up here once you follow each other.'}</Muted>}</Col>
        {list.code ? <Col gap={8}><T v="item">Send a link</T><Muted>Anyone with the link can join, see everything on the list and add to it.</Muted><View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title={hasPopup() ? 'Share link' : 'Copy link'} onPress={() => void share()} /></View></Col>
          : ACCOUNTS && <Col gap={4} style={{ alignItems: 'flex-start' }}><Muted>These friends are samples. Sign in to make a list with real ones and send them a link.</Muted><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /></Col>}
      </>}
      {!!said && <T bold>{said}</T>}{!!show && <T style={{ userSelect: 'text' }}>{show}</T>}
    </>
  );
}

/** The owner's settings, or a way out for everyone else. */
export function SettingsSheet({ list, me, open, onClose, act, problem }: { list: SharedList; me: string; open: boolean; onClose: () => void; act: Do; problem: string }) {
  return <Sheet open={open} onClose={onClose} title="List settings">{open && <Settings list={list} me={me} act={act} problem={problem} />}</Sheet>;
}
function Settings({ list, me, act, problem }: { list: SharedList; me: string; act: Do; problem: string }) {
  const mine = list.owner === me, real = me !== 'me', alone = list.people.length < 2, [title, setTitle] = useState(list.title), [sure, setSure] = useState<'leave' | 'delete' | null>(null), [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  const go = (how: 'leave' | 'delete') => { setBusy(true); setSaid(''); letGo(list.id, how).then(() => router.replace('/friends'), () => { setSaid(OFFLINE); setBusy(false); }); };
  const relink = () => { setBusy(true); setSaid(''); newLink(list.id).then((ok) => setSaid(ok ? 'New link made. The old one doesn’t work any more.' : 'Only the owner can do that.'), () => setSaid(OFFLINE)).finally(() => setBusy(false)); };
  const next = list.people.find((p) => p.id !== me);
  return (
    <>
      {!!problem && <T>{problem}</T>}
      {mine && <>
        <Col gap={8}><T v="item">Name</T><Input label="Name" value={title} maxLength={LIMITS.title} onChangeText={setTitle} />{!!title.trim() && title.trim() !== list.title && <View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="Save name" onPress={() => act({ do: 'rename', title: title.trim() })} /></View>}</Col>
        <DatesField starts={list.starts} days={list.days} onChange={(starts, days) => act({ do: 'dates', starts, days })} />
        <Muted>With fewer days, places on the ones you drop go back to “Not planned yet”.</Muted>
        {real && <Col gap={4} style={{ alignItems: 'flex-start' }}><T v="item">Invite link</T><Muted>Make a new one if the old link has gone further than you meant. People already here stay.</Muted><Button kind="plain" title="Make a new link" disabled={busy} onPress={relink} /></Col>}
        <Rule />
      </>}
      {!!said && <T>{said}</T>}
      {sure ? <Col gap={10}>
        <T>{sure === 'delete' ? `This deletes “${list.title}” for everyone, with its votes and notes. It can’t be undone.` : `Your votes and notes go with you. Places you added stay.${mine && next ? ` ${next.name} becomes the owner.` : ''}`}</T>
        <Button title={busy ? 'One moment…' : sure === 'delete' ? 'Delete the list' : 'Leave the list'} disabled={busy} onPress={() => go(sure)} /><Button kind="quiet" title="Keep it" disabled={busy} onPress={() => setSure(null)} />
      </Col> : <Row gap={20} wrap>{(!mine || (real && !alone)) && <Button kind="plain" title="Leave the list" onPress={() => setSure('leave')} />}{mine && <Button kind="plain" title="Delete the list" onPress={() => setSure('delete')} />}</Row>}
    </>
  );
}
