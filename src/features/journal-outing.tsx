import { useState } from 'react';
import { View } from 'react-native';
import { categoryOf, city, hood, place } from '@/data';
import { companions, dayLabel, longDay, type Outing } from '@/logic/journal';
import { scoreOf } from '@/logic/ranking';
import { useStore } from '@/store';
import { usePeople } from '@/store/people';
import { sampleUser } from '@/data/people';
import type { Entry, Place } from '@/types';
import { Pencil, ThumbsDown, ThumbsUp, Users } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Score, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import type { Writing } from './journal-editor';
import { MyPhotos } from './my-photos';
import { KindDot, kindLine, openPlace } from './shared';

const LONG = 260;
/** A name for a friend's id, real or sample, or nothing if they're no longer around. */
export function useNameOf() {
  const real = useStore((s) => !!s.account), users = usePeople((s) => s.users);
  return (id: string) => (real ? users[id] : sampleUser(id))?.name;
}
/** "Bob", "Bob and Ana", "Bob, Ana and Mei" */
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** One outing: the place on the timeline, or only the day on the place's own page. */
export function OutingCard({ outing, withPlace, onWrite }: { outing: Outing; withPlace?: boolean; onWrite: (w: Writing) => void }) {
  const t = useTheme(), p = place(outing.placeId), ranking = useStore((s) => s.ranking);
  if (!p) return null;
  const { at, entries } = outing, day = at === null ? 'No date saved' : dayLabel(at), write = () => onWrite({ placeId: p.id, at: at ?? undefined });
  return (
    <View style={{ gap: 10, paddingVertical: 14, borderTopWidth: 1, borderColor: t.c.line }}>
      {withPlace ? <OutingHead p={p} day={day} label={at === null ? day : longDay(at)} score={scoreOf(ranking, p.id, categoryOf)} />
        : <Row style={{ justifyContent: 'space-between', minHeight: 30 }}><T v="item" style={{ flexShrink: 1 }}>{day}</T>{!entries.length && <Button kind="plain" title="Write about it" onPress={write} />}</Row>}
      {entries.map((e) => <EntryView key={e.id} e={e} onEdit={() => onWrite({ placeId: p.id, entry: e })} />)}
      {withPlace && !entries.length && <View style={{ alignItems: 'flex-start', marginLeft: 58, marginTop: -8 }}><Button kind="plain" title="Write about it" onPress={write} /></View>}
    </View>
  );
}
function OutingHead({ p, day, label, score }: { p: Place; day: string; label: string; score: number | null }) {
  return <Press role="link" label={`${p.name}, ${label}`} onPress={() => openPlace(p.id)}><Row gap={12}><KindDot kind={p.kind} /><View style={{ flex: 1 }}><T v="item" lines={2}>{p.name}</T><Muted lines={2}>{day}. {kindLine(p)}, {hood(p.hoodId).name}, {city(p.cityId).name}</Muted></View>{score !== null && <Score score={score} size={40} />}</Row></Press>;
}
function EntryView({ e, onEdit }: { e: Entry; onEdit: () => void }) {
  const t = useTheme(), nameOf = useNameOf(), [all, setAll] = useState(false), long = (e.note?.length ?? 0) > LONG, who = companions(e, nameOf).map((c) => c.name), Again = e.again ? ThumbsUp : ThumbsDown;
  return (
    <Col gap={8} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}>
      {!!e.note && <T>{long && !all ? `${e.note.slice(0, LONG).trimEnd()}…` : e.note}</T>}
      {long && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={all ? 'Show less' : 'Read the rest'} onPress={() => setAll(!all)} /></View>}
      {!!e.best?.length && <T v="small"><T v="small" bold>Stood out: </T>{e.best.join(', ')}</T>}
      {!!who.length && <T v="small"><T v="small" bold>With </T>{listed(who)}</T>}
      {e.again !== undefined && <Row gap={6}><Again size={15} color={t.c.ink} strokeWidth={2.4} /><T v="small">{e.again ? 'Would go back' : 'Wouldn’t go back'}</T></Row>}
      {!!e.photos?.length && <MyPhotos ids={e.photos} />}
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>{e.shared && <Row gap={6}><Users size={14} color={t.c.muted} /><Muted style={{ flexShrink: 1 }}>For followers too, while you share activity</Muted></Row>}</View>
        <Button kind="plain" icon={Pencil} title="Edit" onPress={onEdit} />
      </Row>
    </Col>
  );
}
