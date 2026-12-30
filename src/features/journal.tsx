import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { timeline } from '@/logic/journal';
import { useStore } from '@/store';
import { Pencil } from '@/ui/icons';
import { Button, Col, Section } from '@/ui/kit';
import { EntrySheet, type Writing } from './journal-editor';
import { OutingCard } from './journal-outing';

/** Everywhere they've been and what they wrote, newest first. Or one place's part of it. */
export function useTimeline(only?: string) {
  const checkins = useStore((s) => s.checkins), visits = useStore((s) => s.visits), journal = useStore((s) => s.journal);
  return useMemo(() => timeline({ checkins, visits, journal }, only), [checkins, visits, journal, only]);
}
const LATEST = 3;
/** On a place's page: every visit to it, and a way to write one up. */
export function VisitLog({ id }: { id: string }): ReactNode {
  const list = useTimeline(id), [writing, setWriting] = useState<Writing | null>(null), [all, setAll] = useState(false), shown = all ? list : list.slice(0, LATEST);
  const write = <Button kind="quiet" icon={Pencil} title="Write about a visit" onPress={() => setWriting({ placeId: id })} />;
  return (
    <>
      {list.length ? <Section title="Your visits">
        <View>{shown.map((x) => <OutingCard key={x.key} outing={x} onWrite={setWriting} />)}</View>
        <Col gap={10}>{list.length > shown.length && <Button kind="plain" title={`Show all ${list.length} visits`} onPress={() => setAll(true)} />}{write}</Col>
      </Section> : write}
      {writing && <EntrySheet writing={writing} onClose={() => setWriting(null)} />}
    </>
  );
}
