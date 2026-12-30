import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { city, type CityData } from '@/data';
import { LIMITS, SOMEONE, turnLine, type Answer, type Decision } from '@/logic/decide';
import { useStore, useWorld, useMutuals } from '@/store';
import { accept, answer, closeRound, inviteMore, leave, removePerson } from '@/store/decisions';
import { Users } from '@/ui/icons';
import { Button, Chip, Col, Muted, Page, Row, Section, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { AnswerForm } from './decide-answer';
import { decisionFacts, decisionName, Face, OFFLINE, PeopleList, ShareLink } from './decide-bits';
import { useDealer } from './decide-deal';
import { Results, Settled } from './decide-results';
import { SwipeRound } from './decide-swipe';

/** A group decision from one person's side: answer, wait, swipe, wait, pick, go. */
export function Room({ d, data, failed }: { d: Decision; data: CityData; failed: boolean }) {
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState<Answer | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), dealer = useDealer(d);
  const run = async (job: () => Promise<unknown>) => { setBusy(true); setProblem(''); try { return await job(); } catch { setProblem(OFFLINE); return undefined; } finally { setBusy(false); } };
  const finished = d.deck.every((id) => d.mine.votes[id]), sample = d.mode === 'sample';
  const save = (a: Answer) => { setEditing(false); setDraft(a); void run(() => answer(d.id, a)); }; // shows as answered at once, and comes back if it didn't go through
  const line = failed ? <Muted>We can’t reach the group right now. This may be out of date, and we’ll keep trying.</Muted> : null;
  const manage = <Manage d={d} busy={busy} run={run} />;

  // Each part gets its own key, so it opens at the top and not wherever the last one was scrolled to.
  if (d.myState === 'invited') return <Invited d={d} busy={busy} problem={problem} run={run} />;
  if (d.stage === 'settled') return <Page key="settled" back>{line}<Settled key={d.id} d={d} />{manage}</Page>;
  if (editing || (d.stage === 'asking' && !d.mine.answer)) return (
    <Page key="answer" back>
      <Col gap={6}><T v="title">{decisionName(d)}</T><T>{[decisionFacts(d), 'Say what you’re after. The group sees that you’ve answered, not what you said.'].filter(Boolean).join('. ')}</T></Col>
      {line}
      <AnswerForm outing={d.outing} places={data.places} hoods={data.hoods} initial={draft ?? d.mine.answer} busy={busy} problem={problem} go="That’s me" onSave={save}
        note={sample ? 'Your sample friends have already answered.' : 'Answers are added together with no names on them. In a very small group, people may still guess.'} />
      {editing ? <Button kind="plain" title="Never mind" onPress={() => setEditing(false)} /> : manage}
    </Page>
  );
  if (d.stage === 'picking') return <Results key={`results${d.round}`} d={d} dealer={dealer} onChangeAnswer={d.matches.length ? undefined : () => setEditing(true)} above={line} below={<>{!!problem && <T>{problem}</T>}{manage}</>} />;
  if (d.stage === 'swiping' && !finished) return <Page key={`swipe${d.round}`} back><SwipeRound key={`${d.id}${d.round}`} d={d} />{manage}</Page>;

  // Waiting: for answers, or for the others to finish swiping.
  const others = d.people.filter((p) => !p.me && p.state !== 'out'), asking = d.stage === 'asking', left = others.filter((p) => (asking ? !p.answered : !p.finished)), boss = d.people.find((p) => p.starter)?.name ?? SOMEONE;
  const inCount = d.people.filter((p) => p.state === 'in').length, doneCount = d.people.filter((p) => p.state === 'in' && p.finished).length, canClose = doneCount >= Math.max(2, Math.min(3, inCount));
  return (
    <Page key={`wait${d.stage}${d.round}`} back>
      <Col gap={6}><Muted>{[decisionName(d), decisionFacts(d)].filter(Boolean).join('. ')}</Muted>
        <T v="title">{!others.length ? 'Now bring in the others' : left.length ? 'You’re done for now' : asking ? 'Everyone has answered' : 'Everyone has swiped'}</T>
        <T>{!others.length ? 'Send the link to anyone who should have a say.' : `${turnLine(d.stage, d.people, d.starting).line}.${asking ? '' : ' You’ll all see where you agree at the same time.'}`}</T></Col>
      {line}
      {!!d.code && <ShareLink d={d} kind={others.length ? 'quiet' : 'main'} />}
      <PeopleList d={d} />
      {sample && <Muted>These are sample friends. They answer and swipe by their made-up taste.</Muted>}
      {(!!problem || !!dealer.problem) && <T>{problem || dealer.problem}</T>}
      {asking && (d.canMove ? <Col gap={8}>
        <Button kind={left.length || !others.length ? 'quiet' : 'main'} title={dealer.busy ? 'Finding places…' : left.length || !others.length ? 'Start without waiting' : 'Start swiping'} disabled={busy || dealer.busy} onPress={dealer.go} />
        {!!left.length && <Muted center>Anyone still to answer can join in and swipe the same places.</Muted>}
      </Col> : <Muted>{boss} starts the swiping. If nothing happens for a day, any of you can.</Muted>)}
      {!asking && !!others.length && (d.canMove ? canClose ? <Button kind="quiet" title="See results without waiting" disabled={busy} onPress={() => void run(async () => { if (!(await closeRound(d.id, d.round))) throw new Error('not yet'); })} />
        : <Muted>You can stop waiting once {inCount < 3 ? 'you’ve both' : 'three of you have'} finished. Any sooner would give away how someone swiped.</Muted> : <Muted>If this sits for a day, any of you can move it along.</Muted>)}
      {asking && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Change my answers" onPress={() => setEditing(true)} /></View>}
      {manage}
    </Page>
  );
}
type Run = (job: () => Promise<unknown>) => Promise<unknown>;
const home = () => router.replace('/friends');
function Invited({ d, busy, problem, run }: { d: Decision; busy: boolean; problem: string; run: Run }) {
  const by = d.people.find((p) => p.starter);
  return (
    <Page back>
      <Row gap={14}><Face id={by?.id} name={by?.name ?? null} size={60} /><View style={{ flex: 1 }}><T v="title">Help decide?</T><Muted>{[decisionName(d), decisionFacts(d)].filter(Boolean).join('. ')}</Muted></View></Row>
      <T>{by?.name ?? 'A friend'} wants to work out where to go with you. {d.stage === 'asking' ? 'Say what you’re after, then everyone swipes the same dozen places.' : d.stage === 'swiping' ? 'The places are ready to swipe.' : 'The group has already swiped, but you can see where it’s heading.'}</T>
      <Muted>The others will see your name and username, and how far along you are. Never your answers or how you swiped.</Muted>
      {!!problem && <T>{problem}</T>}
      <Col gap={8}><Button title={busy ? 'One moment…' : 'Join in'} disabled={busy} onPress={() => void run(() => accept(d.id))} /><Button kind="plain" title="No thanks" disabled={busy} onPress={() => void run(async () => { await leave(d.id); home(); })} /></Col>
    </Page>
  );
}
/** Who's in, adding or removing people, and leaving. Tucked away, since most people never need it. */
function Manage({ d, busy, run }: { d: Decision; busy: boolean; run: Run }) {
  const t = useTheme(), w = useWorld(), blocked = useStore((s) => s.blocked), [open, setOpen] = useState(false), [sure, setSure] = useState<'leave' | 'end' | null>(null), [note, setNote] = useState(''), real = d.mode === 'real';
  const mutual = useMutuals(), here = new Set(d.people.map((p) => p.id)), seats = d.people.filter((p) => p.state !== 'out').length, more = real && d.starting && d.stage !== 'settled' && seats < LIMITS.people ? mutual.flatMap((id) => { const u = w.user(id); return u && !here.has(id) && !blocked.includes(id) ? [u] : []; }) : [];
  const act = async (job: () => Promise<unknown>) => { setNote(''); let ok = false; await run(async () => { await job(); ok = true; }); if (!ok) setNote(OFFLINE); return ok; };
  const go = async (end: boolean) => { if (await act(() => leave(d.id, end))) { setOpen(false); home(); } };
  const words = !real ? { end: 'Delete this' } : { end: 'End it for everyone' };
  return (
    <>
      <View style={{ borderTopWidth: 1, borderColor: t.c.line, paddingTop: 8, alignItems: 'flex-start' }}><Button kind="plain" icon={Users} title={real ? `${seats} ${seats === 1 ? 'person' : 'people'}, and options` : 'Options'} onPress={() => { setSure(null); setNote(''); setOpen(true); }} /></View>
      <Sheet open={open} onClose={() => setOpen(false)} title={decisionName(d)}>
        {d.people.map((p, i) => (
          <Row key={p.id ?? `x${i}`} gap={12} style={{ minHeight: 52 }}><Face id={p.id} name={p.name} size={38} /><View style={{ flex: 1 }}><T v="item" lines={1}>{p.me ? 'You' : p.name ?? SOMEONE}</T><Muted lines={1}>{[p.starter && 'Started this', p.state === 'invited' && 'Invited', p.state === 'out' && 'Not joining', !real && !p.me && 'Sample friend', p.username && `@${p.username}`].filter(Boolean).join('. ')}</Muted></View>
            {real && d.starting && !p.me && p.id && p.state !== 'out' && <Button kind="plain" title="Remove" disabled={busy} onPress={() => void act(() => removePerson(d.id, p.id!))} />}</Row>))}
        {!!more.length && <Section title="Add friends"><Row wrap>{more.map((u) => <Chip key={u.id} role="button" title={`+ ${u.name}`} onPress={() => { if (!busy) void act(() => inviteMore(d.id, [u.id])); }} />)}</Row></Section>}
        {real && d.stage !== 'settled' && <ShareLink d={d} />}
        {!!note && <T>{note}</T>}
        {sure ? <Col gap={8}><T>{sure === 'leave' ? (d.starting ? 'Someone else in the group will take over from you.' : 'Your answers and swipes go with you. You can come back through the link.') : real ? 'This deletes it for the whole group. It can’t be undone.' : 'This can’t be undone.'}</T>
          <Button title={sure === 'leave' ? 'Yes, leave' : real ? 'Yes, end it' : 'Yes, delete it'} disabled={busy} onPress={() => void go(sure === 'end')} /><Button kind="plain" title="Never mind" onPress={() => setSure(null)} /></Col>
          : <Row gap={20} wrap>{real && (!d.starting || d.people.some((p) => !p.me && p.state === 'in')) && <Button kind="plain" title="Leave" onPress={() => setSure('leave')} />}{d.starting && <Button kind="plain" title={words.end} onPress={() => setSure('end')} />}</Row>}
        {d.stage !== 'settled' && <Muted>Open for two weeks from the day it started, in {city(d.cityId).name}.</Muted>}
      </Sheet>
    </>
  );
}
