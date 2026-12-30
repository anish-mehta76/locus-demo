import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, hood, inCity, place, useCity } from '@/data';
import { FRIENDS, sampleWants } from '@/data/people';
import { apartLine, bothLine, hasTaste, overlap, savedByFriends, similarPeople, together } from '@/logic/overlap';
import { useStore, useTaste, useWorld } from '@/store';
import { usePeople } from '@/store/people';
import { CATEGORIES, CATEGORY_LABEL, type Taste, type User } from '@/types';
import { Button, Col, Muted, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { Avatar, factLine, PlaceRow } from './shared';

const DOT = 16;
/** Two people on one line per category. The closer the dots, the more they agree. */
export function OverlapLines({ mine, theirs, name }: { mine: Taste; theirs: Taste; name: string }) {
  const t = useTheme(), order = [...CATEGORIES].sort((a, b) => mine[b] + theirs[b] - mine[a] - theirs[a]);
  const dot = (n: number, me: boolean) => <View style={{ position: 'absolute', left: `${n}%`, marginLeft: -DOT / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: me ? t.c.ink : t.c.route, borderWidth: 2, borderColor: t.c.bg }} />;
  const key = (text: string, color: string) => <Row gap={6}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} /><T v="small" bold>{text}</T></Row>;
  return (
    <Col gap={14}>
      <Row gap={18} wrap>{key('You', t.c.ink)}{key(name, t.c.route)}</Row>
      {order.map((c) => { const a = mine[c], b = theirs[c], low = Math.min(a, b); return (
        <View key={c} accessible accessibilityLabel={`${CATEGORY_LABEL[c]}. You ${a}, ${name} ${b}, out of 100`} style={{ gap: 4 }}>
          <T v="small" bold>{CATEGORY_LABEL[c]}</T>
          <View style={{ marginHorizontal: DOT / 2, height: DOT, justifyContent: 'center' }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: t.c.line }} />
            <View style={{ position: 'absolute', left: `${low}%`, width: `${Math.abs(a - b)}%`, height: 4, backgroundColor: t.c.levels[2] }} />
            {dot(b, false)}{dot(a, true)}
          </View>
        </View>); })}
      <Row style={{ justifyContent: 'space-between' }}><Muted>Skips it</Muted><Muted>Plans around it</Muted></Row>
    </Col>
  );
}
/** Only for people whose taste the viewer is allowed to see. */
export function TasteOverlap({ u }: { u: User }) {
  const taste = useTaste(), o = useMemo(() => overlap(taste, u.taste), [taste, u]);
  if (!o) return <Section title="Where your tastes meet"><T>Swipe or rank a few places, and we’ll show what you and {u.name} have in common.</T></Section>;
  const apart = apartLine(o, u.name);
  return (
    <Section title="Where your tastes meet" action={<T v="heading">{o.percent}% alike</T>}>
      <Col gap={4}><T v="item">{bothLine(o)}</T>{!!apart && <T>{apart}</T>}<T>{together(o, u.name)}</T></Col>
      <OverlapLines mine={taste} theirs={u.taste} name={u.name} />
    </Section>
  );
}
/** A few people worth asking, and then it stops. */
export function PeopleLikeYou() {
  const w = useWorld(), taste = useTaste(), incoming = useStore((s) => s.incoming), outgoing = useStore((s) => s.outgoing), set = useStore((s) => s.set), real = useStore((s) => !!s.account);
  const people = useMemo(() => similarPeople(w, taste, FRIENDS, [...incoming, ...outgoing]), [w, taste, incoming, outgoing]);
  if (!FRIENDS.length || real) return null; // real people are found by username only
  if (!hasTaste(taste)) return <Section title="People with taste like yours"><T>Swipe or rank a few places first, so there’s something to match on.</T></Section>;
  if (!people.length) return null;
  return (
    <Section title="People with taste like yours">
      {people.map(({ u, o }) => <Row key={u.id} gap={12}><Avatar id={u.id} /><View style={{ flex: 1 }}><T v="item">{u.name}, {o.percent}% alike</T><Muted>{bothLine(o)} Lives in {hood(u.homeHood).name}.</Muted></View><Button kind="quiet" title="Ask" onPress={() => set({ outgoing: [...outgoing, u.id] })} /></Row>)}
      <Muted>Made-up people for this demo. Only people who let everyone see their taste can appear here.</Muted>
    </Section>
  );
}
/** Places friends have saved in one city. A short list with an end, not a feed. */
export function FriendsSaved({ cityId, limit = 6 }: { cityId: string; limit?: number }) {
  const w = useWorld(), checkins = useStore((s) => s.checkins), { data } = useCity(cityId), [all, setAll] = useState(false), of = usePeople((s) => s.of);
  const rows = useMemo(() => (data ? savedByFriends(w, (u) => (u.demo ? sampleWants(u, data.places) : (of[u.id]?.wants ?? []).filter((id) => place(id)?.cityId === cityId)), checkins, limit) : []).flatMap(({ id, by }) => { const p = place(id); return p ? [{ p, by }] : []; }), [w, data, of, cityId, checkins, limit]);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, 3), names = (by: User[]) => by.map((u) => u.name).join(by.length > 2 ? ', ' : ' and ');
  return (
    <Section title="On your friends’ lists">
      <Muted>Places friends want to go {inCity(city(cityId))}, and you haven’t been.{w.crowd ? '' : ' Sample lists.'}</Muted>
      <View>{shown.map(({ p, by }) => <PlaceRow key={p.id} place={p} note={`Saved by ${names(by)}. ${factLine(p)}`} right={<Row gap={0}>{by.slice(0, 3).map((u, i) => <View key={u.id} style={{ marginLeft: i ? -10 : 0 }}><Avatar id={u.id} size={30} /></View>)}</Row>} />)}</View>
      {rows.length > shown.length && <Button kind="quiet" title={`Show all ${rows.length}`} onPress={() => setAll(true)} />}
    </Section>
  );
}
