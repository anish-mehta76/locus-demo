import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { MOST_ACTIVE } from '@/config/challenges';
import { hood, hoodsOf } from '@/data';
import { choiceName, dropped, friendsLine, hasRoom, offers, pickedBy, started, type Offer } from '@/logic/challenges';
import { useStore } from '@/store';
import { refreshPeople } from '@/store/friends';
import { ChevronRight } from '@/ui/icons';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { useChallenges, useFinishes, useNext, type Board, type Mine } from './challenges-data';
import { ChallengeAFriend, ChallengeBadge, ChallengeLine, Finished, sentence, titleOf, Won } from './challenges-parts';
import { factLine, Loading, PlaceRow } from './shared';

const save = (challenges: Record<string, number>) => useStore.getState().set({ challenges }), saved = () => useStore.getState().challenges;
const list = (n: string[]) => (n.length < 3 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

export function ChallengesPage() {
  const b = useChallenges(true), { won, close } = useFinishes(b), [pick, setPick] = useState<Offer | null>(null), { pick: asked } = useLocalSearchParams<{ pick?: string }>(), [met, setMet] = useState(false), [stop, setStop] = useState<Mine | null>(null);
  const { taken, facts, around, input, friends, ready } = b, active = b.rows.filter((r) => !r.pr.done), done = b.rows.filter((r) => r.pr.done).sort((x, y) => y.pr.finished! - x.pr.finished!), room = hasRoom(b.rows);
  const open = useMemo(() => (ready ? offers(taken, facts, around, { taste: input.taste, kinds: input.kinds, friends, inHood: hood }) : []), [ready, taken, facts, around, input, friends]);
  // Came here for one in particular: open it, once.
  if (ready && asked && !met) { setMet(true); setPick(open.find((o) => o.def.id === asked) ?? null); }
  if (!ready) return <Page back><T v="title">Challenges</T><Loading name="your challenges" failed={b.failed} retry={b.retry} /></Page>;
  return (
    <Page back max={760}>
      <Col gap={4}><T v="title">Challenges</T><Muted>Small reasons to go somewhere new. Take as long as you like. Visits count from the day you start.</Muted></Col>
      <Section title="Yours" action={active.length ? <Muted>{active.length} of {MOST_ACTIVE}</Muted> : undefined}>
        {active.length ? active.map((m) => <Card key={m.c.id} b={b} m={m} onStop={() => setStop(m)} />) : <T>{open.length ? 'Nothing going right now. Pick one below.' : 'Nothing going right now.'}</T>}
      </Section>
      {!!done.length && <Section title="Finished"><Finished rows={done} /></Section>}
      <Section title="Take one on">
        {!room && <T>You have {MOST_ACTIVE} going. Finish or stop one to take on another.</T>}
        {open.length ? <View>{open.map((o) => <OfferRow key={o.def.id} o={o} onPress={() => setPick(o)} />)}</View> : <T>There’s nothing else to take on around {hood(around.home.id).name} for now.</T>}
      </Section>
      {pick && <OfferSheet key={pick.def.id} o={pick} room={room} onClose={() => setPick(null)} />}
      <Sheet open={!!stop} onClose={() => setStop(null)} title="Stop this challenge?">
        <T>Your visits and rankings stay. Your progress on “{stop ? titleOf(stop) : ''}” goes, and it starts from zero if you take it on again.</T>
        <Button title="Keep going" onPress={() => setStop(null)} /><Button kind="quiet" title="Stop it" onPress={() => { if (stop) save(dropped(saved(), stop.c.id)); setStop(null); }} />
      </Sheet>
      <Won m={won} onClose={close} />
    </Page>
  );
}
const nameOf = (o: Offer, key: string) => choiceName({ def: o.def, key }, hood, key.includes(':') ? hoodsOf(key.split(':')[0]) : []);
function OfferRow({ o, onPress }: { o: Offer; onPress: () => void }) {
  const t = useTheme(), key = o.keys[0] ?? '', title = o.def.title(nameOf(o, key));
  return <Press label={title} onPress={onPress}><Row gap={12} style={{ paddingVertical: 8 }}><ChallengeBadge def={o.def} /><View style={{ flex: 1 }}><T v="item">{title}</T><Muted>{o.why(key)}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>;
}
function OfferSheet({ o, room, onClose }: { o: Offer; room: boolean; onClose: () => void }) {
  const [key, setKey] = useState(o.keys[0] ?? ''), name = nameOf(o, key), what = o.def.what(name);
  const take = () => { save(started(saved(), key ? `${o.def.id}:${key}` : o.def.id, Date.now())); onClose(); };
  return (
    <Sheet open onClose={onClose} title={o.def.title(name)}>
      <Row gap={14}><ChallengeBadge def={o.def} size={64} /><Col gap={2} style={{ flex: 1 }}><T>{sentence(what)}</T><Muted>{o.why(key)}</Muted></Col></Row>
      {o.keys.length > 1 && <Row wrap>{o.keys.map((k) => { const n = nameOf(o, k); return <Chip key={k} title={n[0].toUpperCase() + n.slice(1)} on={k === key} onPress={() => setKey(k)} />; })}</Row>}
      {!room && <Muted>You have {MOST_ACTIVE} going. Finish or stop one first.</Muted>}
      <Button title="Take it on" disabled={!room} onPress={take} />
    </Sheet>
  );
}
function Card({ b, m, onStop }: { b: Board; m: Mine; onStop: () => void }) {
  const t = useTheme(), { c: { def }, pr } = m, next = useNext(b, m), what = def.what(m.name), waiting = !!def.picks && b.people !== 'ready', [busy, setBusy] = useState(false);
  const area = def.choice === 'area' || def.choice === 'borough';
  return (
    <Col gap={14} style={{ borderRadius: t.radius, borderWidth: 1, borderColor: t.c.line, padding: 16 }}>
      <ChallengeLine m={m} />
      <Col gap={2}><T>{sentence(what)}</T>{!!pr.places.length && <Muted>So far: {list(pr.places.map((p) => p.name))}.</Muted>}</Col>
      {pr.unranked.slice(0, 2).map((p) => <PlaceRow key={p.id} place={p} note="You’ve been. Rank it to make it count." right={<T v="small" bold>Rank it</T>} />)}
      {waiting ? (b.people === 'failed' ? <Col gap={8} style={{ alignItems: 'flex-start' }}><T>We couldn’t load your friends’ places.</T><Button kind="quiet" title="Try again" disabled={busy} onPress={() => { setBusy(true); refreshPeople().catch(() => undefined).finally(() => setBusy(false)); }} /></Col> : <Muted>Finding your friends’ places…</Muted>)
        : !next.ready ? (next.failed ? <Col gap={8} style={{ alignItems: 'flex-start' }}><T>We couldn’t load places there.</T><Button kind="quiet" title="Try again" onPress={next.retry} /></Col> : <Muted>Finding places…</Muted>)
        : next.places.length ? <Col gap={2}><T v="small" bold>{next.spot ? `These would count, in ${hood(next.spot).name}` : 'These would count'}</T><View>{next.places.map((p) => <PlaceRow key={p.id} place={p} note={[factLine(p), def.picks && pickedBy(b.friends, p.id)].filter(Boolean).join('. ')} right={<ChevronRight size={18} color={t.c.muted} />} />)}</View></Col>
          : <Muted>We can’t find another place for this one {area ? 'there' : 'near you'}. Anywhere that fits still counts.</Muted>}
      {!!next.friends.length && <Muted>{friendsLine(next.friends, area ? '' : ' near home')}{b.real ? '' : ' Sample friends.'}</Muted>}
      <Row wrap gap={16} style={{ alignItems: 'flex-start' }}><ChallengeAFriend what={what} /><Button kind="plain" title="Stop" onPress={onStop} /></Row>
    </Col>
  );
}
