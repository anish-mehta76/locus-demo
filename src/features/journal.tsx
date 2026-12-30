import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { dayLabel, narrow, timeline } from '@/logic/journal';
import { useStore } from '@/store';
import { BookOpen, ChevronRight, Pencil } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { EntrySheet, type Writing } from './journal-editor';
import { OutingCard } from './journal-outing';
import { Fold } from './places-panel';
import { KindDot, openPlace } from './shared';

/** Everywhere they've been and what they wrote, newest first. Or one place's part of it. */
export function useTimeline(only?: string) {
  const checkins = useStore((s) => s.checkins), visits = useStore((s) => s.visits), journal = useStore((s) => s.journal);
  return useMemo(() => timeline({ checkins, visits, journal }, only), [checkins, visits, journal, only]);
}
const LATEST = 3;
/** On the You page. */
export function JournalFold(): ReactNode {
  const t = useTheme(), all = useTimeline(), list = useMemo(() => narrow(all, place), [all]);
  return (
    <Fold title="Your journal" value={list.length ? `${list.length} ${list.length === 1 ? 'visit' : 'visits'}` : undefined}>
      {list.length ? <View>{list.slice(0, LATEST).map((x) => { const p = place(x.placeId)!, e = x.entries[0], day = x.at === null ? 'No date saved' : dayLabel(x.at), line = e?.note || e?.best?.join(', '); return (
        <Press key={x.key} role="link" label={`${p.name}, ${day}`} onPress={() => openPlace(p.id)}><Row gap={12} style={{ paddingVertical: 8 }}><KindDot kind={p.kind} /><View style={{ flex: 1 }}><T v="item" lines={1}>{p.name}</T><Muted lines={2}>{day}{line ? `. ${line}` : ''}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>); })}</View>
        : <T>Meals, shows, walks, museums: everywhere you go lands here. Open a place you’ve been to and tap “Write about a visit”.</T>}
      <Button kind="quiet" icon={BookOpen} title="Open your journal" onPress={() => router.push('/journal')} />
    </Fold>
  );
}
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
