import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { canSee, tasteMatch } from '@/logic/ratings';
import { useMutuals, useStore, useWorld } from '@/store';
import { answerFriend, askFriend, unfollow } from '@/store/friends';
import { useSync } from '@/store/sync';
import { CATEGORY_LABEL, type Category, type User } from '@/types';
import { Check, Plus, X } from '@/ui/icons';
import { Button, Col, IconButton, Input, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { WAYS, type WayId } from './friends-art';
import { askedSays, InviteFriends } from './invite';
import { PeopleLikeYou } from './overlap';
import { FollowButton } from './profile-header';
import { Avatar } from './shared';
import { Shelf } from './shelf';

const OFFLINE = 'That didn’t go through. Check your connection and try again.';
/** The people around this account, without anyone blocked. */
export function usePeopleHere() {
  const s = useStore(), w = useWorld(), known = (ids: string[]) => ids.flatMap((id) => { const u = w.user(id); return u && !s.blocked.includes(id) ? [u] : []; });
  return { friends: known(s.friends), incoming: known(s.incoming), outgoing: known(s.outgoing), back: known(s.followers.filter((id) => !s.friends.includes(id) && !s.outgoing.includes(id))).slice(0, 3) };
}
function useJob() {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  return { busy, said, setSaid, run: async (job: () => Promise<unknown>) => { setBusy(true); setSaid(''); try { await job(); } catch { setSaid(OFFLINE); } setBusy(false); } };
}
/** Everyone they follow. Touch a face to do something with that person. */
export function Faces({ friends, onOpen, onAdd }: { friends: User[]; onOpen: (u: User) => void; onAdd: () => void }) {
  const t = useTheme(), cell = (key: string, name: string, label: string, go: () => void, inside: React.ReactNode) => <Press key={key} label={label} onPress={go} style={{ width: 76 }}><Col gap={6} style={{ alignItems: 'center' }}>{inside}<T v="small" bold lines={1} center>{name}</T></Col></Press>;
  return <Shelf label="People you follow" gap={6}>
    {cell('add', 'Add', 'Add friends', onAdd, <View style={[{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.c.accent, alignItems: 'center', justifyContent: 'center' }, t.edge]}><Plus size={26} color={t.c.onAccent} strokeWidth={2.4} /></View>)}
    {friends.map((u) => cell(u.id, u.name.split(' ')[0], `${u.name}. Do something together, or see their places`, () => onOpen(u), <Avatar id={u.id} size={64} />))}
  </Shelf>;
}
/** Someone asking to follow, answered on the spot. */
export function Requests({ incoming }: { incoming: User[] }): React.ReactNode {
  const t = useTheme(), { busy, said, run } = useJob();
  if (!incoming.length) return null;
  return <Col gap={8}>{incoming.map((u) => <Row key={u.id} gap={12} style={[{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, padding: 14 }, t.edge]}><Avatar id={u.id} /><View style={{ flex: 1 }}><T v="item" lines={1}>{u.name}</T><Muted>Wants to follow you</Muted></View>
    <IconButton icon={X} size={44} label={`No thanks, ${u.name}`} fill={t.c.card} disabled={busy} onPress={() => run(() => answerFriend(u.id, false))} /><IconButton icon={Check} size={44} label={`Accept ${u.name}`} fill={t.c.action} color={t.c.onAction} disabled={busy} onPress={() => run(() => answerFriend(u.id, true))} /></Row>)}{!!said && <T>{said}</T>}</Col>;
}
/** One friend, and what you could do with them. */
export function PersonSheet({ u, onClose, onWay }: { u: User | null; onClose: () => void; onWay: (way: WayId, id: string) => void }) {
  return <Sheet open={!!u} onClose={onClose} title={u?.name ?? ''}>{u && <Person u={u} onClose={onClose} onWay={onWay} />}</Sheet>;
}
function Person({ u, onClose, onWay }: { u: User; onClose: () => void; onWay: (way: WayId, id: string) => void }) {
  const t = useTheme(), w = useWorld(), trust = useStore((s) => s.trust[u.id]), both = useMutuals().includes(u.id), m = tasteMatch(w, u.id, place), trusted = Object.keys(trust ?? {}) as Category[];
  const facts = [!canSee(w, u.id) ? 'Keeps their places private' : m !== null && `${m}% taste match`, trusted.length && `Trusted on ${trusted.map((c) => CATEGORY_LABEL[c].toLowerCase()).join(', ')}`].filter(Boolean).join('. ');
  return (
    <>
      <Row gap={14}><Avatar id={u.id} size={64} /><View style={{ flex: 1 }}><T lines={2}>{u.bio || `@${u.username}`}</T>{!!facts && <Muted>{facts}</Muted>}</View></Row>
      {both ? <Col gap={8}>{(Object.keys(WAYS) as WayId[]).map((id) => <Press key={id} label={`${WAYS[id].title} with ${u.name}`} onPress={() => onWay(id, u.id)} style={{ backgroundColor: WAYS[id].bg, borderRadius: 18, paddingHorizontal: 18, minHeight: 54 }}><T bold color={t.art.dark}>{WAYS[id].title} with {u.name.split(' ')[0]}</T></Press>)}</Col>
        : <Muted>Once {u.name} follows you back, you can pick places and plan days together.</Muted>}
      <Button kind="quiet" title="See their places and lists" onPress={() => { onClose(); setTimeout(() => router.push({ pathname: '/friend/[id]', params: { id: u.id } }), 0); }} />
    </>
  );
}
/** Every way to find someone, and anyone still waiting. Out of the way until it's wanted. */
export function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) { return <Sheet open={open} onClose={onClose} title="Add friends">{open && <Add onClose={onClose} />}</Sheet>; }
function Add({ onClose }: { onClose: () => void }) {
  const s = useStore(), real = !!s.account, me = useSync((x) => x.username), { outgoing, back } = usePeopleHere(), [q, setQ] = useState(''), { busy, said, setSaid, run } = useJob();
  const add = () => run(async () => { const who = q.trim().replace(/^@/, ''), r = await askFriend(who); if (r !== 'nobody') setQ(''); setSaid(askedSays(r, who, real)); });
  return (
    <Col gap={26}>
      <Col gap={8}><Row><Input label="Username" placeholder="Their username" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => q.trim() && !busy && add()} style={{ flex: 1, minWidth: 0 }} /><Button title="Follow" disabled={!q.trim() || busy} onPress={add} /></Row>
        {!!said && <T>{said}</T>}{!!me && <Muted>Yours is @{me}.</Muted>}</Col>
      {ACCOUNTS && !real && <Col gap={8}><T>The people here are samples. Sign in to add real friends.</T><Button kind="quiet" title="Sign in" onPress={() => { onClose(); setTimeout(() => router.push('/account'), 0); }} /></Col>}
      {real && !!me && <InviteFriends key={me} me={me} />}
      {!!back.length && <Col gap={4}><T v="item">Follow them back?</T>{back.map((u) => <Row key={u.id} gap={12} style={{ minHeight: 56 }}><Avatar id={u.id} /><T v="item" lines={1} style={{ flex: 1 }}>{u.name}</T><FollowButton u={u} back /></Row>)}</Col>}
      {!!outgoing.length && <Col gap={4}><T v="item">Waiting for a yes</T>{outgoing.map((u) => <Row key={u.id} gap={12} style={{ minHeight: 56 }}><Avatar id={u.id} /><T v="item" lines={1} style={{ flex: 1 }}>{u.name}</T>{u.demo ? <Button kind="plain" title="Demo: accept" onPress={() => s.set({ outgoing: s.outgoing.filter((x) => x !== u.id), friends: [...s.friends, u.id] })} /> : <Button kind="plain" title="Take it back" disabled={busy} onPress={() => run(() => unfollow(u.id))} />}</Row>)}</Col>}
      <PeopleLikeYou />
    </Col>
  );
}
