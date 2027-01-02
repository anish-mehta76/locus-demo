import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ACCOUNTS } from '@/data/account';
import { Appearance } from '@/features/appearance';
import { ShareCard } from '@/features/feed';
import { useStore } from '@/store';
import { unblockEveryone } from '@/store/friends';
import { deleteEverything, signOut, startOver, useSync } from '@/store/sync';
import type { Privacy } from '@/types';
import { Button, Muted, Page, Row, Section, Segments, Sheet, T } from '@/ui/kit';

const WHO: Record<Privacy, string> = {
  everyone: 'Anyone with an account can follow you and see your photo, bio, places, scores and lists.', friends: 'People ask to follow you. Once you say yes, they see your photo, bio, places, scores and lists.', me: 'Nobody sees your photo, bio, places, scores or lists, not even people who follow you.',
};
/** How the app looks, who sees what, and the account itself. */
export default function Settings() {
  const s = useStore(), sync = useSync(), [gone, setGone] = useState(false), [over, setOver] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  return (
    <Page back>
      <T v="title">Settings</T>
      <Appearance />
      <Section title="Who sees your map and lists">
        <Segments label="Who sees your map and lists" value={s.privacy} onChange={(privacy) => s.set({ privacy })} options={[{ id: 'everyone', title: 'Everyone' }, { id: 'friends', title: 'Followers' }, { id: 'me', title: 'Only me' }]} />
        <T>{WHO[s.privacy]}</T>
        <Muted>Your scores can still count in big averages, without your name.</Muted>
      </Section>
      <ShareCard />
      <Section title="Account">
      {ACCOUNTS && <Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{sync.username ? `@${sync.username}` : 'Only on this device'}</T><Muted>{sync.username ? sync.line : 'Make an account to keep your places if you switch phones.'}</Muted></View><Button kind="quiet" title={sync.username ? 'Manage' : 'Sign in'} onPress={() => router.push('/account')} /></Row>}
      {!!s.blocked.length && <Button kind="quiet" title={`Unblock everyone (${s.blocked.length})`} onPress={() => unblockEveryone().catch(() => setProblem('That didn’t go through. Try again in a moment.'))} />}
      <Row gap={20} wrap><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /><Button kind="plain" title="Start over" onPress={() => { setProblem(''); setOver(true); }} /><Button kind="plain" title="Delete account" onPress={() => { setProblem(''); setGone(true); }} /></Row>
      </Section>
      <Sheet open={over} onClose={() => !busy && setOver(false)} title="Are you sure you want to start over?">
        <T>This erases your photo, bio, taste, check-ins, ratings, tips, saved places, lists, journal and photos, challenges, plans and guides{sync.username ? ' on every device you use' : ' on this device'}. It can’t be undone.</T>
        {!!sync.username && <T>You keep your account: your username, email, password, followers, who you follow, shared lists and who you’ve blocked. You’ll have to set up again before anything shows on any device.</T>}
        {!!sync.username && <T bold>Only leaving this device? Sign out instead. Everything comes back when you sign in again.</T>}
        <Button title="Keep everything" disabled={busy} onPress={() => setOver(false)} />
        {!!sync.username && <Button kind="quiet" title="Sign out instead" disabled={busy} onPress={() => { setBusy(true); setProblem(''); signOut().then(() => { setOver(false); router.replace('/'); }, (e) => setProblem(e?.code === 'photos_waiting' ? 'Some journal photos aren’t in your account yet, and signing out would lose them. Tap it again to leave without them.' : 'We couldn’t save your latest changes, so you’re still signed in. Check your connection and try again.')).finally(() => setBusy(false)); }} />}
        <Button kind="quiet" title={busy ? 'One moment…' : 'Yes, erase and start over'} disabled={busy} onPress={() => { setBusy(true); setProblem(''); startOver().then(() => { setOver(false); router.replace(sync.username ? '/onboarding' : '/'); }, () => setProblem('That didn’t go through, so nothing was erased. Check your connection and try again.')).finally(() => setBusy(false)); }} />
        {!!problem && <T>{problem}</T>}
      </Sheet>
      <Sheet open={gone} onClose={() => setGone(false)} title="Delete your account?"><T>This erases your taste, check-ins, lists, journal, photos, followers and plans. It can’t be undone.</T><Button title="Delete everything" onPress={() => deleteEverything().then(() => { setGone(false); router.replace('/'); }, () => setProblem('That didn’t go through, so nothing was deleted. Check your connection and try again.'))} />{!!problem && <T>{problem}</T>}<Button kind="quiet" title="Keep it" onPress={() => setGone(false)} /></Sheet>
    </Page>
  );
}
