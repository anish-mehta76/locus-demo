import { Redirect, router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { categoryOf, hoodsOf, hood, place, placesIn } from '@/data';
import { ChallengeNudge } from '@/features/challenges';
import { ConfidenceTag } from '@/features/confidence-tag';
import { WhichOne } from '@/features/which-one';
import { PlaceRow, StatusBadge, StatusLine } from '@/features/shared';
import { confidenceOf } from '@/logic/confidence';
import { km } from '@/logic/geo';
import { favorites, rankedAs, scoreOf } from '@/logic/ranking';
import { placeScore, reasonFor } from '@/logic/score';
import { useEvidence, useScoreInput, useStatus, useStore, visitedIn } from '@/store';
import { CATEGORY_LABEL } from '@/types';
import { ArrowRight } from '@/ui/icons';
import { Art } from '@/ui/art';
import { Bar, Button, Col, Muted, Page, Press, Row, Score, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const NONE = {};
export default function Home() {
  const s = useStore(), t = useTheme(), { tablet } = useLayout();
  const home = hood(s.homeHood), st = useStatus(home.id), input = useScoreInput('mix', NONE), evidence = useEvidence();
  const next = useMemo(() => placesIn([home.id]).filter((p) => !s.checkins.includes(p.id)).map((p) => ({ p, v: placeScore(input, p) })).sort((a, b) => b.v - a.v).slice(0, 4).map((x) => x.p), [home.id, s.checkins, input]);
  if (!s.onboarded) return <Redirect href={s.account ? '/onboarding' : '/'} />; // signed in, the only thing missing is setup
  const fresh = hoodsOf(home.cityId).filter((h) => h.id !== home.id).sort((a, b) => km(home, a) - km(home, b)).slice(0, 6).map((h) => ({ h, st: visitedIn(s.checkins, h.id) })).sort((a, b) => a.st.share - b.st.share)[0];
  const trip = s.trips.find((x) => !x.guide), top = favorites(s.ranking, categoryOf).slice(0, 3).map((id) => place(id)!);
  return (
    <Page max={920}>
      <T v="title">Hey {s.name}.</T>
      <Press label="Plan a day" onPress={() => router.replace('/plan')} style={{ borderRadius: 32, overflow: 'hidden', backgroundColor: t.c.surface }}>
        <View style={{ flexDirection: tablet ? 'row' : 'column' }}>
          <View style={{ height: tablet ? 230 : 150, flex: tablet ? 1.2 : undefined }}><Art category="landmarks" seed="home-c" height="100%" /></View>
          <Row gap={12} style={{ padding: 22, flex: tablet ? 1 : undefined }}><View style={{ flex: 1, gap: 4 }}><T v="title" style={{ fontSize: 28 }}>Plan a day</T><Muted>Pick a city, swipe a few cards, get one good day.</Muted></View><View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.c.accent, alignItems: 'center', justifyContent: 'center' }}><ArrowRight size={24} color={t.c.onAccent} strokeWidth={2.4} /></View></Row>
        </View>
      </Press>
      {trip && <Section title="Your last plan"><Press label={`Open ${trip.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}><Row gap={12}><View style={{ flex: 1 }}><T v="item">{trip.title}</T><Muted lines={1}>{trip.plan.stops.map((x) => place(x.placeId)?.name).join(', ')}</Muted></View><ArrowRight size={20} color={t.c.ink} /></Row></Press></Section>}
      <Press label={`${home.name}: ${st.label}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: home.id } })}>
        <Row gap={16}><StatusBadge level={st.level} size={72} /><Col gap={6} style={{ flex: 1 }}><T v="heading">{st.label} in {home.name}</T><Bar value={st.share} /><Muted>{st.next ? `${st.need} more ${st.need === 1 ? 'place' : 'places'} to reach ${st.next}` : `Legend. ${home.name} should name a sandwich after you.`}</Muted></Col></Row>
      </Press>
      <Section title="Top of your lists" action={<Button kind="plain" title={top.length ? 'See all' : ''} onPress={() => router.replace('/profile')} />}>
        {top.length ? <View>{top.map((p) => <PlaceRow key={p.id} place={p} note={`Your number one in ${CATEGORY_LABEL[rankedAs(p)]}`} right={<Score score={scoreOf(s.ranking, p.id, categoryOf)} />} />)}</View> : <T>No favorites yet. Next time you go somewhere, open it here and tap “Been here”.</T>}
      </Section>
      <WhichOne />
      <ChallengeNudge />
      <Section title="Try these next">{next.length ? <View>{next.map((p) => { const sure = confidenceOf(input, p, evidence); return <PlaceRow key={p.id} place={p} note={sure?.level === 'guess' ? sure.why : reasonFor(input, p)} right={<ConfidenceTag c={sure} />} />; })}</View> : <T>You’ve been everywhere on the {home.name} list. Go bother another neighborhood.</T>}</Section>
      {fresh && <Section title={fresh.st.level ? 'Next door' : 'You’re new here'}><StatusLine hoodId={fresh.h.id} s={fresh.st} /></Section>}
    </Page>
  );
}
