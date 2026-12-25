import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { city, hood, place, useCity } from '@/data';
import { sampleBeen, sampleWants } from '@/data/people';
import { Fold, PlacesPanel } from '@/features/places-panel';
import { Avatar, homeCity, Loading, TasteBars } from '@/features/shared';
import { canSee, tasteMatch } from '@/logic/ratings';
import { tasteSummary } from '@/logic/taste';
import type { Visit } from '@/logic/visits';
import { useStore, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Hood, type User } from '@/types';
import { Button, Col, Muted, Page, Row, Segments, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Their map and lists. Only drawn once we know the viewer is allowed to see them. */
function FriendPlaces({ u }: { u: User }) {
  const t = useTheme(), mine = useStore((s) => s.checkins), homeHood = useStore((s) => s.homeHood);
  const theirs = useCity(u.cityId), ours = useCity(homeCity(homeHood).id);
  const a = theirs.data, b = ours.data?.city.id === u.cityId ? undefined : ours.data;
  const { been, wants } = useMemo(() => {
    const cities = [a, b].flatMap((d) => (d ? [d.places] : []));
    return {
      been: cities.flatMap((ps) => sampleBeen(u, ps, mine)).flatMap((r): Visit[] => { const p = place(r.placeId); return p ? [{ place: p, score: r.score }] : []; }),
      wants: cities.flatMap((ps) => sampleWants(u, ps)).flatMap((id) => place(id) ?? []),
    };
  }, [a, b, u, mine]);
  const hoods = useMemo(() => new Set(been.map((v) => v.place.hoodId)), [been]), fill = useCallback((h: Hood) => (hoods.has(h.id) ? t.c.levels[1] : t.c.land), [hoods, t]);
  if (!a) return <Loading name={city(u.cityId).name} failed={theirs.failed} retry={theirs.retry} />;
  return <PlacesPanel been={been} wants={wants} who={u.name} homeCityId={u.cityId} fill={fill} />;
}
export default function FriendPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), s = useStore(), w = useWorld(), u = w.user(id);
  if (!u || !w.friendIds.has(id)) return <Page back><T v="title">Not on your list</T><T>You can only open profiles of people you’re friends with.</T></Page>;
  const seen = canSee(w, id), match = seen ? tasteMatch(w, id, place) : null, trusted = CATEGORIES.filter((c) => s.trust[id]?.[c]);
  const head = <Row gap={16}><Avatar id={id} size={76} /><View style={{ flex: 1 }}><T v="title">{u.name}</T>{match !== null && <T v="item">{match}% taste match</T>}<Muted>Local in {hood(u.homeHood).name}. Made-up friend.</Muted></View></Row>;
  const actions = <Row gap={20}><Button kind="plain" title="Unfriend" onPress={() => { s.set({ friends: s.friends.filter((f) => f !== id), trust: { ...s.trust, [id]: {} } }); router.back(); }} /><Button kind="plain" title="Block" onPress={() => { s.set({ blocked: [...s.blocked, id] }); router.back(); }} /></Row>;
  if (!seen) return <Page back>{head}<T>{u.name} keeps their map, lists and ratings to themself. You won’t see their scores anywhere in the app, not even blended into a small average.</T>{actions}</Page>;
  return (
    <Page back max={760}>
      {head}
      <FriendPlaces key={id} u={u} />
      <View>
        <Fold title={`Trust ${u.name}’s picks`} value={trusted.length ? trusted.map((c) => CATEGORY_LABEL[c]).join(', ') : 'Off'}>
          <Muted>Their ratings get extra weight in your plans, only for what you pick here.</Muted>
          {CATEGORIES.map((c) => { const m = tasteMatch(w, id, place, c); return (
            <Col key={c} gap={6}><Row style={{ justifyContent: 'space-between' }}><T v="item">{CATEGORY_LABEL[c]}</T>{m !== null && <Muted>{m}% match</Muted>}</Row>
              <Segments label={`Trust on ${CATEGORY_LABEL[c]}`} value={s.trust[id]?.[c] ?? 'off'} onChange={(x) => s.setTrust(id, c, x === 'off' ? undefined : x)} options={[{ id: 'off', title: 'Off' }, { id: 'low', title: 'Low' }, { id: 'medium', title: 'Medium' }, { id: 'high', title: 'High' }]} /></Col>); })}
        </Fold>
        <Fold title={`${u.name}’s taste`}><T>{tasteSummary(u.taste).replace('You plan your', `${u.name} plans the`).replace('and skip', 'and skips')}</T><TasteBars taste={u.taste} /></Fold>
      </View>
      {actions}
    </Page>
  );
}
