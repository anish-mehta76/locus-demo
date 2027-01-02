import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { hoodsOf } from '@/data';
import { useMutuals, useScoreInput, useStore, useWorld } from '@/store';
import { closeVote, inviteMore, leaveVote, removeVoter, settleVote, voteOn } from '@/store/votes';
import { reasonFor, placeScore } from '@/logic/score';
import { finished, laid, LIMITS, nearby, packStops, tally, waitingLine, type DayVote, type Pick, type Tally, type Voter } from '@/logic/vote';
import type { Place } from '@/types';
import { Users } from '@/ui/icons';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { Face, OFFLINE } from './decide-bits';
import { KindDot } from './shared';
import { usePlaces } from './shared-lists-parts';
import { around, dayFacts, TallyLines, VoteLink, VoterRow, VoteStop, Ways } from './vote-bits';
import { Review } from './vote-apply';

type Run = (job: () => Promise<unknown>) => Promise<boolean>;
/** One day friends are voting on: theirs to vote, or yours to read and act on. */
export function VoteRoom({ v, failed }: { v: DayVote; failed: boolean }) {
  const ids = [...v.stops, ...(v.final ?? [])].map((s) => s.placeId), ideas = v.people.flatMap((p) => Object.values(p.picks).flatMap((x) => x.instead ?? [])), { find, failed: cities, retry } = usePlaces([...ids, ...ideas]);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [reviewing, setReviewing] = useState(false), trip = useStore((s) => (v.tripId ? s.trips.find((x) => x.id === v.tripId) : undefined));
  const run: Run = async (job) => { setBusy(true); setProblem(''); try { await job(); return true; } catch { setProblem(OFFLINE); return false; } finally { setBusy(false); } };
  const at = (id: string): Place | undefined => { const x = find(id); return x.state === 'here' ? x.place : undefined }, gone = (id: string) => (find(id).state === 'gone' ? 'No longer on our map' : undefined);
  const tallies = tally(v), unkeen = tallies.filter((t) => t.unkeen), sample = v.id.startsWith('sample-'), shared = { v, tallies, at, gone };
  const notes = <>
    {failed && <Muted>We can’t reach this vote right now. It may be out of date, and we’ll keep trying.</Muted>}
    {!!cities.length && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>We couldn’t load the map for this day.</Muted><Button kind="plain" title="Try again" onPress={retry} /></Row>}
  </>;
  const manage = <Manage v={v} busy={busy} run={run} />, error = !!problem && <T>{problem}</T>;

  if (v.stage === 'settled' && v.final) return (
    <Page key="settled" back>
      <Col gap={6}><Muted>{v.title}</Muted><T v="title">Here’s the day</T><T>{dayFacts(v)}.{v.starting ? ' Everyone you asked can see this.' : ` ${v.by.name} settled on this.`}</T></Col>
      {notes}
      <View>{v.final.map((s, i) => <VoteStop key={s.placeId} s={s} i={i} place={at(s.placeId)} missing={gone(s.placeId)}>{!v.stops.some((x) => x.placeId === s.placeId) && <Muted>New since the vote</Muted>}</VoteStop>)}</View>
      {trip && <Col gap={10}><Button title="Open the plan" onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })} /><Button kind="quiet" title="Ask for another vote" onPress={() => router.push({ pathname: '/vote/new', params: { trip: trip.id } })} /></Col>}
      {error}{manage}
    </Page>
  );
  if (!v.starting) return <Ballot {...shared} notes={notes} manage={manage} />;
  if (reviewing && trip) return <Review v={v} trip={trip} onDone={() => setReviewing(false)} />;

  const waiting = waitingLine(v), voters = v.people.filter((p) => !p.out), votes = tallies.some((t) => t.yes.length || t.no.length), now = trip && packStops(trip.plan).map((s) => s.placeId).join(), changed = trip && now !== v.stops.map((s) => s.placeId).join();
  return (
    <Page key="sent" back>
      <Col gap={6}><Muted>{v.title}. {dayFacts(v)}</Muted>
        <T v="title">{!voters.length ? 'Nobody is voting yet' : !votes ? 'Waiting for votes' : unkeen.length ? `Not keen on ${unkeen.length} ${unkeen.length === 1 ? 'stop' : 'stops'}` : 'They’re happy so far'}</T>
        <T>{!voters.length ? 'Add a friend below, or end this and send the day again.' : v.stage === 'closed' ? 'Voting has stopped.' : waiting || (voters.length === 1 ? `${voters[0].name} has voted on everything.` : 'Everyone has voted on everything.')}</T></Col>
      {notes}
      {sample && <Muted>These are sample friends. They vote by their made-up taste.</Muted>}
      {!trip && <T>This day isn’t in your plans on this device any more, so there’s nothing to change. You can still see what they said.</T>}
      {changed && <Muted>You’ve changed this day since you sent it. They’re voting on the one you sent.</Muted>}
      {trip && votes && (unkeen.some((t) => trip.plan.stops.some((s) => s.placeId === t.stop.placeId)) ? <Col gap={6}><Button title="See what would change" onPress={() => setReviewing(true)} /><Muted center>Nothing changes until you say so.</Muted></Col>
        : <Col gap={6}><Button title={busy ? 'One moment…' : 'Settle on this day'} disabled={busy} onPress={() => void run(async () => { if ((await settleVote(v.id, trip.plan)) !== 'ok') throw new Error('refused'); })} /><Muted center>Ends the voting and tells them it’s on.</Muted></Col>)}
      <View>{tallies.map((t, i) => <VoteStop key={t.stop.placeId} s={t.stop} i={i} place={at(t.stop.placeId)} missing={gone(t.stop.placeId)} flag={t.unkeen ? 'Not keen' : undefined}><TallyLines t={t} nameFor={(id) => at(id)?.name} /></VoteStop>)}</View>
      {error}
      {!sample && v.stage === 'open' && !!voters.length && <VoteLink v={v} />}
      {!!voters.length && <Button kind="quiet" title={v.stage === 'open' ? 'Stop the voting' : 'Open the voting again'} disabled={busy} onPress={() => void run(() => closeVote(v.id, v.stage === 'open'))} />}
      {manage}
    </Page>
  );
}

