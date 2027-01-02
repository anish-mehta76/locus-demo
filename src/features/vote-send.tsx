import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { sampleVote } from '@/logic/decide';
import { laid, LIMITS, nearby, packStops, sampleBallot } from '@/logic/vote';
import { useMutuals, useStore, useWorld, type Trip } from '@/store';
import { usePeople } from '@/store/people';
import { isId, sendDay, sendOnDevice } from '@/store/votes';
import type { Place, User } from '@/types';
import { Button, Chip, Col, Muted, Page, Row, Section, T } from '@/ui/kit';
import { OFFLINE } from './decide-bits';
import { around, dayFacts, VoteStop } from './vote-bits';

const WHY: Record<string, string> = {
  many: 'You have a lot of days out for a vote already. End one first.', places: 'One of these stops isn’t in our online map yet, so friends couldn’t see it. Swap it and try again.', nobody: 'None of the friends you picked can be asked any more. You both need to follow each other.',
};
/** Picks who gets a saved day. */
export function SendVote({ trip, with: picked }: { trip: Trip; /** Someone already chosen. */ with?: string }) {
  const w = useWorld(), real = useStore((s) => !!s.account), ready = usePeople((x) => x.ready), friends = useMutuals().flatMap((id) => w.user(id) ?? []);
  const [who, setWho] = useState<string[]>(picked ? [picked] : []), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), stops = packStops(trip.plan);
  const stuck = real && trip.cityId === 'shanghai' ? 'The places in Shanghai are made up, so friends can’t vote on them.' : stops.length > LIMITS.stops ? `Friends can vote on a day with up to ${LIMITS.stops} stops.` : '';
  const go = async () => {
    setBusy(true); setProblem('');
    const picked = friends.filter((u) => who.includes(u.id));
    try {
      const said = real ? await sendDay(trip, picked.map((u) => u.id)) : sendOnDevice(trip, picked.map((u) => ({ id: u.id, name: u.name, username: null, me: false, out: false, picks: ballot(u, trip) })));
      if (!real || isId(said)) router.replace({ pathname: '/vote/[id]', params: { id: said } }); else setProblem(WHY[said] ?? OFFLINE);
    } catch { setProblem(OFFLINE); }
    setBusy(false);
  };
  return (
    <Page back footer={<Col gap={8}>{!!(problem || stuck) && <Muted center>{problem || stuck}</Muted>}<Button title={busy ? 'Sending…' : who.length > 1 ? `Send to ${who.length} friends` : 'Send'} disabled={busy || !who.length || !!stuck} onPress={() => void go()} /></Col>}>
      <Col gap={6}><T v="title">Ask friends to vote</T><T>They say yes or no to each stop, and can suggest somewhere else. Your plan stays as it is until you decide to change it.</T></Col>
      <Section title="Who gets a say?">
        {friends.length ? <Row wrap>{friends.map((u) => <Chip key={u.id} role="checkbox" title={u.name} on={who.includes(u.id)} onPress={() => setWho((x) => (x.includes(u.id) ? x.filter((y) => y !== u.id) : x.length < LIMITS.people ? [...x, u.id] : x))} />)}</Row>
          : <Muted>{!real ? 'You need an account to ask real friends.' : ready ? 'Friends show up here once you follow each other.' : 'Finding your friends…'}</Muted>}
        <Muted>{real ? 'Everyone you pick sees this day, its times and how the others voted, with their names. They don’t see where you start or end.' : friends.length ? 'These friends are samples. They vote by their made-up taste, and it all stays on this device.' : ''}</Muted>
        {!real && ACCOUNTS && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Sign in to ask real friends" onPress={() => router.push('/account')} /></View>}
      </Section>
      <Section title={trip.title}><Muted>{dayFacts(trip)}</Muted><View>{stops.map((s, i) => <VoteStop key={s.placeId} s={s} i={i} place={place(s.placeId)} missing="No longer on our map" />)}</View></Section>
    </Page>
  );
}
function ballot(u: User, trip: Trip) {
  const stops = trip.plan.stops.flatMap((s) => place(s.placeId) ?? []), plan = laid({ options: trip.options }, stops).plan, games = trip.options.games ?? {};
  const like = (p: Place) => u.taste[p.category];
  return sampleBallot(stops, (p) => (games[p.id] ? 'like' : sampleVote(u, p, trip.id)), (i) => nearby(plan, i, { places: around(stops), hoods: [], scoreOf: like, options: trip.options }, 1)[0]);
}
