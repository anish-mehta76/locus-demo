import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { BRAND } from '@/config/brand';
import { ACCOUNTS } from '@/data/account';
import { dropInvite, useInvite } from '@/data/invite';
import { askedSays } from '@/features/invite';
import { useStore } from '@/store';
import { askFriend, type Asked } from '@/store/friends';
import { useSync } from '@/store/sync';
import { Button, Col, Page, T } from '@/ui/kit';

/** Where someone lands from a friend's invite link, and again once they've made an account or signed in. */
export default function Invite() {
  const from = useInvite((s) => s.from), [who] = useState(from), account = useStore((s) => !!s.account), nameless = useSync((s) => s.nameless), me = useSync((s) => s.username);
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<Asked | null>(null), [failed, setFailed] = useState(false);
  if (!who || !ACCOUNTS) return <Redirect href="/" />;
  const at = `@${who}`, own = me === who;
  const leave = () => { dropInvite(); router.replace(!useStore.getState().onboarded ? (account ? '/onboarding' : '/') : account ? '/friends' : '/feed'); };
  const ask = () => { setBusy(true); setFailed(false); askFriend(who).then((r) => { setSaid(r); dropInvite(); }, () => setFailed(true)).finally(() => setBusy(false)); };
  if (said || own) return (
    <Page>
      <Col gap={6}><T v="title">{own ? 'This is your invite link' : said === 'nobody' ? 'We couldn’t find them' : said === 'asked' || said === 'waiting' ? 'Request sent' : said === 'many' ? 'Not sent yet' : 'You’re following them'}</T>
        <T>{own ? 'Send it to a friend, and they can follow you.' : said === 'nobody' ? `Nobody goes by ${at} now. They may have changed their username, so ask them for a new link.` : askedSays(said!, at, true)}</T></Col>
      <Button title="Continue" onPress={leave} />
    </Page>
  );
  return (
    <Page>
      <Col gap={6}><T v="title">{account && !nameless ? `Follow ${at}?` : `${at} invited you to ${BRAND.name}`}</T>
        <T>{nameless ? 'Pick a username first, then you can follow them.' : account ? 'If they approve who follows them, we’ll ask them first. Then you’ll see their picks, and they can follow you back to see yours.' : 'Make a free account to follow them, see each other’s favorite places and plan days out.'}</T></Col>
      {failed && <T>That didn’t go through. Check your connection and try again.</T>}
      {nameless ? <Button title="Pick a username" onPress={() => router.push('/account')} />
        : account ? <Button title={busy ? 'One moment…' : `Follow ${at}`} disabled={busy} onPress={ask} />
          : <><Button title="Make an account" onPress={() => router.push({ pathname: '/account', params: { make: '1' } })} /><Button kind="quiet" title="I have an account" onPress={() => router.push('/account')} /></>}
      <Button kind="plain" title="Not now" disabled={busy} onPress={leave} />
    </Page>
  );
}
