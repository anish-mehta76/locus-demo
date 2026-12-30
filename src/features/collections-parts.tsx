import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { tagOf } from '@/config/tags';
import { city, cityData, cityOfPlace, loadCity, place } from '@/data';
import { add, autoLists, drop, droppedFrom, IDEAS, LIMITS, newList, putBack, suggest, type Dropped, type Liked, type Shown } from '@/logic/collections';
import { useStore } from '@/store';
import type { Collection, Place } from '@/types';
import { Art } from '@/ui/art';
import { Check, ChevronRight, ListOrdered, Plus } from '@/ui/icons';
import { Button, Chip, Col, Input, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { factLine, KindDot } from './shared';

export const many = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
export const countLine = (l: Pick<Collection, 'placeIds' | 'ranked'>) => `${many(l.placeIds.length)}${l.ranked ? ', ranked' : ''}`;
export const openList = (id: string, fill?: boolean) => router.push({ pathname: '/list/[id]', params: { id, ...(fill && { fill: '1' }) } });
/** Changes a list as it is right now, so two quick taps never undo each other. */
export function editList(id: string, change: (l: Collection) => Collection) {
  const s = useStore.getState(), l = s.lists.find((x) => x.id === id), next = l && change(l);
  if (next && next !== l) s.saveList(next);
}
/** Puts a place on a list or takes it off. Tapping twice puts it back where it was, with its line. */
export function useToggle() {
  const gone = useRef(new Map<string, Dropped>());
  return useCallback((listId: string, id: string) => editList(listId, (l) => {
    const key = `${listId}|${id}`, was = gone.current.get(key);
    if (l.placeIds.includes(id)) { gone.current.set(key, droppedFrom(l, id)); return drop(l, id); }
    return was ? putBack(l, was) : add(l, id);
  }), []);
}
export function useAutoLists(): Shown[] {
  const checkins = useStore((s) => s.checkins), wants = useStore((s) => s.wants), ranking = useStore((s) => s.ranking), when = useStore((s) => s.when), visits = useStore((s) => s.visits);
  return useMemo(() => autoLists({ checkins, wants, ranking, when, visits }, place), [checkins, wants, ranking, when, visits]);
}
export function useLiked(): Liked {
  const checkins = useStore((s) => s.checkins), ranking = useStore((s) => s.ranking), visits = useStore((s) => s.visits), favorites = useStore((s) => s.favorites), least = useStore((s) => s.least);
  return useMemo(() => ({ checkins, ranking, visits, favorites, least }), [checkins, ranking, visits, favorites, least]);
}
const missing = (key: string) => key.split('|').filter((c) => c && !cityData(city(c).id));
/** The places behind some ids. A list from another device can name a city that hasn't been opened here yet, so those load first. */
export function usePlaces(ids: string[]) {
  const key = [...new Set(ids.map(cityOfPlace))].sort().join('|'), [failed, setFailed] = useState(false), [, bump] = useState(0);
  const retry = useCallback(() => { setFailed(false); void Promise.allSettled(missing(key).map(loadCity)).then((r) => { setFailed(r.some((x) => x.status === 'rejected')); bump((n) => n + 1); }); }, [key]);
  useEffect(() => { if (missing(key).length) retry(); else setFailed(false); }, [key, retry]);
  const waiting = missing(key).length > 0;
  const rows = useMemo(() => ids.map((id) => ({ id, p: place(id), /** Loaded, and still not there. */ lost: !waiting && !failed && !place(id) })), [ids, waiting, failed]);
  return { rows, failed, waiting: waiting && !failed, retry };
}

/** A row to tick: on a list or not. */
export function PickRow({ on, title, note, onPress, disabled, p }: { on: boolean; title: string; note: string; onPress: () => void; disabled?: boolean; p?: Place }) {
  const t = useTheme(), Icon = on ? Check : Plus;
  return (
    <Press role="checkbox" selected={on} disabled={disabled} label={`${title}, ${note}`} onPress={onPress}>
      <Row gap={12} style={{ paddingVertical: 8 }}>
        {p && <KindDot kind={p.kind} size={40} />}
        <View style={{ flex: 1 }}><T v="item" lines={2}>{title}</T><Muted lines={2}>{note}</Muted></View>
        <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}><Icon size={17} color={on ? t.c.onAccent : t.c.ink} strokeWidth={2.6} /></View>
      </Row>
    </Press>
  );
}
export const PlacePick = ({ p, on, onPress, disabled }: { p: Place; on: boolean; onPress: () => void; disabled?: boolean }) => <PickRow p={p} on={on} title={p.name} note={factLine(p, true)} onPress={onPress} disabled={disabled} />;
export function ListLine({ l }: { l: Collection }) {
  const t = useTheme();
  return <Press label={`Open ${l.title}, ${countLine(l)}`} onPress={() => openList(l.id)}><Row gap={12} style={{ minHeight: 56 }}><View style={{ flex: 1 }}><T v="item" lines={2}>{l.title}</T><Muted>{countLine(l)}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>;
}
/** A list at a glance: a picture of what's first on it, and a dot for each sort of place inside. */
export function ListCard({ l }: { l: Collection }) {
  const t = useTheme(), { tablet } = useLayout(), places = l.placeIds.flatMap((id) => place(id) ?? []), first = places[0];
  const kinds = [...new Map(places.map((p) => [tagOf(p), p.kind])).values()].slice(0, 5);
  return (
    <Press label={`Open ${l.title}, ${countLine(l)}`} onPress={() => openList(l.id)} style={{ width: tablet ? '48.5%' : '100%', justifyContent: 'flex-start', borderRadius: t.radius, borderWidth: 1, borderColor: t.c.line, backgroundColor: t.c.card, overflow: 'hidden' }}>
      <View style={{ height: 84, backgroundColor: t.c.surface, alignItems: 'center', justifyContent: 'center' }}>{first ? <View style={{ width: '100%' }}><Art category={first.category} kind={first.kind} seed={first.id} height={84} /></View> : <ListOrdered size={26} color={t.c.muted} />}</View>
      <Col gap={2} style={{ padding: 16, paddingTop: kinds.length ? 0 : 16 }}>
        {!!kinds.length && <Row gap={0} style={{ marginTop: -19, marginBottom: 8, marginLeft: -3 }}>{kinds.map((k, i) => <View key={k} style={{ borderRadius: 22, borderWidth: 3, borderColor: t.c.card, backgroundColor: t.c.card, marginLeft: i ? -8 : 0 }}><KindDot kind={k} size={34} /></View>)}</Row>}
        <T v="item" lines={2}>{l.title}</T><Muted>{countLine(l)}</Muted>
      </Col>
    </Press>
  );
}

