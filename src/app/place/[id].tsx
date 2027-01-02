import { tourUrl } from '@/logic/games';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { MOOD_LABEL, moodsOf, tagOf } from '@/config/tags';
import { categoryOf, city, cityOfPlace, hood, place, useCity } from '@/data';
import { BeenAgain } from '@/features/been-again';
import { AddToList } from '@/features/collections';
import { VisitLog } from '@/features/journal';
import { GOOGLE } from '@/data/account';
import { Celebrate, type Win } from '@/features/celebrate';
import { ConfidenceTag } from '@/features/confidence-tag';
import { HoursPanel } from '@/features/hours';
import { PlacePhoto } from '@/features/photo';
import { WantButton } from '@/features/places-panel';
import { RankSheet } from '@/features/rank';
import { factLine, kindLine, Loading, openPlace, PlaceRow, SampleNote, TagPill, TooFew, ViewSwitcher } from '@/features/shared';
import { Tips } from '@/features/tips';
import { confidenceOf } from '@/logic/confidence';
import { describe, pairings } from '@/logic/describe';
import { bucketOf, BUCKETS, rankedAs, rankedWith, scoreOf } from '@/logic/ranking';
import { viewScore } from '@/logic/ratings';
import { reasonFor } from '@/logic/score';
import { useEvidence, useScoreInput, useStore, useViewLabel, useWorld, visitedIn } from '@/store';
import { CATEGORY_LABEL, type Place, type View as RatingView } from '@/types';
import { CityMap } from '@/ui/city-map';
import { Clock, ExternalLink, Globe, MapPin, Phone, Sparkles, Ticket, type LucideIcon } from '@/ui/icons';
import { Back, Button, Col, Muted, Page, Press, Row, Score, Section, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { usePageTitle } from '@/ui/page-title';
import { useLayout, useTheme } from '@/ui/theme';

const NAMES = { back: 'Back to the route' }, NO_SWIPES = {};
export default function PlacePage() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = city(cityOfPlace(id)), { data, failed, retry } = useCity(c.id), p = place(id);
  usePageTitle(p?.name);
  if (!data) return <Page back><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  if (!p) return <Page back><T v="title">That place isn’t here</T><T>It may have closed. Try searching for it in Explore.</T></Page>;
  return <Details key={p.id} p={p} around={data.places} />;
}
export const mapsUrl = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name}, ${p.address || hood(p.hoodId).name}, ${city(p.cityId).name}`)}`;
export const directionsUrl = (p: Place) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
/** Google Maps with the whole route laid out. It takes a start, an end and up to nine points between. */
export const routeUrl = (p: Place) => {
  const path = p.path!, at = (q: { lat: number; lng: number }) => `${q.lat.toFixed(5)},${q.lng.toFixed(5)}`, between = Array.from({ length: Math.min(8, path.length - 2) }, (_, i) => path[Math.round(((i + 1) * (path.length - 1)) / (Math.min(8, path.length - 2) + 1))]);
  return `https://www.google.com/maps/dir/?api=1&origin=${at(path[0])}&destination=${at(path[path.length - 1])}&waypoints=${encodeURIComponent(between.map(at).join('|'))}&travelmode=${p.kind === 'bike ride' ? 'bicycling' : 'walking'}`;
};
export const openLink = (url: string) => { Linking.openURL(url).catch(() => {}); };

const PRICE = ['Usually free', 'Around $15 a person', 'Around $30 a person', 'Around $65 a person', 'Around $120 a person'];
/** One line of a place's particulars, with somewhere to go when it's tapped. */
function Fact({ icon: Icon, title, note, onPress }: { icon: LucideIcon; title: string; note?: string; onPress?: () => void }) {
  const t = useTheme(), row = <Row gap={14} style={{ minHeight: 48 }}><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon size={18} color={t.c.ink} strokeWidth={2.2} /></View><View style={{ flex: 1 }}><T bold>{title}</T>{!!note && <Muted>{note}</Muted>}</View>{onPress && <ExternalLink size={16} color={t.c.muted} />}</Row>;
  return onPress ? <Press role="link" label={title} onPress={onPress}>{row}</Press> : row;
}
const Chips = ({ list }: { list: string[] }) => { const t = useTheme(); return <Row wrap>{list.map((x) => <View key={x} style={{ borderWidth: 1, borderColor: t.c.line, borderRadius: t.pill, paddingHorizontal: 12, paddingVertical: 5 }}><T v="small" bold>{x}</T></View>)}</Row>; };

