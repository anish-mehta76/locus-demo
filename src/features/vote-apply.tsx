import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { hoodsOf, place } from '@/data';
import { placeScore } from '@/logic/score';
import { applyVote, choicesFor, laid, tally, type Choice, type DayVote } from '@/logic/vote';
import { useScoreInput, useStore, type Trip } from '@/store';
import { settleVote } from '@/store/votes';
import { Button, Col, Muted, Page, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { DayNums, StopRow } from './day-card';
import { OFFLINE } from './decide-bits';
import { usePlaces } from './shared-lists-parts';
import { around, TallyLines, Ways } from './vote-bits';

/** The sender goes over each stop the group isn't keen on, sees the day that would make, and only then changes their plan. */
export function Review({ v, trip, onDone }: { v: DayVote; trip: Trip; onDone: () => void }) {
  const t = useTheme(), score = useScoreInput(trip.mode, trip.swipes, trip.view, { cuisines: trip.options.cuisines, company: trip.options.company }), ideas = v.people.flatMap((p) => Object.values(p.picks).flatMap((x) => x.instead ?? [])), { find } = usePlaces(ideas);
  const [mine, setMine] = useState<Record<string, Choice['go']>>({}), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const key = JSON.stringify(v.people.map((p) => [p.id, p.out, p.picks]));
  const input = useMemo(() => ({
    places: [...new Set([...around(trip.plan.stops.flatMap((s) => place(s.placeId) ?? []), trip.plan.areas).filter((p) => trip.swipes[p.id] !== 'dislike' || trip.plan.stops.some((s) => s.placeId === p.id)), ...ideas.flatMap((id) => { const x = find(id); return x.state === 'here' ? [x.place] : []; })])],
    hoods: hoodsOf(trip.cityId).filter((h) => trip.plan.areas.includes(h.id)), scoreOf: (p: Parameters<typeof placeScore>[1]) => placeScore(score, p), options: trip.options,
  }), [trip, score, key, find]); // eslint-disable-line react-hooks/exhaustive-deps
  const offered = useMemo(() => choicesFor(v, trip, input), [input]); // eslint-disable-line react-hooks/exhaustive-deps -- the votes are in `key`
  const choices = offered.map((c): Choice => ({ ...c, go: mine[c.placeId] ?? c.go })), next = applyVote(trip, choices, place), moved = choices.some((c) => c.go !== 'keep');
  const list = next?.plan.stops.map((s) => place(s.placeId)!) ?? [], wrong = next ? laid(next, list).wrong : [], tallies = tally(v), was = new Set(trip.plan.stops.map((s) => s.placeId));
  const go = async () => {
    if (!next) return;
    setBusy(true); setProblem('');
    try {
      // Everyone hears first. If that fails, the plan hasn't changed and this can be tried again.
      const said = await settleVote(v.id, next.plan);
      if (said === 'ok') { if (moved) useStore.getState().saveTrip(next); onDone(); } else setProblem(said === 'places' ? 'One of these places isn’t in our online map yet. Choose another.' : 'This vote is over, so nothing was changed.');
    } catch { setProblem(OFFLINE); }
    setBusy(false);
  };
  return (
    <Page key="review" back footer={<Col gap={6}>{!!problem && <T center>{problem}</T>}<Button title={busy ? 'One moment…' : moved ? 'Change my day' : 'Keep the day as it is'} disabled={busy || !next} onPress={() => void go()} /><Muted center>{next ? 'Ends the voting and shows everyone the final day.' : 'Keep at least one stop.'}</Muted></Col>}>
      <Col gap={6}><T v="title">What would change</T><T>Nothing in your plan has changed yet. Go over each stop, then look at the day it makes.</T></Col>
      {choices.map((c) => {
        const p = place(c.placeId)!, event = trip.plan.stops.find((s) => s.placeId === c.placeId)?.game, said = tallies.find((x) => x.stop.placeId === c.placeId)!, taken = new Set(choices.filter((x) => x !== c).map((x) => x.go)), name = event?.name ?? p.name;
        const set = (go: Choice['go']) => { setProblem(''); setMine((m) => ({ ...m, [c.placeId]: go })); };
        return (
          <Col key={c.placeId} gap={10} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}>
            <View><T v="item">{name}</T>{c.fixed && <Muted>{c.fixed === 'event' ? 'Its time is fixed, so it can only stay or go.' : 'You marked this a must-see, so it stays unless you take it out.'}</Muted>}</View>
            <TallyLines t={said} nameFor={(id) => place(id)?.name} />
            {!c.fixed && !c.swaps.length && <Muted>Nothing close by fits its place.</Muted>}
            <View style={{ backgroundColor: t.c.bg, borderRadius: 18, padding: 8 }}><Ways options={[
              ...c.swaps.map((q) => ({ title: `Swap for ${q.name}`, label: `Swap ${name} for ${q.name}`, on: c.go === q.id, disabled: taken.has(q.id), go: () => set(q.id) })),
              { title: 'Take it out', label: `Take out ${name}`, on: c.go === 'drop', go: () => set('drop') }, { title: 'Keep it', label: `Keep ${name}`, on: c.go === 'keep', go: () => set('keep') }]} /></View>
          </Col>
        );
      })}
      {!choices.length && <T>Nobody is against any stop that’s still in your day.</T>}
      {next && <Section title={moved ? 'Your day would be' : 'Your day stays'}>
        <View><DayNums plan={next.plan} options={next.options} />
          <View style={{ paddingHorizontal: 7, paddingTop: 5 }}>{next.plan.stops.map((s, i) => <StopRow key={s.placeId} stop={s} i={i} last={i === next.plan.stops.length - 1} options={next.options} note={was.has(s.placeId) ? undefined : 'New'} wrong={moved ? wrong[i] : undefined} onPress={() => undefined} />)}</View></View>
        {moved && <Muted>Times are worked out again from your start.</Muted>}
      </Section>}
      <Button kind="plain" title="Never mind" disabled={busy} onPress={onDone} />
    </Page>
  );
}