export const FULL = `That’s ${LIMITS.lists} lists, the most you can have. Delete one to make room.`;
export function NewListSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="New list"><NewList onClose={onClose} /></Sheet>;
}
function NewList({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState(''), [note, setNote] = useState(''), [ranked, setRanked] = useState(false), full = useStore((s) => s.lists.length >= LIMITS.lists), liked = useLiked();
  const fits = useMemo(() => suggest({ title, placeIds: [] }, liked, place), [title, liked]);
  const make = (fill?: boolean) => { const l = newList({ title, note, ranked }); useStore.getState().saveList(l); onClose(); openList(l.id, fill); };
  if (full) return <T>{FULL}</T>;
  return (
    <Col gap={14}>
      <Input label="List name" placeholder="Name your list" value={title} onChangeText={setTitle} maxLength={LIMITS.title} />
      <Col gap={8}><Muted>Or start with one of these</Muted><Row wrap>{IDEAS.map((x) => <Chip key={x.title} role="button" title={x.title} on={title === x.title} onPress={() => { setTitle(x.title); setRanked(x.ranked); }} />)}</Row></Col>
      <Input label="Note, optional" placeholder="Add a note (optional)" value={note} onChangeText={setNote} maxLength={LIMITS.note} multiline style={{ minHeight: 84, paddingTop: 16, textAlignVertical: 'top' }} />
      <Row wrap><Chip role="checkbox" title="Ranked, best first" on={ranked} onPress={() => setRanked(!ranked)} /></Row>
      <Button title="Make the list" disabled={!title.trim()} onPress={() => make()} />
      {!!title.trim() && fits.sure && !!fits.places.length && <Button kind="quiet" title="Make it and fill it with my places that fit" onPress={() => make(true)} />}
      <Muted>Only you can see your lists.</Muted>
    </Col>
  );
}
