import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { city, cityOfPlace, hood, place, useCity } from '@/data';
import { Celebrate, type Win } from '@/features/celebrate';
import { RankSheet } from '@/features/rank';
import { Loading, SampleNote, TooFew, ViewSwitcher } from '@/features/shared';
import { Tips } from '@/features/tips';
import { clock } from '@/logic/itinerary';
import { bucketOf, BUCKETS, scoreOf } from '@/logic/ranking';
import { viewScore } from '@/logic/ratings';
import { useStore, useViewLabel, useWorld, visitedIn } from '@/store';
import type { Place, View as RatingView } from '@/types';
import { Art } from '@/ui/art';
import { ExternalLink, MapPin } from '@/ui/icons';
import { Back, Button, Col, Muted, Page, Row, Score, Section, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { useLayout, useTheme } from '@/ui/theme';

export default function PlacePage() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = city(cityOfPlace(id)), { data, failed, retry } = useCity(c.id), p = place(id);
  if (!data) return <Page back><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  if (!p) return <Page back><T v="title">That place isn’t here</T><T>It may have closed. Try searching for it in Explore.</T></Page>;
  return <Details key={p.id} p={p} />;
}
export const mapsUrl = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name}, ${p.address || hood(p.hoodId).name}, ${city(p.cityId).name}`)}`;
export const directionsUrl = (p: Place) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
export const openLink = (url: string) => { Linking.openURL(url).catch(() => {}); };

function Details({ p }: { p: Place }) {
  const id = p.id, h = hood(p.hoodId), t = useTheme(), { tablet } = useLayout(), s = useStore(), w = useWorld(), label = useViewLabel();
  const [ranking, setRanking] = useState(false), [win, setWin] = useState<Win | null>(null);
  const been = s.checkins.includes(id), pile = bucketOf(s.ranking, id), main = viewScore(w, p, s.view);
  const beenHere = () => {
    if (been) return setRanking(true);
    const before = visitedIn(s.checkins, h.id);
    s.checkIn(id); cheer();
    setWin({ place: p, hood: h, before, after: visitedIn(useStore.getState().checkins, h.id) });
  };
  const person = s.view.personId ?? s.friends[0] ?? 'u-bob';
  const compare: { v: RatingView; name: string }[] = [{ v: 'everyone', name: 'Everyone' }, { v: 'locals', name: 'Locals' }, { v: 'friends', name: 'Friends' }, { v: 'person', name: w.user(person)?.name ?? 'Person' }];
  const days = p.closedDays.map((d) => ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][d]).join(' and ');
  return (
    <>
      <Page max={760} footer={<Button title={!been ? 'Been here' : pile ? 'Rank it again' : 'Rank it'} icon={been ? undefined : MapPin} onPress={beenHere} />}
        top={<View style={{ height: tablet ? 320 : 230, width: '100%', borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}><Art category={p.category} kind={p.kind} seed={p.id} height="100%" /></View>}>
        <Back />
        <Row gap={16} style={{ alignItems: 'flex-start' }}>
          <Col gap={4} style={{ flex: 1 }}><T v="title">{p.name}</T><T>{p.kind[0].toUpperCase() + p.kind.slice(1)} in {h.name}{p.price ? `, ${'$'.repeat(p.price)}` : ', usually free'}</T>{!!p.address && <Muted>{p.address}</Muted>}{p.demo && <Muted>Made-up demo place</Muted>}</Col>
          <View style={{ alignItems: 'center', gap: 4 }}><Score score={main.score} size={70} /><Muted center>{label}{'\n'}{main.count} {main.count === 1 ? 'rating' : 'ratings'}</Muted></View>
        </Row>
        {pile && <Row gap={14} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}><Score score={scoreOf(s.ranking, id)} /><View style={{ flex: 1 }}><T v="item">Number {s.ranking[pile].indexOf(id) + 1} of {s.ranking[pile].length} on your list</T><Muted>{BUCKETS.find((b) => b.id === pile)!.label}</Muted></View></Row>}
        <ViewSwitcher cityId={p.cityId} />
        <TooFew s={main} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {compare.map((c) => { const x = viewScore(w, p, { ...s.view, view: c.v, personId: person }); return <View key={c.v} style={{ alignItems: 'center', flex: 1 }}><Score score={x.score} count={x.count} size={44} /><Muted lines={1}>{c.name}</Muted></View>; })}
        </Row>
        {!p.demo && <Section title="Before you go">
          <Muted>{p.open === 0 && p.close === 1440 ? 'Places like this are usually always open' : `Places like this usually open about ${clock(p.open)} to ${clock(p.close)}`}{days ? ` and close ${days}` : ''}. We haven’t checked this one.</Muted>
          <Button kind="quiet" icon={ExternalLink} title="Hours, photos, reviews on Google Maps" onPress={() => openLink(mapsUrl(p))} />
          <Button kind="quiet" title="Directions" onPress={() => openLink(directionsUrl(p))} />
        </Section>}
        <Section title="Tips"><Tips places={[p]} /></Section>
        <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`More in ${h.name}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })} /></View>
        <SampleNote />
      </Page>
      <Celebrate win={win} onClose={() => { setWin(null); setRanking(true); }} />
      <RankSheet placeId={id} open={ranking} onClose={() => setRanking(false)} />
    </>
  );
}
