import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { city, hoodsOf, inCity, place, placesIn } from '@/data';
import { guideMakers, sharedGuides, type FriendGuide } from '@/logic/friend-guides';
import { rankedAs } from '@/logic/ranking';
import { rank } from '@/logic/ratings';
import { useStore, useWorld, type Trip } from '@/store';
import { usePeople } from '@/store/people';
import { Button, Col, Muted, Score, Section, T } from '@/ui/kit';
import { useTrickle } from '@/ui/trickle';
import { travelFor } from './guide';
import { PlanCard } from './plan-card';
import { Avatar, PlaceRow } from './shared';

/** Days your friends put together here. Without any, the places they rated highest. Taking one makes a copy you can change. */
export function FriendGuides({ cityId, picked, columns = 1 }: { cityId: string; picked?: string[]; columns?: number }) {
  const w = useWorld(), of = usePeople((s) => s.of), save = useStore((s) => s.saveTrip), key = picked?.join() ?? '', name = city(cityId).name;
  const hoods = hoodsOf(cityId), places = useMemo(() => placesIn(key ? key.split(',') : hoods.map((h) => h.id)), [hoods, key]);
  const jobs = useMemo(() => (w.crowd ? sharedGuides(w, of, cityId, (id) => !!place(id), key ? key.split(',') : []) : guideMakers(w, name, places, hoods, travelFor(cityId), key ? key.split(',') : [])), [w, of, name, places, hoods, cityId, key]);
  const { out, done } = useTrickle<FriendGuide>(jobs), working = jobs.length > 0 && !done;
  const top = useMemo(() => (done && !out.length ? rank(w, places, { view: 'friends' }).filter((r, i, all) => r.score !== null && r.score >= 7 && all.findIndex((x) => rankedAs(x.place) === rankedAs(r.place)) === i).slice(0, 4) : []), [done, out.length, w, places]);
  const use = (g: FriendGuide) => {
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: g.title, cityId, hoodIds: g.hoodIds, mode: 'mix', options: g.options, swipes: {}, must: [], later: [], plan: g.plan, from: g.friend.id };
    save(trip);
    router.push({ pathname: '/trip/[id]', params: { id: trip.id } });
  };
  return (
    <Section title="From your friends">
      {!w.friendIds.size ? <Col gap={10} style={{ alignItems: 'flex-start' }}><T>Add a friend and the days they’ve put together will show up here.</T><Button kind="quiet" title="Find friends" onPress={() => router.replace('/friends')} /></Col>
        : <>
          {!!out.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{out.map((g) => <View key={g.id} style={{ width: columns > 1 ? '48.5%' : '100%' }}><PlanCard title={g.title} line={g.line} plan={g.plan} head={<Avatar id={g.friend.id} />} action={`Use ${g.friend.name}’s guide`} onPress={() => use(g)} noteFor={(p) => { const r = w.ratings(p.id).find((x) => x.userId === g.friend.id); return r && `${g.friend.name} gave it ${r.score.toFixed(1)}`; }} /></View>)}</View>}
          {working && <Muted>Looking through your friends’ guides…</Muted>}
          {done && !out.length && (top.length ? <Col gap={4}><T>None of your friends has a full guide here, but these are what they rated highest of each kind.</T><View>{top.map((r) => <PlaceRow key={r.place.id} place={r.place} right={<Score score={r.score} count={r.count} />} />)}</View></Col> : <T>None of your friends has been {inCity(city(cityId))} yet.</T>)}
          {!jobs.length && !top.length && <T>None of your friends has made a guide {inCity(city(cityId))} yet.</T>}
          {!!out.length && !w.crowd && <Muted>These friends and their guides are samples. The places are real.</Muted>}
        </>}
    </Section>
  );
}
