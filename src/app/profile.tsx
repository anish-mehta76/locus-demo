import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, hood, place, useCity } from '@/data';
import { makeHomeGuide } from '@/features/guide';
import { RankSheet } from '@/features/rank';
import { openPlace, PlaceRow, StatusLine, TasteBars } from '@/features/shared';
import { bucketOf, BUCKETS, scoreOf } from '@/logic/ranking';
import { tasteSummary } from '@/logic/taste';
import { useBeenHoods, useStore, useTaste, visitedIn } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '@/types';
import { CityMap } from '@/ui/city-map';
import { Button, Chip, Col, Muted, Page, Press, Row, Score, Section, Segments, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

/** Your places in order, pile by pile. */
function RankedPlaces() {
  const s = useStore(), t = useTheme(), [cat, setCat] = useState<Category | null>(null), [all, setAll] = useState(false), [doing, setDoing] = useState<string | null>(null);
  const waiting = s.checkins.filter((id) => !bucketOf(s.ranking, id)), has = CATEGORIES.filter((c) => BUCKETS.some((b) => s.ranking[b.id].some((id) => place(id)?.category === c)));
  const total = BUCKETS.reduce((n, b) => n + s.ranking[b.id].length, 0);
  return (
    <Section title="Your list" action={<Muted>{total} ranked</Muted>}>
      {!!waiting.length && <Press label={`Rank ${place(waiting[0])?.name}`} onPress={() => setDoing(waiting[0])} style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, padding: 16 }}><T v="item">{waiting.length === 1 ? `${place(waiting[0])?.name} still needs a spot` : `${waiting.length} places still need a spot`}</T><Muted>Rank {waiting.length === 1 ? 'it' : 'the first one'} now</Muted></Press>}
      {!total && !waiting.length && <T>Empty for now. Open a place you’ve been to and tap “Been here”. The first one in each pile just goes in, the rest get compared.</T>}
      {has.length > 1 && <Row wrap><Chip title="All" on={!cat} onPress={() => setCat(null)} />{has.map((c) => <Chip key={c} title={CATEGORY_LABEL[c]} on={cat === c} onPress={() => setCat(c)} />)}</Row>}
      {!!total && BUCKETS.map((b) => {
        const ids = s.ranking[b.id].filter((id) => !cat || place(id)?.category === cat), shown = all ? ids : ids.slice(0, 5);
        if (cat && !ids.length) return null;
        return <Col key={b.id} gap={2}><T v="small" bold color={t.c.muted}>{b.label}</T>{ids.length ? shown.map((id, i) => <PlaceRow key={id} n={i + 1} place={place(id)!} onPress={() => openPlace(id)} note={`${hood(place(id)!.hoodId).name}, ${city(place(id)!.cityId).name}`} right={<Score score={scoreOf(s.ranking, id)} />} />) : <Muted style={{ paddingVertical: 8 }}>Nothing here yet.</Muted>}</Col>;
      })}
      {!all && BUCKETS.some((b) => s.ranking[b.id].length > 5) && <Button kind="quiet" title={`Show all ${total}`} onPress={() => setAll(true)} />}
      {doing && <RankSheet placeId={doing} open onClose={() => setDoing(null)} />}
    </Section>
  );
}
export default function Profile() {
  const s = useStore(), t = useTheme(), taste = useTaste(), { wide } = useLayout();
  const home = hood(s.homeHood), been = useBeenHoods(), cities = useMemo(() => [...new Set([home.cityId, ...been.map((b) => hood(b.id).cityId)])], [home.cityId, been]), [cityId, setCity] = useState(home.cityId), [edit, setEdit] = useState(false), [gone, setGone] = useState(false), [thin, setThin] = useState(false);
  useCity(cityId); // brings in the counts below for someone who hasn't set up yet
  const here = been.filter((b) => hood(b.id).cityId === cityId), guide = s.trips.find((x) => x.guide);
  return (
    <Page max={wide ? 1000 : 720}>
      <Col gap={4}><T v="title">{s.name || 'You'}</T><T>{tasteSummary(taste)}</T><Muted>Local in {home.name}. {s.checkins.length} places visited.</Muted></Col>
      <RankedPlaces />
      <Section title="Where you stand">
        {cities.length > 1 && <Row wrap>{cities.map((c) => <Chip key={c} title={city(c).name} on={cityId === c} onPress={() => setCity(c)} />)}</Row>}
        <CityMap key={cityId} cityId={cityId} height={wide ? 420 : 320} fill={(h) => { const s = here.find((x) => x.id === h.id)?.s; return s ? t.c.levels[Math.max(1, s.level)] : t.c.land; }} onHood={(id) => router.push({ pathname: '/hood/[id]', params: { id } })} />
        <View>{here.length ? here.slice(0, 6).map((h) => <StatusLine key={h.id} hoodId={h.id} s={h.s} />) : <StatusLine hoodId={home.id} s={visitedIn(s.checkins, home.id)} />}</View>
      </Section>
      <Section title="Your taste" action={<Button kind="plain" title={edit ? 'Done' : 'Adjust'} onPress={() => setEdit(!edit)} />}>
        <TasteBars taste={taste} onChange={edit ? (c, n) => s.set({ overrides: { ...s.overrides, [c]: n } }) : undefined} />
        {!!Object.keys(s.overrides).length && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Go back to what your swipes say" onPress={() => s.set({ overrides: {} })} /></View>}
      </Section>
      <Section title="Your home guide">
        {guide ? <Press label={`Open ${guide.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: guide.id } })}><T v="item">{guide.title}</T><Muted>{guide.plan.stops.length} stops, {guide.guide}</Muted></Press>
          : <><T>Turn your favorite {home.name} places into a day you can send to visitors.</T><Button title="Make the guide" onPress={() => { const g = makeHomeGuide(s); if (g) { s.saveTrip(g); router.push({ pathname: '/trip/[id]', params: { id: g.id } }); } else setThin(true); }} />{thin && <Muted>There aren’t enough places on the {home.name} list for a full day yet.</Muted>}</>}
      </Section>
      <Section title="Saved plans">
        {s.trips.filter((x) => !x.guide).map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops in {city(x.cityId).name}</Muted></Press>)}
        {!s.trips.some((x) => !x.guide) && <T>None yet. Plan a day and it lands here.</T>}
      </Section>
      <Section title="Who sees your list"><Segments label="Who sees your list" value={s.privacy} onChange={(privacy) => s.set({ privacy })} options={[{ id: 'everyone', title: 'Everyone' }, { id: 'friends', title: 'Friends' }, { id: 'me', title: 'Only me' }]} /><Muted>Your scores can still count in big anonymous averages. Your name never shows to anyone you haven’t picked here.</Muted></Section>
      <Section title="Account">
        {!!s.blocked.length && <Button kind="quiet" title={`Unblock everyone (${s.blocked.length})`} onPress={() => s.set({ blocked: [] })} />}
        <Row gap={20} wrap><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /><Button kind="plain" title="Delete account" onPress={() => setGone(true)} /></Row>
      </Section>
      <Sheet open={gone} onClose={() => setGone(false)} title="Delete your account?"><T>This erases your taste, check-ins, list, friends and plans. It can’t be undone.</T><Button title="Delete everything" onPress={() => { setGone(false); s.deleteAccount(); router.replace('/'); }} /><Button kind="quiet" title="Keep it" onPress={() => setGone(false)} /></Sheet>
    </Page>
  );
}
