import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { DecideCard } from '@/features/decide';
import { SharedListsCard } from '@/features/shared-lists';
import { askedSays, InviteFriends } from '@/features/invite';
import { FriendsSaved, PeopleLikeYou } from '@/features/overlap';
import { FollowButton } from '@/features/profile-header';
import { Avatar, FriendLine, homeCity } from '@/features/shared';
import { canSee, tasteMatch } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import { answerFriend, askFriend, refreshPeople, unfollow } from '@/store/friends';
import { usePeople } from '@/store/people';
import { useSync } from '@/store/sync';
import { CATEGORY_LABEL, type Category } from '@/types';
import { Button, Col, Input, Muted, Page, Press, Row, Section, T } from '@/ui/kit';

const OFFLINE = 'That didn’t go through. Check your connection and try again.';
export default function Friends() {
  const s = useStore(), w = useWorld(), real = !!s.account, me = useSync((x) => x.username), ready = usePeople((x) => x.ready), failed = usePeople((x) => x.failed);
  const [q, setQ] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (real) void refreshPeople().catch(() => undefined); }, [real]);
  const run = async (job: () => Promise<unknown>) => { setBusy(true); setMsg(''); try { await job(); } catch { setMsg(OFFLINE); } setBusy(false); };
  const add = () => run(async () => {
    const who = q.trim().replace(/^@/, ''), r = await askFriend(who);
    if (r !== 'nobody') setQ('');
    setMsg(askedSays(r, who, real));
  });
  const known = (ids: string[]) => ids.flatMap((id) => { const u = w.user(id); return u && !s.blocked.includes(id) ? [u] : []; });
  const friends = known(s.friends), incoming = known(s.incoming), outgoing = known(s.outgoing), back = known(s.followers.filter((id) => !s.friends.includes(id) && !s.outgoing.includes(id))).slice(0, 3);
  return (
    <Page max={760}>
      <Col gap={2}><T v="title">Friends</T>{!!me && <Muted>You’re @{me}. People can follow you by that name.</Muted>}</Col>
      <Col gap={8}><Row><Input label="Follow by username" placeholder="Follow by username" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => q.trim() && !busy && add()} style={{ flex: 1, minWidth: 0 }} /><Button title="Follow" disabled={!q.trim() || busy} onPress={add} /></Row>{!!msg && <T>{msg}</T>}
        {ACCOUNTS && !real && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>These people are samples. Sign in to follow real ones.</Muted><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /></Row>}</Col>
      {real && !!me && <InviteFriends key={me} me={me} />}
      {!!incoming.length && <Section title="Wants to follow you">{incoming.map((u) => <Row key={u.id} gap={12} wrap><Avatar id={u.id} /><View style={{ flex: 1, minWidth: 120 }}><T v="item">{u.name}</T><Muted>{u.demo ? u.bio : `@${u.username}`}</Muted></View><Button title="Accept" disabled={busy} onPress={() => run(() => answerFriend(u.id, true))} /><Button kind="plain" title="No thanks" disabled={busy} onPress={() => run(() => answerFriend(u.id, false))} /></Row>)}</Section>}
      {!!outgoing.length && <Section title="Waiting on them">{outgoing.map((u) => <Row key={u.id} style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{u.name}</T>{u.demo ? <Button kind="plain" title="Demo: accept as them" onPress={() => s.set({ outgoing: s.outgoing.filter((x) => x !== u.id), friends: [...s.friends, u.id] })} /> : <Button kind="plain" title="Take it back" disabled={busy} onPress={() => run(() => unfollow(u.id))} />}</Row>)}</Section>}
      {!!back.length && <Section title="Follow them back?">{back.map((u) => <Row key={u.id} gap={12}><Press role="link" label={`Open ${u.name}`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: u.id } })} style={{ flex: 1, minWidth: 0 }}><Row gap={12} style={{ minHeight: 56 }}><Avatar id={u.id} /><View style={{ flex: 1 }}><T v="item" lines={1}>{u.name}</T><Muted lines={1}>Follows you</Muted></View></Row></Press><FollowButton u={u} back /></Row>)}</Section>}
      <DecideCard />
      <SharedListsCard />
      <Section title="People you follow">
        {real && !ready ? (failed ? <Col style={{ alignItems: 'flex-start' }}><T>We couldn’t load the people you follow.</T><Button kind="quiet" title="Try again" onPress={() => run(refreshPeople)} /></Col> : <Muted>Finding your people…</Muted>)
          : !friends.length && <T>Nobody yet. Start with one person whose picks you’d trust blind.</T>}
        {friends.map((u) => {
          const m = tasteMatch(w, u.id, place), trusted = Object.keys(s.trust[u.id] ?? {}) as Category[];
          return <Press key={u.id} label={`Open ${u.name}`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: u.id } })} style={{ paddingBottom: 6 }}><FriendLine id={u.id} /><Muted style={{ marginLeft: 56 }}>{!canSee(w, u.id) ? 'Keeps their map and lists private' : `See their map and lists${m === null ? '' : `. ${m}% taste match`}`}{trusted.length ? `. Trusted on ${trusted.map((c) => CATEGORY_LABEL[c].toLowerCase()).join(', ')}` : ''}</Muted></Press>;
        })}
      </Section>
      <PeopleLikeYou />
      {!!friends.length && <FriendsSaved cityId={homeCity(s.homeHood).id} />}
    </Page>
  );
}
