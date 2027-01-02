import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { city, place } from '@/data';
import { send, whole } from '@/data/send';
import { editList, many, useAutoLists, usePlaces } from '@/features/collections-parts';
import { AddPlaces, ListMap, SuggestSheet } from '@/features/collections-sheets';
import { factLine, PlaceRow } from '@/features/shared';
import { drop, droppedFrom, LIMITS, listText, move, putBack, renote, retitle, setLine, type Dropped, type Shown } from '@/logic/collections';
import { citiesOf } from '@/logic/visits';
import { useStore } from '@/store';
import type { Collection, Place } from '@/types';
import { ArrowDown, ArrowUp, ChevronRight, Lock, Pencil, Plus, Share2, Sparkles, Trash2, X } from '@/ui/icons';
import { Button, Chip, Col, IconButton, Input, Muted, Page, Row, Section, Sheet, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

const FIRST = 30;
/** One list. The built-in ones open here too, by their own ids, and can't be edited. */
export default function ListPage() {
  const { id, fill } = useLocalSearchParams<{ id: string; fill?: string }>(), own = useStore((s) => s.lists.find((l) => l.id === id)), kept = useAutoLists();
  const l = useMemo((): Shown | undefined => (own ? { ...own, kind: 'own' } : kept.find((x) => x.id === id)), [own, kept, id]);
  if (!l) return <Page back><T v="title">That list isn’t here</T><T>It may have been deleted.</T><View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="See your lists" onPress={() => router.replace('/lists')} /></View></Page>;
  return <Details key={l.id} l={l} fill={fill === '1' && l.kind === 'own' && !l.placeIds.length} />;
}
const EMPTY: Record<Shown['kind'], string> = { own: 'Nothing on it yet. Add any kind of place.', been: 'Nowhere yet. Open a place you’ve been to and tap “Been here”.', want: 'Nothing saved yet. Open any place and tap “Want to go”.', top: 'Nothing ranked yet.' };

function Details({ l, fill }: { l: Shown; fill: boolean }) {
  const t = useTheme(), still = useStill(), mine = l.kind === 'own', { rows, failed, waiting, retry } = usePlaces(l.placeIds);
  const [editing, setEditing] = useState(false), [sheet, setSheet] = useState<'add' | 'fits' | 'delete' | null>(fill ? 'fits' : null), [gone, setGone] = useState<(Dropped & { name: string }) | null>(null), [all, setAll] = useState(false), [picked, setPicked] = useState<string>(), [said, setSaid] = useState(''), [plain, setPlain] = useState('');
  const places = useMemo(() => rows.flatMap((r) => r.p ?? []), [rows]), cities = useMemo(() => citiesOf(places), [places]), cityId = picked && cities.includes(picked) ? picked : cities[0], first = places.find((p) => p.cityId === cityId);
  const shown = all ? rows : rows.slice(0, FIRST);
  const remove = (id: string) => { setGone({ ...droppedFrom(l, id), name: place(id)?.name ?? 'That place' }); editList(l.id, (x) => drop(x, id)); };
  const undo = () => { if (gone) editList(l.id, (x) => putBack(x, gone)); setGone(null); };
  const share = async () => {
    const message = { text: listText(l, place, (p) => factLine(p, true)) }, how = await send(message);
    setSaid({ popup: '', copied: 'List copied. Paste it anywhere.', failed: 'Copy it from here:' }[how]); setPlain(how === 'failed' ? whole(message) : '');
  };
  // Leave first: once it's deleted there's nothing to show here.
  const remover = () => { setSheet(null); if (router.canGoBack()) router.back(); else router.replace('/lists'); useStore.getState().removeList(l.id); };
  return (
    <>
      <Page back max={760} footer={gone ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, paddingLeft: 16 }}><Row gap={4}><T style={{ flex: 1 }} lines={2}>Took off {gone.name}.</T><Button kind="plain" title="Undo" onPress={undo} style={{ paddingHorizontal: 12 }} /><IconButton icon={X} label="Dismiss" fill="transparent" size={44} onPress={() => setGone(null)} /></Row></View> : undefined}>
        {editing ? <About l={l} onDelete={() => setSheet('delete')} /> : <Col gap={8}>
          <T v="title">{l.title}</T>
          {!!l.note && <T>{l.note}</T>}
          <Row gap={6}>{mine && <Lock size={14} color={t.c.muted} />}<Muted style={{ flexShrink: 1 }}>{many(l.placeIds.length)}{l.ranked ? ', best first' : ''}. {mine ? 'Only you can see this list.' : 'Built in, and kept up to date for you.'}</Muted></Row>
        </Col>}
        <Row wrap gap={10}>
          {mine && <Button icon={Plus} title="Add places" onPress={() => setSheet('add')} />}
          {mine && <Button kind="quiet" icon={editing ? undefined : Pencil} title={editing ? 'Done' : 'Edit'} onPress={() => { setEditing(!editing); setGone(null); }} />}
          {mine && <Button kind="quiet" icon={Sparkles} title="Suggest places that fit" onPress={() => setSheet('fits')} />}
          {!!places.length && !waiting && !failed && !editing && <Button kind="quiet" icon={Share2} title="Share as text" onPress={share} />}
        </Row>
        {!!said && <Col gap={6}><T bold>{said}</T>{!!plain && <T style={{ userSelect: 'text' }}>{plain}</T>}</Col>}
        {failed && <Row wrap style={{ justifyContent: 'space-between' }}><T>Some of these places didn’t load. Check your connection.</T><Button kind="quiet" title="Try again" onPress={retry} /></Row>}
        {waiting && <Muted>Loading these places…</Muted>}
        {rows.length ? <Col gap={10}>
          <View>{shown.map(({ id, p, lost }, i) => (
            <Animated.View key={id} layout={still ? undefined : LinearTransition.duration(MOTION.slow)}>
              {editing ? (p || lost) && <EditRow l={l} id={id} p={p} i={i} onRemove={() => remove(id)} />
                : p ? <><PlaceRow place={p} n={l.ranked ? i + 1 : undefined} withCity={cities.length > 1} right={<ChevronRight size={18} color={t.c.muted} />} />{!!l.notes[id] && <T style={{ paddingLeft: 58, paddingBottom: 10 }}>{l.notes[id]}</T>}</>
                  : lost ? <Muted style={{ paddingVertical: 12 }}>A place that’s no longer on the map{mine ? '. Tap Edit to take it off.' : ''}</Muted> : null}
            </Animated.View>))}</View>
          {rows.length > shown.length && <Button kind="quiet" title={`Show all ${rows.length}`} onPress={() => setAll(true)} />}
        </Col> : <T>{EMPTY[l.kind]}</T>}
        {!!cityId && !editing && <Section title="On the map">
          <ListMap l={l} places={places} cityId={cityId} onCity={setPicked} />
          {first && <View style={{ alignItems: 'flex-start' }}><Button kind="quiet" icon={Sparkles} title={`Plan a day around ${first.name}`} onPress={() => router.push({ pathname: '/plan', params: { to: city(first.cityId).id, around: first.id } })} /></View>}
        </Section>}
      </Page>
      {mine && <>
        <AddPlaces l={l} open={sheet === 'add'} onClose={() => setSheet(null)} />
        <SuggestSheet l={l} open={sheet === 'fits'} onClose={() => setSheet(null)} />
        <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title="Delete this list?">
          <T>“{l.title}” goes for good. The places on it stay in Been and Want to go.</T>
          <Button icon={Trash2} title="Delete the list" onPress={remover} /><Button kind="quiet" title="Keep it" onPress={() => setSheet(null)} />
        </Sheet>
      </>}
    </>
  );
}
/** Name, note and ranking. Saved as they type, so there's nothing to lose by leaving. */
function About({ l, onDelete }: { l: Collection; onDelete: () => void }) {
  const [title, setTitle] = useState(l.title), [note, setNote] = useState(l.note ?? '');
  return (
    <Col gap={12}>
      <Input label="List name" value={title} maxLength={LIMITS.title} onChangeText={(x) => { setTitle(x); editList(l.id, (y) => retitle(y, x)); }} onBlur={() => { if (!title.trim()) setTitle(l.title); }} />
      <Input label="Note about the list" placeholder="Add a note (optional)" value={note} maxLength={LIMITS.note} multiline onChangeText={(x) => { setNote(x); editList(l.id, (y) => renote(y, x)); }} style={{ minHeight: 84, paddingTop: 16, textAlignVertical: 'top' }} />
      <Row wrap style={{ justifyContent: 'space-between' }}><Chip role="checkbox" title="Ranked, best first" on={l.ranked} onPress={() => editList(l.id, (y) => ({ ...y, ranked: !y.ranked }))} /><Button kind="plain" icon={Trash2} title="Delete list" onPress={onDelete} /></Row>
    </Col>
  );
}
function EditRow({ l, id, p, i, onRemove }: { l: Collection; id: string; p?: Place; i: number; onRemove: () => void }) {
  const t = useTheme(), [line, setLineText] = useState(l.notes[id] ?? ''), name = p?.name ?? 'A place that’s no longer on the map';
  return (
    <Col gap={8} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: t.c.line }}>
      <Row gap={6}>
        <View style={{ flex: 1 }}><T v="item" lines={2}>{l.ranked ? <T v="item" color={t.c.muted}>{i + 1}  </T> : null}{name}</T>{p && <Muted lines={1}>{factLine(p, true)}</Muted>}</View>
        {l.ranked && <><IconButton icon={ArrowUp} label={`Move ${name} up`} size={44} disabled={!i} onPress={() => editList(l.id, (x) => move(x, id, -1))} /><IconButton icon={ArrowDown} label={`Move ${name} down`} size={44} disabled={i === l.placeIds.length - 1} onPress={() => editList(l.id, (x) => move(x, id, 1))} /></>}
        <IconButton icon={X} label={`Take ${name} off the list`} size={44} onPress={onRemove} />
      </Row>
      {p && <Input label={`A line about ${name}`} placeholder="Add a line about it" value={line} maxLength={LIMITS.line} onChangeText={(x) => { setLineText(x); editList(l.id, (y) => setLine(y, id, x)); }} style={{ minHeight: 44 }} />}
    </Col>
  );
}
