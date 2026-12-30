import { useState } from 'react';
import { View } from 'react-native';
import { isFull, LIMITS, newestFirst, newList } from '@/logic/collections';
import { useStore } from '@/store';
import { ListOrdered, Plus } from '@/ui/icons';
import { Button, Col, Input, Muted, Sheet, T } from '@/ui/kit';
import { countLine, FULL, PickRow, useToggle } from './collections-parts';
import { SharedListPicker } from './shared-lists';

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
