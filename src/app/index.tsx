import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { CITIES } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { useArrival } from '@/data/arrivals';
import { useConfirm } from '@/data/confirm';
import { useInvite } from '@/data/invite';
import { useRecovery } from '@/data/recovery';
import { FRIENDS } from '@/data/people';
import { Avatar } from '@/features/shared';
import { useStore } from '@/store';
import { signOut, useSync } from '@/store/sync';
import { Button, Col, Muted, Page, Row, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { USMap } from '@/ui/us-map';

const COUNT = CITIES.length, HOODS = CITIES.reduce((n, c) => n + c.hoodCount, 0);
export default function Landing() {
  const t = useTheme(), { tablet, width } = useLayout(), onboarded = useStore((s) => s.onboarded), loadDemo = useStore((s) => s.loadDemoAccount), signedIn = useSync((s) => !!s.email), who = useSync((s) => (s.username ? `@${s.username}` : s.email));
  const resetting = useRecovery((s) => !!s.link), confirming = useConfirm((s) => !!s.link), invited = useInvite((s) => !!s.from), arrived = useArrival((s) => !!s.at), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [leaving, setLeaving] = useState(false), [stuck, setStuck] = useState(false), [state, setState] = useState('NY');
  // Opening the app signed in without having finished setup carries on with setup. Coming Back from there stays here.
  const { stay } = useLocalSearchParams<{ stay?: string }>(), [unfinished] = useState(() => !stay && !onboarded && !!useStore.getState().account), named = useSync((s) => !!s.username);
  if (resetting || confirming) return <Redirect href="/account" />;
  if (invited && ACCOUNTS && !busy) return <Redirect href="/invite" />;
  if (arrived && ACCOUNTS && !busy) return <Redirect href="/together" />;
  if (onboarded && !busy) return <Redirect href="/feed" />;
  if (unfinished && named && !busy) return <Redirect href="/onboarding" />;
  const demo = () => { setBusy(true); setFailed(false); loadDemo().then(() => router.replace('/feed'), () => { setBusy(false); setFailed(true); }); };
  const leave = () => { setLeaving(true); setStuck(false); signOut().catch(() => setStuck(true)).finally(() => setLeaving(false)); };
  return (
    <Page max={1080}>
      <T v="heading">{BRAND.name}</T>
      <View style={{ flexDirection: tablet ? 'row' : 'column-reverse', gap: tablet ? 44 : 18, alignItems: tablet ? 'center' : undefined }}>
        <Col gap={16} style={{ flex: tablet ? 1 : undefined }}>
          <T v="hero" style={tablet ? { fontSize: 60, lineHeight: 62 } : width < 360 ? { fontSize: 38, lineHeight: 41 } : undefined}>{'One day in town? Do what locals\u00a0do.'}</T>
          <T>Pick a place and we’ll plan you one good day there. Tell us what you love at home and the next one will fit you better.</T>
          {signedIn && <Button title="Finish setting up" onPress={() => router.push('/onboarding')} />}
          <Button kind={signedIn ? 'quiet' : 'main'} title="Plan a day now" onPress={() => router.push('/plan')} />
          {!signedIn && <Button kind="quiet" title="Teach it my taste first" onPress={() => router.push('/onboarding')} />}
          <View style={{ alignItems: 'center' }}>
            {signedIn && <Muted center>Signed in as {who}</Muted>}
            {ACCOUNTS && <Row gap={24} wrap style={{ justifyContent: 'center' }}>{signedIn
              ? <><Button kind="plain" title="Your account" onPress={() => router.push('/account')} /><Button kind="plain" title={leaving ? 'Signing out…' : 'Sign out'} disabled={leaving} onPress={leave} /></>
              : <><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /><Button kind="plain" title="Make an account" onPress={() => router.push({ pathname: '/account', params: { make: '1' } })} /></>}</Row>}
            {stuck && <T>We couldn’t sign you out. Check your connection and try again.</T>}
            {!signedIn && <Button kind="plain" title={busy ? 'Opening…' : 'Look around as Sam (demo)'} disabled={busy} onPress={demo} />}
          </View>
          {failed && <T>That didn’t load. Check your connection and try again.</T>}
        </Col>
        <View style={{ flex: tablet ? 1.1 : undefined }}><USMap state={state} onState={setState} onCity={(id) => router.push({ pathname: '/city/[id]', params: { id } })} /><Muted center>{COUNT} cities, {HOODS.toLocaleString('en-US')} neighborhoods</Muted></View>
      </View>
      {!!FRIENDS.length && <Row gap={14} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 }}><Avatar id="u-bob" size={52} /><View style={{ flex: 1 }}><T v="item">Bob’s been. Trust Bob.</T><Muted>Pick a friend whose taste you’d follow anywhere, for food, music or museums.</Muted></View></Row>}
      <Muted>Places are real, from open maps. The people in the demo and their scores are made up.</Muted>
      <Row gap={20}><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /></Row>
    </Page>
  );
}
