import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { city, hood, placeSource } from '@/data';
import { StatusLine, TasteBars } from '@/features/shared';
import { makeHomeGuide } from '@/features/guide';
import { tasteSummary } from '@/logic/taste';
import { useStore, useTaste, visitedIn } from '@/store';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, Segments, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { DirectionPicker } from './index';

export default function Profile() {
  const s = useStore(), t = useTheme(), taste = useTaste(), { wide } = useLayout();
  const home = hood(s.homeHood), [cityId, setCity] = useState(home.cityId), [edit, setEdit] = useState(false), [gone, setGone] = useState(false);
  const hoods = placeSource.hoods.filter((h) => h.cityId === cityId), guide = s.trips.find((x) => x.guide);
  const levelOf = (id: string) => visitedIn(s.checkins, id);
  return (
    <Page max={wide ? 1000 : 720}>
      <Col gap={4}><T v="title">{s.name || 'You'}</T><T>{tasteSummary(taste)}</T><Muted>Local in {home.name}. {s.checkins.length} places visited.</Muted></Col>
      <Section title="Where you stand">
        <Row wrap>{placeSource.cities.map((c) => <Chip key={c.id} title={c.name} on={cityId === c.id} onPress={() => setCity(c.id)} />)}</Row>
        <CityMap key={cityId} hoods={hoods} height={280} fill={(h) => t.c.levels[levelOf(h.id).level]} onHood={(id) => router.push({ pathname: '/hood/[id]', params: { id } })} />
        <View>{hoods.map((h) => <StatusLine key={h.id} hoodId={h.id} s={levelOf(h.id)} />)}</View>
      </Section>
      <Section title="Your taste" action={<Button kind="plain" title={edit ? 'Done' : 'Adjust'} onPress={() => setEdit(!edit)} />}>
        <TasteBars taste={taste} onChange={edit ? (c, n) => s.set({ overrides: { ...s.overrides, [c]: n } }) : undefined} />
        {!!Object.keys(s.overrides).length && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Go back to what your swipes say" onPress={() => s.set({ overrides: {} })} /></View>}
      </Section>
      <Section title="Your home guide">
        {guide ? <Press label={`Open ${guide.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: guide.id } })}><T v="item">{guide.title}</T><Muted>{guide.plan.stops.length} stops, {guide.guide}</Muted></Press>
          : <><T>Turn your favorite {home.name} places into a day you can send to visitors.</T><Button title="Make the guide" onPress={() => { s.saveTrip(makeHomeGuide(s)); router.push({ pathname: '/trip/[id]', params: { id: 'home-guide' } }); }} /></>}
      </Section>
      <Section title="Saved plans">
        {s.trips.filter((x) => !x.guide).map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops in {city(x.cityId).name}</Muted></Press>)}
        {!s.trips.some((x) => !x.guide) && <T>None yet. Plan a day and it lands here.</T>}
      </Section>
      <Section title="Who sees your ratings"><Segments label="Who sees your ratings" value={s.privacy} onChange={(privacy) => s.set({ privacy })} options={[{ id: 'everyone', title: 'Everyone' }, { id: 'friends', title: 'Friends' }, { id: 'me', title: 'Only me' }]} /><Muted>Your scores can still count in big anonymous averages. Your name never shows to anyone you haven’t picked here.</Muted></Section>
      <DirectionPicker />
      <Section title="Account">
        {!!s.blocked.length && <Button kind="quiet" title={`Unblock everyone (${s.blocked.length})`} onPress={() => s.set({ blocked: [] })} />}
        <Row gap={20} wrap><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /><Button kind="plain" title="Delete account" onPress={() => setGone(true)} /></Row>
      </Section>
      <Sheet open={gone} onClose={() => setGone(false)} title="Delete your account?"><T>This erases your taste, check-ins, ratings, friends and plans. It can’t be undone.</T><Button title="Delete everything" onPress={() => { setGone(false); s.deleteAccount(); router.replace('/'); }} /><Button kind="quiet" title="Keep it" onPress={() => setGone(false)} /></Sheet>
    </Page>
  );
}
