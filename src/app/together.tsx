import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { BRAND } from '@/config/brand';
import { ACCOUNTS } from '@/data/account';
import { dropArrival, useArrival } from '@/data/arrivals';
import { useStore } from '@/store';
import { joinDecision } from '@/store/decisions';
import { joinSharedList } from '@/store/shared-lists';
import { useSync } from '@/store/sync';
import { Button, Col, Page, T } from '@/ui/kit';

const SAY = {
  decide: { title: 'You’re invited to help decide', line: 'Say what you’re in the mood for, swipe a few places, and see where everyone agrees.', go: 'Join in' },
  list: { title: 'You’re invited to a shared list', line: 'Add places, leave notes and vote on what everyone else has added.', go: 'Open the list' },
} as const;
/** Where a link to a group decision or a shared list lands, and again once they've made an account or signed in. */
export default function Together() {
  const at = useArrival((s) => s.at), [here] = useState(at), account = useStore((s) => !!s.account), onboarded = useStore((s) => s.onboarded), nameless = useSync((s) => s.nameless);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  if (!here || !ACCOUNTS) return <Redirect href="/" />;
  const say = SAY[here.to], leave = () => { dropArrival(); router.replace(onboarded ? '/feed' : account ? '/onboarding' : '/'); };
  const join = () => {
    setBusy(true); setProblem('');
    (here.to === 'decide' ? joinDecision(here.code) : joinSharedList(here.code)).then((id) => {
      if (!id) return setProblem('This link doesn’t work any more. Ask whoever sent it for a new one.');
      dropArrival(); router.replace(here.to === 'decide' ? { pathname: '/decide/[id]', params: { id } } : { pathname: '/shared-list/[id]', params: { id } });
    }, () => setProblem('That didn’t go through. Check your connection and try again.')).finally(() => setBusy(false));
  };
  return (
    <Page>
      <Col gap={6}><T v="title">{say.title}</T><T>{account ? say.line : `${say.line} You’ll need a free ${BRAND.name} account.`}</T></Col>
      {!!problem && <T>{problem}</T>}
      {nameless ? <Button title="Pick a username" onPress={() => router.push('/account')} />
        : account && !onboarded ? <Button title="Finish setting up first" onPress={() => router.push('/onboarding')} />
          : account ? <Button title={busy ? 'One moment…' : say.go} disabled={busy} onPress={join} />
            : <><Button title="Make an account" onPress={() => router.push({ pathname: '/account', params: { make: '1' } })} /><Button kind="quiet" title="I have an account" onPress={() => router.push('/account')} /></>}
      <Button kind="plain" title="Not now" disabled={busy} onPress={leave} />
    </Page>
  );
}
