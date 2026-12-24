import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { city, hood, hoodsOf, placeSource } from '@/data';
import { PlaceRow, StatusBadge, StatusLine } from '@/features/shared';
import { placeScore } from '@/logic/score';
import { useScoreInput, useStatus, useStore, visitedIn } from '@/store';
import { Art } from '@/ui/art';
import { Bar, Button, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const NONE = {};
export default function Home() {
  const s = useStore(), t = useTheme(), { tablet } = useLayout();
  const home = hood(s.homeHood), st = useStatus(home.id), input = useScoreInput('mix', NONE);
  if (!s.onboarded) return <Redirect href="/" />;
  const next = placeSource.inHoods([home.id]).filter((p) => !s.checkins.includes(p.id)).sort((a, b) => placeScore(input, b) - placeScore(input, a)).slice(0, 4);
  const fresh = hoodsOf(home.cityId).filter((h) => h.id !== home.id).map((h) => ({ h, st: visitedIn(s.checkins, h.id) })).sort((a, b) => a.st.share - b.st.share)[0];
  const trip = s.trips.find((x) => !x.guide);
  return (
    <Page max={920}>
      <T v="title">Hey {s.name}.</T>
      <Press label="Plan a day" onPress={() => router.replace('/plan')} style={{ borderRadius: t.radius + 4, overflow: 'hidden', backgroundColor: t.c.accent }}>
        <View style={{ flexDirection: tablet ? 'row' : 'column' }}>
          <View style={{ height: tablet ? 220 : 150, flex: tablet ? 1 : undefined }}><Art category="landmarks" seed="home-c" height="100%" /></View>
          <Col gap={6} style={{ padding: 20, flex: tablet ? 1 : undefined, justifyContent: 'center' }}><T v="title" color={t.c.onAccent}>Plan a day</T><T color={t.c.onAccent}>Pick a city, swipe a few cards, get one good day.</T></Col>
        </View>
      </Press>
      {trip && <Section title="Your last plan"><Press label={`Open ${trip.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}><Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{trip.title}</T><Muted lines={1}>{trip.plan.stops.map((x) => placeSource.place(x.placeId)?.name).join(', ')}</Muted></View><T bold color={t.c.accent}>Open</T></Row></Press></Section>}
      <Press label={`${home.name}: ${st.label}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: home.id } })}>
        <Row gap={16}><StatusBadge level={st.level} size={76} /><Col gap={6} style={{ flex: 1 }}><T v="heading">{st.label} in {home.name}</T><Bar value={st.share} /><Muted>{st.next ? `${st.need} more ${st.need === 1 ? 'place' : 'places'} to reach ${st.next}` : `Legend. ${home.name} should name a sandwich after you.`}</Muted></Col></Row>
      </Press>
      <Section title="Try these next">{next.length ? <View>{next.map((p) => <PlaceRow key={p.id} place={p} note={p.blurb} right={<View />} />)}</View> : <T>You’ve been everywhere on the {home.name} list. Go bother another neighborhood.</T>}</Section>
      <Section title={fresh.st.level ? 'Next door' : 'You’re new here'} action={<Button kind="plain" title={`See ${city(home.cityId).name}`} onPress={() => router.push({ pathname: '/city/[id]', params: { id: home.cityId } })} />}><StatusLine hoodId={fresh.h.id} s={fresh.st} /></Section>
    </Page>
  );
}
