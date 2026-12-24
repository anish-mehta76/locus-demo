import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { city, hood, place, useCity } from '@/data';
import { Avatar, homeCity, Loading, PlaceRow, TasteBars } from '@/features/shared';
import { canSee, categoryAverage, rank, tasteMatch } from '@/logic/ratings';
import { tasteSummary } from '@/logic/taste';
import { useStore, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL } from '@/types';
import { Button, Chip, Col, Muted, Page, Row, Score, Section, Segments, T } from '@/ui/kit';

export default function FriendPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), s = useStore(), w = useWorld();
  const u = w.user(id), choices = [...new Set([u?.cityId ?? s.homeHood.split(':')[0], homeCity(s.homeHood).id])];
  const [cityId, setCity] = useState(choices[0]), { data, failed, retry } = useCity(cityId);
  if (!u || !w.friendIds.has(id)) return <Page back><T v="title">Not on your list</T><T>You can only open profiles of people you’re friends with.</T></Page>;
  const head = <Row gap={16}><Avatar id={id} size={76} /><View style={{ flex: 1 }}><T v="title">{u.name}</T><Muted>Local in {hood(u.homeHood).name}. Made-up friend.</Muted></View></Row>;
  const actions = <Row gap={20}><Button kind="plain" title="Unfriend" onPress={() => { s.set({ friends: s.friends.filter((f) => f !== id), trust: { ...s.trust, [id]: {} } }); router.back(); }} /><Button kind="plain" title="Block" onPress={() => { s.set({ blocked: [...s.blocked, id] }); router.back(); }} /></Row>;
  if (!canSee(w, id)) return <Page back>{head}<T>{u.name} keeps their profile and ratings to themself. You won’t see their scores anywhere in the app, not even blended into a small average.</T>{actions}</Page>;
  const match = tasteMatch(w, id, place), v = { view: 'person' as const, personId: id };
  const places = data?.places ?? [], rows = rank(w, places, v).filter((r) => r.score !== null);
  return (
    <Page back max={760}>
      {head}
      <T v="heading">{match === null ? 'Not enough places in common for a match yet.' : `${match}% taste match`}</T>
      <Section title={`What do you trust ${u.name} on?`}>
        <Muted>Their ratings get extra weight in your plans, only for what you pick here.</Muted>
        {CATEGORIES.map((c) => { const m = tasteMatch(w, id, place, c); return (
          <Col key={c} gap={6}><Row style={{ justifyContent: 'space-between' }}><T v="item">{CATEGORY_LABEL[c]}</T>{m !== null && <Muted>{m}% match</Muted>}</Row>
            <Segments label={`Trust on ${CATEGORY_LABEL[c]}`} value={s.trust[id]?.[c] ?? 'off'} onChange={(x) => s.setTrust(id, c, x === 'off' ? undefined : x)} options={[{ id: 'off', title: 'Off' }, { id: 'low', title: 'Low' }, { id: 'medium', title: 'Medium' }, { id: 'high', title: 'High' }]} /></Col>); })}
      </Section>
      <Section title={`${u.name}’s top places`}>
        <Row wrap>{choices.map((c) => <Chip key={c} title={city(c).name} on={c === cityId} onPress={() => setCity(c)} />)}</Row>
        {!data && <Loading name={city(cityId).name} failed={failed} retry={retry} />}
        {CATEGORIES.map((c) => ({ c, a: categoryAverage(w, places, c, v) })).filter((x) => x.a).slice(0, 3).map(({ c, a }) => <Row key={c} style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{u.name}’s average for {CATEGORY_LABEL[c].toLowerCase()} in {city(cityId).name}</T><Score score={a!.score} size={40} /></Row>)}
        <View>{rows.slice(0, 6).map((r) => <PlaceRow key={r.place.id} place={r.place} right={<Score score={r.score} />} />)}</View>
      </Section>
      <Section title={tasteSummary(u.taste).replace('You plan your', `${u.name} plans the`).replace('and skip', 'and skips')}><TasteBars taste={u.taste} /></Section>
      {actions}
    </Page>
  );
}
