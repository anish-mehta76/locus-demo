import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { city, cityOfPlace, place, useCity } from '@/data';
import { GoogleCard, Voices, whyNot } from '@/features/google';
import { GOOGLE } from '@/data/account';
import { liveDetails, type Answer } from '@/data/live';
import { Loading } from '@/features/shared';
import { useSync } from '@/store/sync';
import { ExternalLink } from '@/ui/icons';
import { Button, Col, Muted, Page, Section, T } from '@/ui/kit';
import { mapsUrl, openLink } from '../place/[id]';

/**
 * What Google says about a place today. It has a page to itself, with no map on it, because Google's terms don't allow
 * its details with or near a map that isn't Google's. Nothing here is saved.
 */
export default function Today() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = city(cityOfPlace(id)), { data, failed, retry } = useCity(c.id), p = place(id), signedIn = useSync((s) => !!s.email);
  const [live, setLive] = useState<Answer | 'wait' | 'failed'>('wait'), asked = useRef('');
  const ask = useCallback(() => { asked.current = id; setLive('wait'); liveDetails(id).then(setLive, () => setLive('failed')); }, [id]);
  useEffect(() => { if (GOOGLE && signedIn && p && asked.current !== id) ask(); }, [ask, id, p, signedIn]);
  if (!data) return <Page back><Loading name={c.name} failed={failed} retry={retry} /></Page>;
  if (!p) return <Page back><T v="title">That place isn’t here</T><T>It may have closed. Try searching for it in Explore.</T></Page>;
  const out = <Button kind="quiet" icon={ExternalLink} title="Open in Google Maps" onPress={() => openLink(live !== 'wait' && live !== 'failed' && live.status === 'ok' && live.url ? live.url : mapsUrl(p))} />;
  return (
    <Page back>
      <Col gap={4}><Muted>Today at</Muted><T v="title">{p.name}</T></Col>
      {!GOOGLE ? <T>Live details aren’t switched on in this version.</T>
        : !signedIn ? <Col><T>Sign in to check today’s hours. We only get so many looks a day, so they’re for members.</T><Button title="Sign in" onPress={() => router.push('/account')} /></Col>
        : live === 'wait' ? <T>Checking…</T>
        : live === 'failed' ? <Col><T>We couldn’t get today’s details. Check your connection and try again.</T><Button kind="quiet" title="Try again" onPress={ask} /></Col>
        : live.status === 'ok' ? <GoogleCard live={live} />
        : <T>{whyNot(live.status)}</T>}
      {out}
      <Section title="What Locus says"><Voices p={p} /></Section>
    </Page>
  );
}