function Details({ p, around }: { p: Place; around: Place[] }) {
  const id = p.id, h = hood(p.hoodId), t = useTheme(), { tablet } = useLayout(), s = useStore(), w = useWorld(), label = useViewLabel();
  const [ranking, setRanking] = useState(false), [win, setWin] = useState<Win | null>(null);
  const been = s.checkins.includes(id), pile = bucketOf(s.ranking, id), mine = rankedWith(s.ranking, id, categoryOf), main = viewScore(w, p, s.view);
  const beenHere = () => {
    if (been) return setRanking(true);
    const before = visitedIn(s.checkins, h.id);
    const wanted = s.wants.includes(id);
    s.checkIn(id); cheer();
    setWin({ place: p, hood: h, before, after: visitedIn(useStore.getState().checkins, h.id), wanted });
  };
  const about = useMemo(() => describe(p, h, around), [p, h, around]), near = useMemo(() => pairings(p, around, tagOf), [p, around]), alike = useMemo(() => around.filter((x) => x !== p && x.kind === p.kind && x.hoodId === p.hoodId).sort((a, b) => b.fame - a.fame).slice(0, 3), [p, around]);
  const m = p.more, extras = [...moodsOf(p).filter((x) => x !== 'free').map((x) => MOOD_LABEL[x]), ...(m?.vegan ? ['Vegan options'] : m?.veggie ? ['Vegetarian options'] : []), ...(m?.reserve ? ['Book ahead'] : []), ...(m?.access ? ['Wheelchair accessible'] : [])];
  const pins = useMemo(() => [{ id: p.id, lat: p.lat, lng: p.lng, label: '★', name: p.name, tone: 'hot' as const }, ...near.map((x, i) => ({ id: x.place.id, lat: x.place.lat, lng: x.place.lng, label: String(i + 1), name: x.place.name }))], [p, near]);
  const person = s.view.personId ?? s.friends[0] ?? 'u-bob';
  const compare: { v: RatingView; name: string }[] = [{ v: 'everyone', name: 'Everyone' }, { v: 'locals', name: 'Locals' }, { v: 'friends', name: 'Friends' }, { v: 'person', name: w.user(person)?.name ?? 'Person' }];
  const input = useScoreInput('mix', NO_SWIPES), sure = confidenceOf(input, p, useEvidence());
  return (
    <>
      <Page max={760} footer={<Button title={!been ? 'Been here' : pile ? 'Rank it again' : 'Rank it'} icon={been ? undefined : MapPin} onPress={beenHere} />}
        top={<View style={{ height: tablet ? 260 : 200, width: '100%', borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}><PlacePhoto place={p} height="100%" /></View>}>
        <Back />
        <Row gap={16} style={{ alignItems: 'flex-start' }}>
          <Col gap={8} style={{ flex: 1 }}><TagPill place={p} /><T v="title">{p.name}</T><T>{p.path ? `${kindLine(p)}, about ${p.minutes} min` : factLine(p)}</T>{p.demo && <Muted>{p.path ? 'Approximate demo route' : 'Made-up demo place'}</Muted>}</Col>
          <View style={{ alignItems: 'center', gap: 4 }}><Score score={main.score} size={70} /><Muted center>{label}{'\n'}{main.count} {main.count === 1 ? 'rating' : 'ratings'}</Muted></View>
        </Row>
        {p.path && <Col gap={8}><CityMap cityId={p.cityId} fit={p.path} paths={[p.path]} height={tablet ? 340 : 260} names={NAMES} streets /><Muted>Starts in {h.name}, at the colored dot.{p.waypoints && ' Suggested stops only. Lines and distances are straight between points. Check Google Maps for a walkable route.'}{p.kind === 'bike ride' ? ' A rental bike runs about $15.' : ''}</Muted></Col>}
        {p.waypoints && <Section title="Along the way">{p.waypoints.map((id, i) => <Button key={id} kind="plain" title={`${i + 1}. ${place(id)?.name}`} onPress={() => openPlace(id)} />)}</Section>}
        {pile && <Row gap={14} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}><Score score={scoreOf(s.ranking, id, categoryOf)} /><View style={{ flex: 1 }}><T v="item">Number {mine.indexOf(id) + 1} of {mine.length} in {CATEGORY_LABEL[rankedAs(p)]}</T><Muted>{BUCKETS.find((b) => b.id === pile)!.label}</Muted></View></Row>}
        {!been && <Row gap={12} style={{ alignItems: 'flex-start' }}><ConfidenceTag c={sure} /><View style={{ flex: 1 }}><T bold>{reasonFor(input, p)}</T>{sure && <Muted>{sure.why}.</Muted>}</View></Row>}
        <BeenAgain id={p.id} name={p.name} />
        <VisitLog id={p.id} />
        <Row wrap gap={10}><WantButton id={p.id} /><AddToList id={p.id} /><Button kind="quiet" icon={Sparkles} title="Build a day around it" onPress={() => router.push({ pathname: '/plan', params: { to: p.cityId, around: p.id } })} /></Row>
        <Section title="About">
          <T style={{ fontSize: 17, lineHeight: 27 }}>{about.text}</T>
          {!!extras.length && <Chips list={extras} />}
        </Section>
        {!!m?.highlights?.length && <Section title="Don’t miss">{m.highlights.map((x) => <Row key={x} gap={12} style={{ alignItems: 'flex-start' }}><View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: t.c.levels[3] }} /><T style={{ flex: 1 }}>{x}</T></Row>)}</Section>}
        {!!about.tip && <View style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, padding: 18, gap: 4 }}><T v="item">Good to know</T><T>{about.tip}</T></View>}
        {!p.demo && <Section title="Before you go">
          <View>
            <HoursPanel place={p} />
            <Muted style={{ marginTop: 6, marginBottom: 6 }}>Most people stay about {p.minutes} min. That’s typical, not measured.</Muted>
            {!p.path && <Fact icon={Ticket} title={!p.price && p.category === 'shopping' ? 'Free to browse' : PRICE[p.price]} note="Typical for this kind of place" />}
            <Fact icon={MapPin} title={p.path ? `Starts in ${h.name}` : p.address || h.name} note="Get directions" onPress={() => openLink(directionsUrl(p))} />
            {m?.web && <Fact icon={Globe} title={m.web.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]} note="Official website" onPress={() => openLink(m.web!)} />}
            {m?.phone && <Fact icon={Phone} title={`(${m.phone.slice(0, 3)}) ${m.phone.slice(3, 6)}-${m.phone.slice(6)}`} note="Call" onPress={() => openLink(`tel:+1${m.phone}`)} />}
          </View>
          {tourUrl(p) && <Button kind="quiet" icon={ExternalLink} title="Check stadium tour dates and tickets" onPress={() => openLink(tourUrl(p)!)} />}
          {p.path && <Button kind="quiet" icon={ExternalLink} title="Follow it on Google Maps" onPress={() => openLink(routeUrl(p))} />}
          {GOOGLE && !p.path && <Button kind="quiet" icon={Clock} title="Check today’s hours" onPress={() => router.push({ pathname: '/today/[id]', params: { id: p.id } })} />}
          <Button kind="quiet" icon={ExternalLink} title={p.path ? 'Photos and reviews on Google Maps' : 'Hours, photos, reviews on Google Maps'} onPress={() => openLink(mapsUrl(p))} />
        </Section>}
        {!!near.length && <Section title="Make a day of it">
          <Muted>Close by, and a change of pace.</Muted>
          <View>{near.map(({ place: x, minutes, along }, i) => <PlaceRow key={x.id} n={i + 1} place={x} note={`${factLine(x)}. ${minutes} min ${along ? "off the walk" : p.path ? "from the finish" : "on foot"}`} right={<View />} />)}</View>
          {!p.path && <CityMap cityId={p.cityId} fit={pins} pins={pins} active={p.id} leaves streets height={tablet ? 320 : 260} onPin={(x) => x !== p.id && openPlace(x)} names={{ back: `Back to ${p.name}` }} />}
        </Section>}
        <Section title="Ratings">
        <ViewSwitcher cityId={p.cityId} />
        <TooFew s={main} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {compare.map((c) => { const x = viewScore(w, p, { ...s.view, view: c.v, personId: person }); return <View key={c.v} style={{ alignItems: 'center', flex: 1 }}><Score score={x.score} count={x.count} size={44} /><Muted lines={1}>{c.name}</Muted></View>; })}
        </Row>
        </Section>
        <Section title="Tips"><Tips places={[p]} /></Section>
        {!!alike.length && <Section title={`More like this in ${h.name}`}><View>{alike.map((x) => <PlaceRow key={x.id} place={x} score={viewScore(w, x, s.view)} />)}</View></Section>}
        <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`More in ${h.name}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })} /></View>
        <SampleNote />
      </Page>
      <Celebrate win={win} onClose={(rank) => { setWin(null); if (rank) setRanking(true); }} />
      <RankSheet placeId={id} open={ranking} onClose={() => setRanking(false)} />
    </>
  );
}
