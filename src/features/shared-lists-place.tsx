import { useState } from 'react';
import { View } from 'react-native';
import { cityOfPlace, city } from '@/data';
import { dayName, LIMITS, type Op, type Person, type SharedItem, type SharedList, type SharedNote } from '@/logic/shared-lists';
import { isSaved, newNote, reportNote } from '@/store/shared-lists';
import type { Place } from '@/types';
import { ArrowDown, ArrowUp, CalendarDays, Heart, MessageCircle, X, type LucideIcon } from '@/ui/icons';
import { Button, Col, IconButton, Input, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { PlaceRow } from './shared';
import { Face } from './shared-lists-parts';

const called = (people: Person[], id: string | null, me: string) => (id === me ? 'you' : people.find((p) => p.id === id)?.name ?? 'someone else');
/** Small button with a picture and a word or a count. */
function Mini({ icon: Icon, title, label, on, onPress, role }: { icon: LucideIcon; title: string; label: string; on?: boolean; onPress: () => void; role?: 'checkbox' }) {
  const t = useTheme(), fg = on ? t.c.onAccent : t.c.ink;
  return <Press role={role} selected={on} label={label} onPress={onPress} style={{ paddingHorizontal: 12, borderRadius: t.pill, backgroundColor: on ? t.c.accent : t.c.surface }}><Row gap={6} style={{ justifyContent: 'center' }}><Icon size={16} color={fg} strokeWidth={2.4} /><T v="small" bold color={fg}>{title}</T></Row></Press>;
}
type Props = { list: SharedList; item: SharedItem; place?: Place; /** What to say when there's no place to show. */ missing?: string; me: string; n?: number; withCity?: boolean; act: (op: Op) => void; remove: () => void; /** Null at the end of a day; left out where order doesn't matter. */ earlier?: (() => void) | null; later?: (() => void) | null; onNotes: () => void; onDay: () => void };
export function ItemRow({ list, item: it, place: p, missing, me, n, withCity, act, remove, earlier, later, onNotes, onDay }: Props) {
  const voted = it.votes.includes(me), name = p?.name ?? 'this place', can = it.by === me || list.owner === me, voters = it.votes.map((v) => called(list.people, v, me)).map((x) => (x === 'you' ? 'You' : x));
  return (
    <Col gap={6} style={{ paddingVertical: 8 }}>
      {p ? <PlaceRow place={p} n={n} withCity={withCity} right={<View />} /> : <Row style={{ minHeight: 56 }}><Muted style={{ flex: 1 }}>{missing ?? `Loading a place in ${city(cityOfPlace(it.placeId)).name}…`}</Muted></Row>}
      <Muted>Added by {called(list.people, it.by, me)}{voters.length ? `. Wanted by ${voters.length > 3 ? `${voters.slice(0, 3).join(', ')} and ${voters.length - 3} more` : voters.join(', ')}` : ''}</Muted>
      <Row wrap gap={6}>
        <Mini role="checkbox" icon={Heart} title={String(it.votes.length)} on={voted} label={`Vote for ${name}, ${it.votes.length} ${it.votes.length === 1 ? 'vote' : 'votes'}`} onPress={() => act({ do: 'vote', place: it.placeId, yes: !voted })} />
        <Mini icon={MessageCircle} title={String(it.notes.length)} label={`Notes on ${name}, ${it.notes.length}`} onPress={onNotes} />
        <Mini icon={CalendarDays} title={it.day ? `Day ${it.day}` : 'Pick a day'} label={`${name}: ${dayName(list, it.day)}. Change the day`} onPress={onDay} />
        {earlier !== undefined && <IconButton icon={ArrowUp} size={44} label={`Move ${name} earlier`} disabled={!earlier} onPress={earlier ?? undefined} />}
        {later !== undefined && <IconButton icon={ArrowDown} size={44} label={`Move ${name} later`} disabled={!later} onPress={later ?? undefined} />}
        {can && <IconButton icon={X} size={44} fill="transparent" label={`Take ${name} off the list`} onPress={remove} />}
      </Row>
      {!!it.notes.length && <Press label={`Notes on ${name}`} onPress={onNotes}><Muted lines={2}>{cap(called(list.people, it.notes[it.notes.length - 1].by, me))}: {it.notes[it.notes.length - 1].text}</Muted></Press>}
    </Col>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function DaySheet({ list, item, name, me, onClose, act }: { list: SharedList; item?: SharedItem; name: string; me: string; onClose: () => void; act: (op: Op) => void }) {
  const t = useTheme();
  return (
    <Sheet open={!!item} onClose={onClose} title={`When for ${name}?`}>
      {item && [null, ...Array.from({ length: list.days }, (_, i) => i + 1)].map((d) => {
        const on = item.day === d, n = list.items.filter((x) => x.day === d).length;
        return <Press key={d ?? 0} role="radio" selected={on} label={dayName(list, d)} onPress={() => { if (!on) act({ do: 'move', place: item.placeId, day: d, before: null }); onClose(); }} style={{ borderRadius: 18, paddingHorizontal: 16, minHeight: 52, backgroundColor: on ? t.c.accent : t.c.surface }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="item" color={on ? t.c.onAccent : t.c.ink}>{dayName(list, d)}</T><T v="small" color={on ? t.c.onAccent : t.c.muted}>{n} {n === 1 ? 'place' : 'places'}</T></Row></Press>;
      })}
      {list.days === 1 && <Muted>{list.owner === me ? 'You can add more days in List settings.' : 'The list’s owner can add more days.'}</Muted>}
    </Sheet>
  );
}

const when = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export function NotesSheet({ list, item, name, me, onClose, act, problem }: { list: SharedList; item?: SharedItem; name: string; me: string; onClose: () => void; act: (op: Op) => Promise<string>; problem: string }) {
  return <Sheet open={!!item} onClose={onClose} title={`Notes on ${name}`}>{item && <Notes key={item.placeId} list={list} item={item} me={me} act={act} problem={problem} />}</Sheet>;
}
function Notes({ list, item, me, act, problem }: { list: SharedList; item: SharedItem; me: string; act: (op: Op) => Promise<string>; problem: string }) {
  const [text, setText] = useState(''), [sure, setSure] = useState<string | null>(null), [said, setSaid] = useState('');
  const add = () => { const was = text; setText(''); setSaid(''); void act(newNote(item.placeId, was.trim())).then((bad) => { if (bad) setText((now) => now || was); }); }; // give the words back if it failed
  const report = (n: SharedNote) => reportNote(n).then(() => { setSure(null); setSaid(me === 'me' ? 'Hidden for you.' : 'Reported, and hidden for you.'); }, () => setSaid('That didn’t go through. Check your connection and try again.'));
  return (
    <>
      {!item.notes.length && <Muted>No notes yet. Say why it’s worth going, or what to know before you do.</Muted>}
      {item.notes.map((n) => {
        const mine = n.by === me, who = list.people.find((p) => p.id === n.by) ?? { id: n.by, name: 'Someone' };
        return (
          <Row key={n.id} gap={10} style={{ alignItems: 'flex-start' }}><Face who={who} size={34} />
            <View style={{ flex: 1 }}><Muted>{mine ? 'You' : who.name}, {when(n.at)}</Muted><T>{n.text}</T>
              {sure === n.id ? <Row gap={16} wrap><Muted>{me === 'me' ? 'Hide this note?' : 'We’ll keep a copy to look into, and hide it for you.'}</Muted><Button kind="plain" title="Report" onPress={() => void report(n)} /><Button kind="plain" title="Cancel" onPress={() => setSure(null)} /></Row>
                : isSaved(n.id) && <View style={{ alignItems: 'flex-start' }}><Press label={mine ? 'Delete your note' : `Report ${who.name}’s note`} onPress={() => (mine ? void act({ do: 'unnote', place: item.placeId, id: n.id }) : setSure(n.id))}><Muted style={{ textDecorationLine: 'underline' }}>{mine ? 'Delete' : 'Report'}</Muted></Press></View>}
            </View></Row>);
      })}
      {!!said && <T>{said}</T>}{!!problem && <T>{problem}</T>}
      {item.notes.length >= LIMITS.notes ? <Muted>This place has all {LIMITS.notes} notes it can hold.</Muted> : <Col gap={8}>
        <Input label="Add a note" placeholder="Add a note" value={text} onChangeText={setText} maxLength={LIMITS.note} multiline style={{ paddingTop: 15, paddingBottom: 15, minHeight: 80, textAlignVertical: 'top' }} />
        <Row style={{ justifyContent: 'space-between' }}><Muted>{LIMITS.note - text.length} left</Muted><Button title="Add note" disabled={!text.trim()} onPress={add} /></Row></Col>}
    </>
  );
}