type Shared = { v: DayVote; tallies: Tally[]; at: (id: string) => Place | undefined; gone: (id: string) => string | undefined };
/** A friend's side: yes or no to each stop, next to what everyone else said. */
function Ballot({ v, tallies, at, gone, notes, manage }: Shared & { notes: React.ReactNode; manage: React.ReactNode }) {
  const [problem, setProblem] = useState(''), [asking, setAsking] = useState<number | null>(null), me = v.people.find((p) => p.me), open = v.stage === 'open', left = v.stops.filter((s) => !me?.picks[s.placeId]).length;
  const say = (stop: string, pick: Pick | null) => { setProblem(''); void voteOn(v.id, stop, pick).then((x) => x && setProblem(x)); };
  const stops = v.stops.flatMap((s) => at(s.placeId) ?? []), whole = stops.length === v.stops.length, asked = asking === null ? undefined : v.stops[asking];
  return (
    <Page key="vote" back footer={open || problem ? <Col gap={4}>{!!problem && <T center>{problem}</T>}{open && <Muted center>{left ? `${left} ${left === 1 ? 'stop' : 'stops'} to go. Votes save as you tap.` : 'That’s all of them. You can change your mind while voting is open.'}</Muted>}</Col> : undefined}>
      <Row gap={14}><Face id={v.by.id} name={v.by.name} size={56} /><View style={{ flex: 1 }}><T v="title">{v.title}</T><Muted>From {v.by.name}{v.by.username ? `, @${v.by.username}` : ''}</Muted></View></Row>
      <Col gap={6}><T>{dayFacts(v)}. {open ? `Say yes or no to each stop. ${v.by.name} makes the final call.` : `Voting has stopped. ${v.by.name} is deciding what to change.`}</T><Muted>Everyone who was asked can see how you voted.</Muted></Col>
      {notes}
      <View>{tallies.map((t, i) => {
        const id = t.stop.placeId, mine = me?.picks[id], name = t.stop.event ?? at(id)?.name ?? 'this stop', idea = mine?.instead ? at(mine.instead)?.name : undefined;
        return (
          <VoteStop key={id} s={t.stop} i={i} place={at(id)} missing={gone(id)}>
            {open && <Row wrap style={{ justifyContent: 'space-between' }}>
              <Ways options={[{ title: 'Yes', label: `Yes to ${name}`, on: mine?.yes === true, go: () => say(id, mine?.yes ? null : { yes: true }) }, { title: 'No', label: `No to ${name}`, on: mine?.yes === false, go: () => say(id, mine && !mine.yes ? null : { yes: false }) }]} />
              {mine && !mine.yes && whole && !t.stop.event && <Button kind="plain" title={idea ? 'Change your idea' : 'Suggest somewhere else'} onPress={() => setAsking(i)} />}
            </Row>}
            <TallyLines t={t} nameFor={(x) => at(x)?.name} />
          </VoteStop>
        );
      })}</View>
      {manage}
      <Sheet open={!!asked} onClose={() => setAsking(null)} title={asked ? `Instead of ${at(asked.placeId)?.name ?? 'this'}` : ''}>
        {asked && whole && <Ideas v={v} stops={stops} index={asking!} now={me?.picks[asked.placeId]?.instead} onPick={(instead) => { setAsking(null); say(asked.placeId, { yes: false, ...(instead && { instead }) }); }} />}
      </Sheet>
    </Page>
  );
}
/** A few places close by that would fit the same slot, picked by the voter's own taste. */
function Ideas({ v, stops, index, now, onPick }: { v: DayVote; stops: Place[]; index: number; now?: string; onPick: (id?: string) => void }) {
  const score = useScoreInput('mix', {}), list = useMemo(() => {
    const areas = new Set(stops.map((p) => p.hoodId));
    return nearby(laid({ options: v.options }, stops).plan, index, { places: around(stops), hoods: hoodsOf(v.cityId).filter((h) => areas.has(h.id)), scoreOf: (p) => placeScore(score, p), options: v.options });
  }, [v.id, index, score]); // eslint-disable-line react-hooks/exhaustive-deps -- a fresh answer from the database has the same stops
  return <>
    {list.length ? <Muted>Close by, and they’d fit the same time. Pick one to suggest to {v.by.name}.</Muted> : <T>Nothing else close by fits that time.</T>}
    {list.map((p) => <Press key={p.id} role="radio" selected={p.id === now} label={`Suggest ${p.name}`} onPress={() => onPick(p.id)}><Row gap={12} style={{ paddingVertical: 6 }}><KindDot kind={p.kind} size={42} /><View style={{ flex: 1 }}><T v="item">{p.name}</T><Muted lines={2}>{reasonFor(score, p)}</Muted></View>{p.id === now && <T v="small" bold>Your idea</T>}</Row></Press>)}
    {!!now && <Button kind="quiet" title="Take back your idea" onPress={() => onPick()} />}
  </>;
}
/** Who's voting, adding or removing people, and leaving or ending it. */
function Manage({ v, busy, run }: { v: DayVote; busy: boolean; run: Run }) {
  const t = useTheme(), w = useWorld(), mutual = useMutuals(), blocked = useStore((s) => s.blocked), [open, setOpen] = useState(false), [sure, setSure] = useState(false), [note, setNote] = useState(''), real = !v.id.startsWith('sample-');
  const here = new Set(v.people.map((p) => p.id)), voters = v.people.filter((p) => !p.out), more = real && v.starting && v.stage === 'open' && voters.length < LIMITS.people ? mutual.flatMap((id) => { const u = w.user(id); return u && !here.has(id) && !blocked.includes(id) ? [u] : []; }) : [];
  const act = async (job: () => Promise<unknown>) => { setNote(''); const ok = await run(job); if (!ok) setNote(OFFLINE); return ok; };
  const go = async () => { if (await act(() => leaveVote(v.id, v.starting))) { setOpen(false); setTimeout(() => router.replace('/friends'), 0); } };
  const said = (p: Voter) => { const n = v.stops.filter((s) => p.picks[s.placeId]).length; return p.out ? 'Left the vote' : finished(v, p) ? 'Voted on everything' : n ? `Voted on ${n} of ${v.stops.length}` : 'Hasn’t voted yet'; };
  return (
    <>
      <View style={{ borderTopWidth: 1, borderColor: t.c.line, paddingTop: 8, alignItems: 'flex-start' }}><Button kind="plain" icon={Users} title={`${voters.length} ${voters.length === 1 ? 'person' : 'people'} ${v.stage === 'open' ? 'voting' : 'asked'}, and options`} onPress={() => { setSure(false); setNote(''); setOpen(true); }} /></View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Who’s voting">
        {!v.starting && <Row gap={12} style={{ minHeight: 54 }}><Face id={v.by.id} name={v.by.name} size={38} /><View style={{ flex: 1 }}><T v="item" lines={1}>{v.by.name}</T><Muted>Sent this day</Muted></View></Row>}
        {v.people.map((p) => <VoterRow key={p.id} p={p} line={real ? (p.me ? said(p).replace('Hasn’t voted', 'Not voted') : said(p)) : 'Sample friend'}>{real && v.starting && !p.out && <Button kind="plain" title="Remove" label={`Remove ${p.name}`} disabled={busy} onPress={() => void act(() => removeVoter(v.id, p.id))} />}</VoterRow>)}
        {!!more.length && <Section title="Add friends"><Row wrap>{more.map((u) => <Chip key={u.id} role="button" title={`+ ${u.name}`} onPress={() => { if (!busy) void act(async () => { if (!(await inviteMore(v.id, [u.id]))) throw new Error('refused'); }); }} />)}</Row></Section>}
        {!!note && <T>{note}</T>}
        {sure ? <Col gap={8}><T>{v.starting ? `This deletes the vote${real ? ' for everyone' : ''}. Your plan stays as it is.` : `Your votes go with you, and ${v.by.name} will see that you left. You can’t come back to this one.`}</T>
          <Button title={v.starting ? 'Yes, end it' : 'Yes, leave'} disabled={busy} onPress={() => void go()} /><Button kind="plain" title="Never mind" onPress={() => setSure(false)} /></Col>
          : <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={v.starting ? 'End this vote' : 'Leave this vote'} onPress={() => setSure(true)} /></View>}
        <Muted>Open for {LIMITS.days} days from when it was sent.</Muted>
      </Sheet>
    </>
  );
}
