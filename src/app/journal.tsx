import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityOfPlace, place } from '@/data';
import { EntrySheet, type Writing } from '@/features/journal-editor';
import { OutingCard, useNameOf } from '@/features/journal-outing';
import { useTimeline } from '@/features/journal';
import { UploadLine } from '@/features/my-photos';
import { openPlace } from '@/features/shared';
import { byMonth, everyone, kindsIn, narrow, onThisDay, yearSoFar, type Year } from '@/logic/journal';
import { CATEGORY_LABEL, type Category } from '@/types';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const PAGE = 30, FEW = 8;
export default function Journal() {
  const every = useTimeline(), nameOf = useNameOf(), all = useMemo(() => narrow(every, place), [every]);
  const [cat, setCat] = useState<Category | null>(null), [who, setWho] = useState<string | null>(null), [limit, setLimit] = useState(PAGE), [writing, setWriting] = useState<Writing | null>(null), [people, setPeople] = useState(false);
  const kinds = useMemo(() => kindsIn(all, place), [all]), came = everyone(all, nameOf);
  // Editing can take away the last visit a filter matched, so a filter only counts while it's still on offer.
  const category = cat && kinds.includes(cat) ? cat : null, person = came.some((c) => c.key === who) ? who : null;
  const list = useMemo(() => narrow(all, place, { category, person }), [all, category, person]), months = useMemo(() => byMonth(list.slice(0, limit)), [list, limit]);
  const today = onThisDay(all), pick = (go: () => void) => () => { go(); setLimit(PAGE); };
  if (!all.length) return <Page back><Col gap={14}><T v="title">Your journal</T><T>Nothing here yet. Meals, shows, walks, museums: tap “Been here” on any place, or write about a visit, and it lands here.</T><Button title="Find a place" onPress={() => router.push('/explore')} /></Col></Page>;
  return (
    <Page back>
      <Col gap={6}><T v="title">Your journal</T><Muted>Only you see this, apart from visits you choose to show your followers.</Muted><UploadLine /></Col>
      <ThisYear y={yearSoFar(all, cityOfPlace)} />
      {!!today.length && <Section title="On this day">{today.map(({ outing, years }) => <Col key={outing.key} gap={2}><T bold>{years === 1 ? 'A year ago' : `${years} years ago`}</T><OutingCard outing={outing} withPlace onWrite={setWriting} /></Col>)}</Section>}
      {(kinds.length > 1 || !!came.length) && <Col gap={10}>
        {kinds.length > 1 && <Row wrap><Chip title="Everything" on={!category} onPress={pick(() => setCat(null))} />{kinds.map((c) => <Chip key={c} title={CATEGORY_LABEL[c]} on={category === c} onPress={pick(() => setCat(c))} />)}</Row>}
        {!!came.length && <Row wrap><Chip title="With anyone" on={!person} onPress={pick(() => setWho(null))} />{came.filter((c, i) => people || i < FEW || c.key === person).map((c) => <Chip key={c.key} title={`${c.name} ${c.n}`} on={person === c.key} onPress={pick(() => setWho(c.key))} />)}{!people && came.length > FEW && <Chip role="button" title={`Show all ${came.length}`} onPress={() => setPeople(true)} />}</Row>}
      </Col>}
      {months.map((m) => <Section key={m.key} title={m.title}>{m.key === 'undated' && <Muted>You went before Locus kept dates.</Muted>}<View>{m.outings.map((x) => <OutingCard key={x.key} outing={x} withPlace onWrite={setWriting} />)}</View></Section>)}
      {!list.length && <Col gap={12}><T>No visits match both of those.</T><Button kind="quiet" title="Show everything" onPress={pick(() => { setCat(null); setWho(null); })} /></Col>}
      {list.length > limit && <Button kind="quiet" title={`Show earlier visits (${list.length - limit} more)`} onPress={() => setLimit(limit + PAGE)} />}
      {writing && <EntrySheet writing={writing} onClose={() => setWriting(null)} />}
    </Page>
  );
}
function ThisYear({ y }: { y: Year }) {
  const t = useTheme(), top = y.most && place(y.most.placeId), facts: [number, string][] = [[y.visits, y.visits === 1 ? 'visit' : 'visits'], [y.newPlaces, y.newPlaces === 1 ? 'new place' : 'new places'], [y.cities, y.cities === 1 ? 'city' : 'cities']];
  if (!y.visits) return null;
  return (
    <View style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18, gap: 12 }}>
      <T v="heading">{y.year} so far</T>
      <Row style={{ alignItems: 'flex-start' }}>{facts.map(([n, what]) => <View key={what} accessible accessibilityLabel={`${n} ${what}`} style={{ flex: 1 }}><T style={{ fontFamily: t.font.head, fontSize: 32, lineHeight: 38 }}>{n}</T><Muted>{what}</Muted></View>)}</Row>
      {top && <Press role="link" label={`Most visited: ${top.name}`} onPress={() => openPlace(top.id)}><T v="small"><T v="small" bold>Most visited: </T>{top.name}, {y.most!.n} times</T></Press>}
    </View>
  );
}
