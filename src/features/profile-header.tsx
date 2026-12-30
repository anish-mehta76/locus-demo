import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { choosePhotos } from '@/data/my-photos-pick';
import { SMALL } from '@/data/my-photos-jpeg';
import { hood } from '@/data';
import { readBanner } from '@/logic/extras';
import { useStore, useWorld } from '@/store';
import { follow } from '@/store/friends';
import type { User } from '@/types';
import { Camera } from '@/ui/icons';
import { Button, Col, Input, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { BannerArt, ChooseExtras, Ringed } from './extras';
import { Avatar } from './shared';

export type Stat = { n: number; title: string; onPress: () => void };
/** The top of anyone's page: picture, numbers, name, a line about them. */
export function ProfileHeader({ id, name, bio, line, stats, ring, banner, onPhoto, children }: { id: string; name: string; bio?: string; line: string; stats: Stat[]; /** Extras they've chosen, by id. */ ring?: string; banner?: string; /** Your own page only. */ onPhoto?: () => void; children: ReactNode }) {
  const t = useTheme(), { tablet } = useLayout(), size = tablet ? 124 : 88, top = !!readBanner(banner);
  const words = <Col gap={3}><T v="heading" style={tablet ? { fontSize: 28, lineHeight: 34 } : undefined}>{name}</T>{!!bio && <T>{bio}</T>}<Muted>{line}</Muted></Col>;
  const face = <View style={top && { marginTop: tablet ? -58 : 0, borderRadius: size, borderWidth: 4, borderColor: t.c.bg, backgroundColor: t.c.bg }}><Ringed ring={ring} size={size}><Avatar id={id} size={size} /></Ringed>{onPhoto && <View style={{ position: 'absolute', right: -3, bottom: -3, width: 32, height: 32, borderRadius: 16, borderWidth: 3, borderColor: t.c.bg, backgroundColor: t.c.accent, alignItems: 'center', justifyContent: 'center' }}><Camera size={14} color={t.c.onAccent} strokeWidth={2.4} /></View>}</View>;
  const numbers = <Row gap={0} style={tablet ? { gap: 28 } : { flex: 1, justifyContent: 'space-around' }}>{stats.map((s) => <Press key={s.title} label={`${s.n} ${s.title}`} onPress={s.onPress} style={{ minWidth: 64 }}><T v="heading" center={!tablet} style={{ fontSize: 23 }}>{s.n}</T><Muted center={!tablet}>{s.title}</Muted></Press>)}</Row>;
  return (
    <Col gap={14}>
      {top && <BannerArt id={banner!} height={tablet ? 150 : 108} radius={t.radius} />}
      <Row gap={tablet ? 32 : 14} style={top && (tablet ? { alignItems: 'flex-start', paddingLeft: 20 } : { alignItems: 'flex-end', marginTop: -58, paddingLeft: 10 })}>
        {onPhoto ? <Press label="Change your profile" onPress={onPhoto}>{face}</Press> : face}
        {tablet ? <Col gap={8} style={{ flex: 1 }}>{words}{numbers}</Col> : numbers}
      </Row>
      {!tablet && words}
      <Row gap={10}>{children}</Row>
    </Col>
  );
}
const BIO = 150;
export function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Edit profile">{open && <Form onClose={onClose} />}</Sheet>;
}
function Form({ onClose }: { onClose: () => void }) {
  const s = useStore(), [name, setName] = useState(s.name), [bio, setBio] = useState(s.bio), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const pick = () => { setFailed(false); choosePhotos(1, () => setBusy(true), SMALL).then((r) => { if (r.photos[0]) s.set({ photo: r.photos[0] }); else if (r.failed) setFailed(true); }, () => setFailed(true)).finally(() => setBusy(false)); };
  return (
    <>
      <Row gap={18}><Ringed ring={s.ring} size={88}><Avatar id="me" size={88} /></Ringed><Col gap={0} style={{ alignItems: 'flex-start' }}><Button kind="plain" title={busy ? 'One moment…' : s.photo ? 'Change photo' : 'Add a photo'} disabled={busy} onPress={pick} />{!!s.photo && <Button kind="plain" title="Remove photo" onPress={() => s.set({ photo: '' })} />}</Col></Row>
      {failed && <T>We couldn’t read that picture. Try another one.</T>}
      <Col gap={6}><T v="small" bold>Name</T><Input label="Name" value={name} onChangeText={setName} maxLength={40} /></Col>
      <Col gap={6}><Row style={{ justifyContent: 'space-between' }}><T v="small" bold>Bio</T><Muted>{bio.length} of {BIO}</Muted></Row><Input label="Bio" placeholder="Always knows a good bench" value={bio} onChangeText={setBio} maxLength={BIO} multiline style={{ minHeight: 88, paddingTop: 16, textAlignVertical: 'top' }} /></Col>
      <Muted>For now, your photo and bio are kept on this device and only you see them.</Muted>
      <ChooseExtras />
      <Button title="Save" disabled={!name.trim()} onPress={() => { s.set({ name: name.trim(), bio: bio.trim() }); onClose(); }} />
    </>
  );
}
/** Follow, Requested or Following, whichever is true now. */
export function FollowButton({ u, back, onFollowing }: { u: User; /** They already follow you. */ back?: boolean; onFollowing?: () => void }) {
  const on = useWorld().friendIds.has(u.id), asked = useStore((s) => s.outgoing.includes(u.id));
  return on ? <Button kind="quiet" title="Following" onPress={onFollowing} disabled={!onFollowing} /> : <Button kind={asked ? 'quiet' : 'main'} title={asked ? 'Requested' : back ? 'Follow back' : 'Follow'} disabled={asked} onPress={() => void follow(u).catch(() => undefined)} />;
}
/** Followers or following. */
export function PeopleSheet({ title, people, empty, onClose }: { title: string | null; people: User[]; empty: string; onClose: () => void }) {
  const mine = useStore((s) => s.followers);
  return (
    <Sheet open={!!title} onClose={onClose} title={title ?? ''}>
      {!people.length && <T>{empty}</T>}
      {people.map((u) => <Row key={u.id} gap={12}><Press role="link" label={`Open ${u.name}`} onPress={() => { onClose(); router.push({ pathname: '/friend/[id]', params: { id: u.id } }); }} style={{ flex: 1, minWidth: 0 }}><Row gap={12} style={{ minHeight: 56 }}><Avatar id={u.id} /><View style={{ flex: 1 }}><T v="item" lines={1}>{u.name}</T><Muted lines={1}>{u.homeHood ? hood(u.homeHood).name : `@${u.username}`}</Muted></View></Row></Press><FollowButton u={u} back={mine.includes(u.id)} /></Row>)}
    </Sheet>
  );
}
