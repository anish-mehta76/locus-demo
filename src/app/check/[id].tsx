import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SAMPLE_PEOPLE } from '@/config/rules';
import { place } from '@/data';
import { GOOGLE } from '@/data/account';
import { liveDetails, type Answer } from '@/data/live';
import { GoogleCard, Voices, whyNot } from '@/features/google';
import { clock } from '@/logic/itinerary';
import { trustedRatings } from '@/logic/score';
import { useScoreInput, useStore, type Trip } from '@/store';
import { useSync } from '@/store/sync';
import type { Place } from '@/types';
import { Button, Col, Muted, Page, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/**
 * A second opinion on a planned day. Locus ratings already helped choose it. Google's sit beside them, in their own box,
 * for the person to weigh: its terms don't allow mixing them into our scores, saving them, or showing them with our map.
 */
export default function Check() {
  const { id } = useLocalSearchParams<{ id: string }>(), trip = useStore((s) => s.trips.find((t) => t.id === id));
  if (!trip) return <Page back><T v="title">No plan here</T><T>It was deleted, or it was saved on another device.</T></Page>;
  return <Stops trip={trip} />;
}
type State = Answer | 'wait' | 'failed';
function Stops({ trip }: { trip: Trip }) {
  const real = useStore((s) => !!s.account), t = useTheme(), signedIn = useSync((s) => !!s.email), score = useScoreInput(trip.mode, trip.swipes, trip.view), [found, setFound] = useState<Record<string, State>>({}), [busy, setBusy] = useState(false);
  const stops = trip.plan.stops.map((s) => ({ s, p: place(s.placeId)! })), known = (p: Place) => !p.path && !p.demo;
  const ask = async (list: Place[]) => {
    setBusy(true);
    for (const p of list) {
      setFound((f) => ({ ...f, [p.id]: 'wait' }));
      const got = await liveDetails(p.id).catch(() => 'failed' as const);
      setFound((f) => ({ ...f, [p.id]: got }));
      if (got === 'failed' || got.status === 'limit' || got.status === 'off') break; // the rest would only say the same
    }
    setBusy(false);
  };
  const left = stops.map((x) => x.p).filter((p) => known(p) && (!found[p.id] || found[p.id] === 'failed')), live = GOOGLE && signedIn;
  return (
    <Page back>
      <Col gap={6}><T v="title">Second opinions</T><T>{trip.title}. Your taste and the Locus ratings picked these stops. {GOOGLE ? 'See whether Google agrees, and swap' : 'See who rated each one, and swap'} any you’re unsure about.</T>{SAMPLE_PEOPLE && !real && <Muted>These Locus scores are samples from made-up people.</Muted>}</Col>
      {live ? !!left.length && <Col gap={6}><Button title={left.length === 1 ? 'Ask Google about the last one' : `Ask Google about ${left.length === stops.length ? 'all ' : ''}${left.length} stops`} disabled={busy} onPress={() => ask(left)} /><Muted center>Each stop uses one of the day’s look-ups, which everyone shares.</Muted></Col>
        : GOOGLE && <Col><T>Sign in to see Google’s ratings and hours too.</T><Button title="Sign in" onPress={() => router.push('/account')} /></Col>}
      {stops.map(({ s, p }, i) => { const x = found[p.id], trusted = trustedRatings(score, p); return (
        <Col key={p.id} gap={14} style={{ borderTopWidth: 1, borderColor: t.c.line, paddingTop: 20 }}>
          <View><Muted>Stop {i + 1}, {clock(s.arrive)} to {clock(s.leave)}</Muted><T v="heading">{p.name}</T></View>
          <Voices p={p} />
          {trusted.map((r) => <T key={r.userId}>You trust {r.name} on this, who gave it {r.score.toFixed(1)}.</T>)}
          {!known(p) ? <Muted>{p.path ? 'A walking route, so Google has no rating for it.' : 'A made-up demo place, so Google won’t know it.'}</Muted>
            : x === 'wait' ? <Muted>Asking Google…</Muted> : x === 'failed' ? <Muted>That didn’t go through. Try again in a moment.</Muted>
            : x ? (x.status === 'ok' ? <GoogleCard live={x} weekday={trip.options.weekday} /> : <Muted>{whyNot(x.status)}</Muted>) : null}
          <Row gap={16} wrap>{live && known(p) && !x && <Button kind="plain" title="Ask Google" disabled={busy} onPress={() => ask([p])} />}<Button kind="plain" title={`Swap ${p.name}`} onPress={() => router.dismissTo({ pathname: '/trip/[id]', params: { id: trip.id, swap: p.id } })} /></Row>
        </Col>); })}
    </Page>
  );
}
