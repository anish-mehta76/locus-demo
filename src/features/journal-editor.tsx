import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { categoryOf, place } from '@/data';
import { addPhoto, forgetPhotos, MOST_PER_VISIT } from '@/data/my-photos';
import { choosePhotos } from '@/data/my-photos-pick';
import { addTo, dayLabel, dayOf, LIMITS, longDay, monthGrid, monthLabel, settleDay, shiftDay, shiftMonth, standouts, tidyEntry } from '@/logic/journal';
import { scoreOf } from '@/logic/ranking';
import { useStore, useWorld } from '@/store';
import type { Entry } from '@/types';
import { ChevronLeft, ChevronRight, Image as Picture, X } from '@/ui/icons';
import { Button, Chip, Col, IconButton, Input, Muted, Press, Row, Score, Sheet, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { PhotoThumb } from './my-photos';
import { RankSheet } from './rank';

/** What to write about: a place, the day if it's known, and the entry when it's being changed. */
export type Writing = { placeId: string; at?: number; entry?: Entry };
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const FEW_FRIENDS = 10;

/** Mount it to open it. */
export function EntrySheet({ writing, onClose }: { writing: Writing; onClose: () => void }) {
  const { placeId, entry } = writing, p = place(placeId), world = useWorld(), t = useTheme();
  const save = useStore((s) => s.saveEntry), remove = useStore((s) => s.removeEntry), been = useStore((s) => s.checkins.includes(placeId)), ranking = useStore((s) => s.ranking), account = useStore((s) => !!s.account), activity = useStore((s) => s.activity), hidden = useStore((s) => s.privacy === 'me');
  const [start] = useState<Entry>(() => entry ?? { id: newId(), placeId, at: writing.at ?? Date.now() }), [e, setE] = useState(start), first = start.friends?.length ?? 0;
  const [friends, setFriends] = useState(() => (start.friends ?? []).map((id, i) => ({ id, name: start.people?.[i] ?? 'A friend' }))), [names, setNames] = useState(() => start.people?.slice(first) ?? []);
  const [tag, setTag] = useState(''), [name, setName] = useState(''), [ask, setAsk] = useState<'leave' | 'delete' | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [ranks, setRanks] = useState(false), [all, setAll] = useState(false), [touched, setTouched] = useState(false);
  const change = (x: Partial<Entry>) => { setE((was) => ({ ...was, ...x })); setTouched(true); };
  /** Photos added here belong to nothing until this is saved. */
  const added = useRef<string[]>([]), over = useRef(false);
  useEffect(() => { over.current = false; return () => { over.current = true; }; }, []);
  if (!p) return null;
  const words = standouts(p), best = e.best ?? [], photos = e.photos ?? [], score = scoreOf(ranking, placeId, categoryOf);
  const drop = () => { void forgetPhotos(added.current); added.current = []; onClose(); };
  const leave = () => (ask === 'leave' ? setAsk(null) : touched || busy || tag.trim() || name.trim() ? setAsk('leave') : drop());
  const done = () => {
    // Whatever is still in a box was meant to be on the list.
    const typed = addTo(names, name, LIMITS.people, LIMITS.name), final = tidyEntry({ ...e, best: addTo(best, tag, LIMITS.tags, LIMITS.tag), friends: friends.map((f) => f.id), people: [...friends.map((f) => world.user(f.id)?.name ?? f.name), ...typed] });
    const unused = added.current.filter((id) => !final.photos?.includes(id));
    added.current = [];
    save(final); cheer();
    if (unused.length) void forgetPhotos(unused);
    onClose();
  };
  const pick = async () => {
    setProblem('');
    try {
      const got = await choosePhotos(MOST_PER_VISIT - photos.length, () => { if (!over.current) setBusy(true); }), ids: string[] = [];
      let trouble = '';
      for (const data of got.photos) {
        const r = await addPhoto(data);
        if (r.id) ids.push(r.id);
        if (r.problem) trouble = r.id ? 'This device can’t keep photos, so leave Locus open until these are uploaded.' : r.problem === 'full' ? 'This device is out of room for photos. Free some space, or save the visit without them.' : 'This browser won’t keep photos, so we can’t add any here. Private windows often do this.';
      }
      if (over.current) return void forgetPhotos(ids); // closed while we worked
      added.current.push(...ids);
      if (ids.length) { setE((was) => ({ ...was, photos: [...(was.photos ?? []), ...ids].slice(0, MOST_PER_VISIT) })); setTouched(true); }
      setProblem(trouble || (got.failed ? `${got.failed === 1 ? 'One photo' : `${got.failed} photos`} couldn’t be read. Try a JPEG or PNG.` : ''));
    } catch { if (!over.current) setProblem('We couldn’t open your photos. Try again.'); } finally { if (!over.current) setBusy(false); }
  };
  const known = [...world.friendIds].flatMap((id) => { const u = world.user(id); return u ? [{ id, name: u.name }] : []; }), left = friends.filter((f) => !known.some((k) => k.id === f.id));
  const choices = [...left, ...known.filter((k) => friends.some((f) => f.id === k.id)), ...known.filter((k) => !friends.some((f) => f.id === k.id))], few = all ? choices : choices.slice(0, Math.max(FEW_FRIENDS, friends.length)), company = friends.length + names.length;
  const highlights = (p.more?.highlights ?? []).filter((x) => x.length <= LIMITS.tag && !best.some((b) => b.toLowerCase() === x.toLowerCase())).slice(0, 4);
  return (
    <Sheet open onClose={leave} title={ask === 'delete' ? 'Delete this write-up?' : ask === 'leave' ? 'Leave without saving?' : p.name}>
      {ask === 'delete' && <>
        <T>This erases your note{photos.length ? ' and photos' : ''} from {dayLabel(start.at)}. It can’t be undone. The visit itself still counts and stays in your journal.</T>
        <Button title="Keep it" onPress={() => setAsk(null)} />
        <Button kind="quiet" title="Yes, delete the write-up" onPress={() => { remove(start.id); drop(); }} />
      </>}
      {ask === 'leave' && <>
        <T>What you changed here will be lost.</T>
        <Button title="Keep writing" onPress={() => setAsk(null)} />
        <Button kind="quiet" title="Leave without saving" onPress={drop} />
      </>}
      {!ask && <Col gap={22}>
        <DayPicker at={e.at} onChange={(at) => change({ at })} />
        {!!entry && dayOf(e.at) !== dayOf(start.at) && <Muted>This moves the write-up. The visit on {dayLabel(start.at)} stays in your journal.</Muted>}
        {!been && <Muted>Saving this also marks the place as been.</Muted>}
        <Col gap={8}>
          <T bold>How was it?</T>
          <Input label="Note" placeholder="Anything you want to remember" value={e.note ?? ''} onChangeText={(note) => change({ note })} maxLength={LIMITS.note} multiline style={{ minHeight: 110, paddingTop: 16, paddingBottom: 16, textAlignVertical: 'top' }} />
          {(e.note?.length ?? 0) > LIMITS.note - 100 && <Muted>{LIMITS.note - e.note!.length} characters left</Muted>}
        </Col>
        <Col gap={8}>
          <T bold>What stood out?</T>
          {!!best.length && <Row wrap>{best.map((x) => <Pill key={x} title={x} onRemove={() => change({ best: best.filter((b) => b !== x) })} />)}</Row>}
          {best.length < LIMITS.tags ? <>
            <Adder label={`What stood out, such as ${words.short}`} hint={words.hint} value={tag} onChange={setTag} max={LIMITS.tag} onAdd={() => { change({ best: addTo(best, tag, LIMITS.tags, LIMITS.tag) }); setTag(''); }} />
            {!!highlights.length && <Row wrap>{highlights.map((x) => <Chip key={x} role="button" title={x} onPress={() => change({ best: addTo(best, x.replace(/,/g, ' '), LIMITS.tags, LIMITS.tag) })} />)}</Row>}
          </> : <Muted>That’s as many as fit.</Muted>}
        </Col>
        <Col gap={8}>
          <T bold>Who came?</T>
          {!!few.length && <Row wrap>{few.map((f) => { const on = friends.some((x) => x.id === f.id); return <Chip key={f.id} role="checkbox" title={f.name} on={on} onPress={() => { if (!on && company >= LIMITS.people) return; setFriends(on ? friends.filter((x) => x.id !== f.id) : [...friends, f]); setTouched(true); }} />; })}{choices.length > few.length && <Chip role="button" title={`Show all ${choices.length}`} onPress={() => setAll(true)} />}</Row>}
          {!!names.length && <Row wrap>{names.map((x) => <Pill key={x} title={x} onRemove={() => { setNames(names.filter((n) => n !== x)); setTouched(true); }} />)}</Row>}
          {company < LIMITS.people ? <Adder label="Someone else’s name" hint="Someone else" value={name} onChange={setName} max={LIMITS.name} onAdd={() => { setNames(addTo(names, name, LIMITS.people - friends.length, LIMITS.name)); setName(''); setTouched(true); }} /> : <Muted>That’s as many as fit.</Muted>}
          <Muted>Only you see who came.</Muted>
        </Col>
        <Col gap={8}>
          <T bold>Would you go back?</T>
          <View accessibilityRole="radiogroup" accessibilityLabel="Would you go back?"><Row wrap>{([['Yes', true], ['No', false], ['Not sure', undefined]] as const).map(([title, again]) => <Chip key={title} title={title} on={e.again === again} onPress={() => change({ again })} />)}</Row></View>
        </Col>
        <Row gap={12} style={{ minHeight: 48 }}>
          <View style={{ flex: 1 }}><T bold>Your rating</T><Muted>{score !== null ? 'From where you ranked it.' : been ? 'You haven’t ranked this yet.' : 'You can rank it once this is saved.'}</Muted></View>
          {score !== null ? <Score score={score} /> : been && <Button kind="quiet" title="Rank it" onPress={() => setRanks(true)} />}
        </Row>
        <Col gap={8}>
          <T bold>Photos</T>
          {!!photos.length && <Row wrap gap={10}>{photos.map((id, i) => <View key={id}><PhotoThumb id={id} size={96} label={`Photo ${i + 1}`} /><View style={{ position: 'absolute', top: 0, right: 0 }}><IconButton icon={X} size={44} fill={t.c.bg} label={`Remove photo ${i + 1}`} onPress={() => change({ photos: photos.filter((x) => x !== id) })} /></View></View>)}</Row>}
          {photos.length < MOST_PER_VISIT && <Button kind="quiet" icon={Picture} title={busy ? 'Getting them ready…' : photos.length ? 'Add more photos' : 'Add photos'} disabled={busy} onPress={() => void pick()} />}
          {!!problem && <T>{problem}</T>}
          <Muted>Up to {MOST_PER_VISIT}. We make them smaller and take out where and when each was taken. {account ? 'They’re saved to your account.' : 'Without an account they stay on this device.'}</Muted>
        </Col>
        <Col gap={8}>
          <Row><Chip role="checkbox" title={e.shared ? 'Showing followers this visit' : 'Show followers this visit'} on={!!e.shared} onPress={() => change({ shared: !e.shared })} /></Row>
          <Muted>Followers would see your note, what stood out, the photos, and a “would go back” if you said yes. Never who came. It only shows while you’re sharing your activity{!account ? ', and you need an account for that.' : hidden ? '. Your profile is set to “Only me”, so nobody sees it for now.' : activity ? ', which is on.' : ', which is off right now.'}</Muted>
        </Col>
        <Button title="Save" disabled={busy} onPress={done} />
        {!!entry && <Button kind="plain" title="Delete this write-up" onPress={() => setAsk('delete')} />}
      </Col>}
      {ranks && <RankSheet placeId={placeId} open onClose={() => setRanks(false)} />}
    </Sheet>
  );
}
function Pill({ title, onRemove }: { title: string; onRemove: () => void }) {
  const t = useTheme();
  return <Press label={`Remove ${title}`} onPress={onRemove} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: t.c.accentSoft, maxWidth: '100%' }}><Row gap={6}><T v="small" bold style={{ flexShrink: 1 }}>{title}</T><X size={14} color={t.c.ink} strokeWidth={2.6} /></Row></Press>;
}
function Adder({ label, hint, value, onChange, onAdd, max }: { label: string; hint: string; value: string; onChange: (s: string) => void; onAdd: () => void; max: number }) {
  const add = () => { if (value.trim()) onAdd(); };
  return <Row><View style={{ flex: 1 }}><Input label={label} placeholder={hint} value={value} onChangeText={onChange} maxLength={max} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done" /></View><Button kind="quiet" title="Add" disabled={!value.trim()} onPress={add} /></Row>;
}

