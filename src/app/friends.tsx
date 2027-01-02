import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AddSheet, Faces, PersonSheet, Requests, usePeopleHere } from '@/features/friends-people';
import { GoingOn, Ways } from '@/features/friends-together';
import type { WayId } from '@/features/friends-art';
import { FriendsSaved } from '@/features/overlap';
import { homeCity } from '@/features/shared';
import { StartList } from '@/features/shared-lists';
import { useStore } from '@/store';
import { refreshPeople } from '@/store/friends';
import { usePeople } from '@/store/people';
import type { User } from '@/types';
import { Button, Col, Muted, Page, Row, T } from '@/ui/kit';

/** Who's around, what needs them, and three things to do together. Finding people stays behind Add. */
export default function Friends() {
  const real = useStore((s) => !!s.account), homeHood = useStore((s) => s.homeHood), ready = usePeople((x) => x.ready), failed = usePeople((x) => x.failed), { friends, incoming } = usePeopleHere();
  const [adding, setAdding] = useState(false), [who, setWho] = useState<User | null>(null), [list, setList] = useState<{ with?: string } | null>(null);
  useEffect(() => { if (real) void refreshPeople().catch(() => undefined); }, [real]);
  const start = (way: WayId, id?: string) => {
    setWho(null);
    if (way === 'list') setTimeout(() => setList({ with: id }), who ? 420 : 0); // iPhone can't open one sheet while another is still closing
    else setTimeout(() => router.push({ pathname: way === 'pick' ? '/decide/new' : '/vote/new', params: id ? { with: id } : {} }), 0);
  };
  return (
    <Page max={760}>
      <T v="title">Friends</T>
      {real && !ready ? (failed ? <Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>We couldn’t load the people you follow.</T><Button kind="quiet" title="Try again" onPress={() => void refreshPeople().catch(() => undefined)} /></Row> : <Muted>Finding your people…</Muted>)
        : friends.length ? <Faces friends={friends} onOpen={setWho} onAdd={() => setAdding(true)} /> : <Col gap={12}><T>Add one person whose picks you’d trust blind. You’ll see their favorite places, and you can plan together.</T><Button title="Add friends" onPress={() => setAdding(true)} /></Col>}
      <Requests incoming={incoming} />
      <GoingOn />
      <Ways onPick={(way) => start(way)} />
      {!!friends.length && <FriendsSaved cityId={homeCity(homeHood).id} />}
      <AddSheet open={adding} onClose={() => setAdding(false)} />
      <PersonSheet u={who} onClose={() => setWho(null)} onWay={start} />
      <StartList open={!!list} onClose={() => setList(null)} with={list?.with} />
    </Page>
  );
}
