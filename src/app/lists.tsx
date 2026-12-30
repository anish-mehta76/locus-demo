import { useState } from 'react';
import { ListCard, NewListSheet, useAutoLists } from '@/features/collections-parts';
import { newestFirst } from '@/logic/collections';
import { useStore } from '@/store';
import { Plus } from '@/ui/icons';
import { Button, Col, Muted, Page, Row, Section, T } from '@/ui/kit';

/** Every list: the ones they made, then the ones that keep themselves. */
export default function Lists() {
  const lists = useStore((s) => s.lists), kept = useAutoLists(), [making, setMaking] = useState(false);
  return (
    <>
      <Page back max={860}>
        <Row wrap style={{ justifyContent: 'space-between' }}><Col gap={4} style={{ flexShrink: 1 }}><T v="title">Your lists</T><Muted>Only you can see these.</Muted></Col><Button icon={Plus} title="New list" onPress={() => setMaking(true)} /></Row>
        {lists.length ? <Row wrap gap={12} style={{ alignItems: 'stretch' }}>{newestFirst(lists).map((l) => <ListCard key={l.id} l={l} />)}</Row>
          : <T>You haven’t made one yet. A list can hold any kinds of place together: a bar, a bookstore and a walk by the river.</T>}
        <Section title="Built in"><Muted>These follow what you’ve been to, saved and ranked, so there’s nothing to edit. Rank three of a kind and it gets a top list.</Muted>
          <Row wrap gap={12} style={{ alignItems: 'stretch' }}>{kept.map((l) => <ListCard key={l.id} l={l} />)}</Row></Section>
      </Page>
      <NewListSheet open={making} onClose={() => setMaking(false)} />
    </>
  );
}
