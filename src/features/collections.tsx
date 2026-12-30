import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { isFull, LIMITS, newestFirst, newList } from '@/logic/collections';
import { useStore } from '@/store';
import { ListOrdered, Plus } from '@/ui/icons';
import { Button, Col, Input, Muted, Row, Sheet, T } from '@/ui/kit';
import { countLine, FULL, ListLine, NewListSheet, PickRow, useToggle } from './collections-parts';
import { Fold } from './places-panel';
import { SharedListPicker } from './shared-lists';

const FEW = 3;
/** On the You page. */
export function ListsFold(): React.ReactNode {
  const lists = useStore((s) => s.lists), [making, setMaking] = useState(false);
  return (
    <>
      <Fold title="Your lists" value={lists.length ? `${lists.length} ${lists.length === 1 ? 'list' : 'lists'}` : undefined}>
        {lists.length ? <View>{newestFirst(lists).slice(0, FEW).map((l) => <ListLine key={l.id} l={l} />)}</View> : <T>None yet. Make one for anything: date nights, hidden gems, weekend walks.</T>}
        <Row wrap gap={10}><Button kind="quiet" icon={Plus} title="New list" onPress={() => setMaking(true)} /><Button kind="quiet" title="See all" onPress={() => router.push('/lists')} /></Row>
      </Fold>
      <NewListSheet open={making} onClose={() => setMaking(false)} />
    </>
  );
}
/** On a place's page: put it on a list. */
export function AddToList({ id }: { id: string }): React.ReactNode {
  const n = useStore((s) => s.lists.filter((l) => l.placeIds.includes(id)).length), [open, setOpen] = useState(false);
  return (
    <>
      <Button kind="quiet" icon={ListOrdered} title={n ? `On ${n} of your lists` : 'Add to a list'} onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Add to a list"><Choices id={id} /></Sheet>
    </>
  );
}
function Choices({ id }: { id: string }) {
  const lists = useStore((s) => s.lists), save = useStore((s) => s.saveList), toggle = useToggle(), [title, setTitle] = useState('');
  const make = () => { if (!title.trim()) return; save(newList({ title, placeIds: [id] })); setTitle(''); };
  return (
    <Col gap={18}>
      {!!lists.length && <View>{newestFirst(lists).map((l) => { const on = l.placeIds.includes(id), full = !on && isFull(l); return <PickRow key={l.id} on={on} disabled={full} title={l.title} note={full ? `Full, at ${LIMITS.places} places` : countLine(l)} onPress={() => toggle(l.id, id)} />; })}</View>}
      {lists.length >= LIMITS.lists ? <Muted>{FULL}</Muted> : <Col gap={10}>
        <T v="item">{lists.length ? 'Or make a new one' : 'Make your first list'}</T>
        <Input label="New list name" placeholder="Best date nights, hidden gems…" value={title} onChangeText={setTitle} maxLength={LIMITS.title} returnKeyType="done" onSubmitEditing={make} />
        <Button kind="quiet" icon={Plus} title="Make it and add this place" disabled={!title.trim()} onPress={make} />
      </Col>}
      <SharedListPicker placeId={id} />
    </Col>
  );
}