/** Back in time as far as they like, never past today. */
function DayPicker({ at, onChange }: { at: number; onChange: (at: number) => void }) {
  const t = useTheme(), [open, setOpen] = useState(false), now = Date.now(), today = dayOf(now), day = dayOf(at), yesterday = shiftDay(now, -1), go = (x: number) => { if (dayOf(x) !== day) onChange(settleDay(x)); };
  return (
    <Col gap={10}>
      <T bold>When did you go?</T>
      <Step title={dayLabel(at, now)} back="The day before" next="The day after" last={day >= today} onBack={() => go(shiftDay(at, -1))} onNext={() => go(shiftDay(at, 1))} />
      <Row wrap><Chip title="Today" on={day === today} onPress={() => go(now)} /><Chip title="Yesterday" on={day === dayOf(yesterday)} onPress={() => go(yesterday)} /><Chip role="button" title={open ? 'Hide the calendar' : 'Pick a date'} onPress={() => setOpen(!open)} /></Row>
      {open && <Col gap={4} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, paddingVertical: 10 }}>
        <Step plain title={String(new Date(at).getFullYear())} back="A year earlier" next="A year later" last={day.slice(0, 4) >= today.slice(0, 4)} onBack={() => go(shiftMonth(at, -12))} onNext={() => go(shiftMonth(at, 12))} />
        <Step plain title={monthLabel(at).split(' ')[0]} back="A month earlier" next="A month later" last={day.slice(0, 7) >= today.slice(0, 7)} onBack={() => go(shiftMonth(at, -1))} onNext={() => go(shiftMonth(at, 1))} />
        <View>{monthGrid(at).map((week, i) => <Row key={i} gap={0}>{week.map((d, k) => d === null ? <View key={k} style={{ flex: 1 }} /> : (
          <View key={k} style={{ flex: 1, alignItems: 'center' }}><Press role="radio" label={longDay(d)} selected={dayOf(d) === day} disabled={dayOf(d) > today} onPress={() => go(d)} style={{ minWidth: 40, alignItems: 'center', borderRadius: t.pill, backgroundColor: dayOf(d) === day ? t.c.accent : 'transparent' }}><T v="small" bold color={dayOf(d) === day ? t.c.onAccent : t.c.ink}>{new Date(d).getDate()}</T></Press></View>))}</Row>)}</View>
      </Col>}
    </Col>
  );
}
function Step({ title, back, next, last, plain, onBack, onNext }: { title: string; back: string; next: string; last: boolean; plain?: boolean; onBack: () => void; onNext: () => void }) {
  const fill = plain ? 'transparent' : undefined;
  return <Row style={{ justifyContent: 'space-between' }}><IconButton icon={ChevronLeft} label={back} fill={fill} onPress={onBack} /><View accessibilityLiveRegion="polite" style={{ flex: 1 }}><T v="item" center>{title}</T></View><IconButton icon={ChevronRight} label={next} fill={fill} disabled={last} onPress={onNext} /></Row>;
}
