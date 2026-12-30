import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { categoryOf, city, hood, hoodsOf, place, useCity } from '@/data';
import { makeHomeGuide } from '@/features/guide';
import { PlacesPanel } from '@/features/places-panel';
import { RankSheet } from '@/features/rank';
import { StatusLine, TasteBars } from '@/features/shared';
import { MarkFacts, TasteMark } from '@/features/taste-mark';
import { TryNext } from '@/features/try-next';
import { WhichOne } from '@/features/which-one';
import { km } from '@/logic/geo';
import { scoreOf } from '@/logic/ranking';
import { tasteSummary } from '@/logic/taste';
import type { Visit } from '@/logic/visits';
import { useBeenHoods, useStore, useTaste, useTasteTrend, visitedIn } from '@/store';
import type { Hood } from '@/types';
import { ChevronRight } from '@/ui/icons';
import { Button, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

/** The parts of the You page that open on their own. */
export default function Part() {
  const { part } = useLocalSearchParams<{ part: string }>();
  useCity(hood(useStore((s) => s.homeHood)).cityId);
  return part === 'places' ? <Places /> : part === 'taste' ? <Taste /> : part === 'plans' ? <Plans /> : <Redirect href="/profile" />;
}
function useBeen() {
  const checkins = useStore((s) => s.checkins), ranking = useStore((s) => s.ranking);
  return useMemo(() => checkins.flatMap((id): Visit[] => { const p = place(id); return p ? [{ place: p, score: scoreOf(ranking, id, categoryOf) }] : []; }), [checkins, ranking]);
}
const FEW = 5;
function Places() {
  const s = useStore(), t = useTheme(), been = useBeen(), hoods = useBeenHoods(), home = hood(s.homeHood), [doing, setDoing] = useState<string | null>(null), [all, setAll] = useState(false);
  const wants = useMemo(() => s.wants.flatMap((id) => place(id) ?? []), [s.wants]), level = useMemo(() => new Map(hoods.map((h) => [h.id, h.s.level])), [hoods]);
  const fill = useCallback((h: Hood) => { const n = level.get(h.id); return n === undefined ? t.c.land : t.c.levels[Math.max(1, n)]; }, [level, t]);
  const rows = hoods.some((h) => h.id === home.id) ? [...hoods].sort((a, b) => Number(b.id === home.id) - Number(a.id === home.id)) : [{ id: home.id, s: visitedIn(s.checkins, home.id) }, ...hoods];
  const near = hoodsOf(home.cityId).filter((h) => !rows.some((r) => r.id === h.id)).sort((a, b) => km(home, a) - km(home, b))[0];
  return (
    <Page back max={860}>
      <T v="title">Your places</T>
      <PlacesPanel been={been} wants={wants} homeCityId={home.cityId} fill={fill} onRank={setDoing} />
      <Section title="Your neighborhoods"><View>{(all ? rows : rows.slice(0, FEW)).map((h) => <StatusLine key={h.id} hoodId={h.id} s={h.s} />)}</View>{!all && rows.length > FEW && <Button kind="quiet" title={`Show all ${rows.length}`} onPress={() => setAll(true)} />}</Section>
      {near && <Section title="Next door"><StatusLine hoodId={near.id} s={visitedIn(s.checkins, near.id)} /></Section>}
      {doing && <RankSheet placeId={doing} open onClose={() => setDoing(null)} />}
    </Page>
  );
}
function Taste() {
  const s = useStore(), taste = useTaste(), trend = useTasteTrend(), been = useBeen(), { wide, width, gutter } = useLayout(), [edit, setEdit] = useState(false);
  const visited = useMemo(() => been.map((v) => v.place), [been]), loved = useMemo(() => [...new Set([...s.ranking.great, ...s.favorites])].flatMap((id) => place(id) ?? []), [s.ranking.great, s.favorites]);
  return (
    <Page back max={860}>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 48 : 20, alignItems: wide ? 'center' : undefined }}>
        <TasteMark taste={taste} been={visited} loved={loved} size={Math.min(340, width - gutter * 2)} />
        <Col gap={16} style={{ flex: wide ? 1 : undefined }}>
          <Col gap={4}><T v="title">Your taste</T><T>{tasteSummary(taste)}</T>{!!trend && <T bold>{trend}</T>}</Col>
          <MarkFacts been={visited} loved={loved} />
          <Muted>This hill reaches furthest toward what you like most, and changes as you go.</Muted>
        </Col>
      </View>
      <WhichOne />
      <TryNext />
      <Section title="What we’ve learned" action={<Button kind="plain" title={edit ? 'Done' : 'Adjust'} onPress={() => setEdit(!edit)} />}>
        <TasteBars taste={taste} onChange={edit ? (c, n) => s.set({ overrides: { ...s.overrides, [c]: n } }) : undefined} />
        {!!Object.keys(s.overrides).length && <Row><Button kind="plain" title="Go back to what your swipes say" onPress={() => s.set({ overrides: {} })} /></Row>}
      </Section>
    </Page>
  );
}
function Plans() {
  const s = useStore(), t = useTheme(), home = hood(s.homeHood), guide = s.trips.find((x) => x.guide), plans = s.trips.filter((x) => !x.guide), [thin, setThin] = useState(false), open = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });
  const line = (id: string, title: string, note: string) => <Press key={id} label={`Open ${title}`} onPress={() => open(id)}><Row gap={12} style={{ paddingVertical: 8 }}><View style={{ flex: 1 }}><T v="item">{title}</T><Muted lines={1}>{note}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>;
  const make = () => { const g = makeHomeGuide(s); if (g) { s.saveTrip(g); open(g.id); } else setThin(true); };
  return (
    <Page back>
      <T v="title">Your plans</T>
      {plans.length ? <View>{plans.map((x) => line(x.id, x.title, `${x.plan.stops.length} stops in ${city(x.cityId).name}`))}</View> : <T>None yet. Plans you save land here.</T>}
      <Button title="Plan a day" onPress={() => router.replace('/plan')} />
      <Section title="Your home guide">{guide ? line(guide.id, guide.title, `${guide.plan.stops.length} stops, ${guide.guide}`) : <><T>Turn your favorite {home.name} places into a day you can send to visitors.</T><Button kind="quiet" title="Make the guide" onPress={make} />{thin && <Muted>There aren’t enough places on the {home.name} list for a full day yet.</Muted>}</>}</Section>
    </Page>
  );
}
