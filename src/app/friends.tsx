import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { FRIENDS } from '@/data/people';
import { FriendsSaved, PeopleLikeYou } from '@/features/overlap';
import { Avatar, FriendLine, homeCity } from '@/features/shared';
import { canSee, tasteMatch } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import { CATEGORY_LABEL, type Category } from '@/types';
import { Button, Col, Input, Muted, Page, Press, Row, Section, T } from '@/ui/kit';

export default function Friends() {
  const s = useStore(), w = useWorld(), [q, setQ] = useState(''), [msg, setMsg] = useState('');
  const add = () => {
    const u = FRIENDS.find((x) => x.username === q.trim().toLowerCase().replace(/^@/, ''));
    if (!u) return setMsg(`Nobody goes by “${q.trim()}”. In this demo, try “lena”.`);
    if (s.friends.includes(u.id)) return setMsg(`You and ${u.name} are already friends.`);
    if (s.incoming.includes(u.id)) return setMsg(`${u.name} already asked you. Say yes below.`);
    if (!s.outgoing.includes(u.id)) s.set({ outgoing: [...s.outgoing, u.id] });
    setQ(''); setMsg(`Asked ${u.name}. You’ll be friends once they accept.`);
  };
  const friends = s.friends.filter((f) => !s.blocked.includes(f));
  const name = (id: string) => w.user(id)!.name;
  return (
    <Page max={760}>
      <T v="title">Friends</T>
      <Col gap={8}><Row><Input label="Add by username" placeholder="Add by username" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => q.trim() && add()} style={{ flex: 1, minWidth: 0 }} /><Button title="Ask" disabled={!q.trim()} onPress={add} /></Row>{!!msg && <T>{msg}</T>}</Col>
      {!!s.incoming.length && <Section title="Wants to be friends">{s.incoming.map((id) => <Row key={id} gap={12} wrap><Avatar id={id} /><View style={{ flex: 1, minWidth: 120 }}><T v="item">{name(id)}</T><Muted>{w.user(id)!.bio}</Muted></View><Button title="Accept" onPress={() => s.set({ incoming: s.incoming.filter((x) => x !== id), friends: [...s.friends, id] })} /><Button kind="plain" title="No thanks" onPress={() => s.set({ incoming: s.incoming.filter((x) => x !== id) })} /></Row>)}</Section>}
      {!!s.outgoing.length && <Section title="Waiting on them">{s.outgoing.map((id) => <Row key={id} style={{ justifyContent: 'space-between' }}><T v="item">{name(id)}</T><Button kind="plain" title="Demo: accept as them" onPress={() => s.set({ outgoing: s.outgoing.filter((x) => x !== id), friends: [...s.friends, id] })} /></Row>)}</Section>}
      <Section title="Your people">
        {!friends.length && <T>Nobody yet. Add one friend whose picks you’d follow blind.</T>}
        {friends.map((id) => {
          const m = tasteMatch(w, id, place), trusted = Object.keys(s.trust[id] ?? {}) as Category[];
          return <Press key={id} label={`Open ${name(id)}`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id } })} style={{ paddingBottom: 6 }}><FriendLine id={id} /><Muted style={{ marginLeft: 56 }}>{!canSee(w, id) ? 'Keeps their map and lists private' : `See their map and lists${m === null ? '' : `. ${m}% taste match`}`}{trusted.length ? `. Trusted on ${trusted.map((c) => CATEGORY_LABEL[c].toLowerCase()).join(', ')}` : ''}</Muted></Press>;
        })}
      </Section>
      <PeopleLikeYou />
      {!!friends.length && <FriendsSaved cityId={homeCity(s.homeHood).id} />}
    </Page>
  );
}
