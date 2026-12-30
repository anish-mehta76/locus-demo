import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { CityData } from '@/data';
import type { Decision } from '@/logic/decide';
import { doneSwiping, localView, type Local } from '@/logic/decide-local';
import { answer, leave } from '@/store/decisions';
import { Lock } from '@/ui/icons';
import { Bar, Button, Col, Muted, Page, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { AnswerForm } from './decide-answer';
import { decisionFacts, decisionName, Face } from './decide-bits';
import { useDealer } from './decide-deal';
import { Results, Settled } from './decide-results';
import { SwipeRound } from './decide-swipe';

/** One phone, passed around. Whoever has it sees only their own turn, with a blank screen in between. */
export function PassRoom({ l, data }: { l: Local; data: CityData }) {
  // Who has said "that's me". Forgotten between turns and whenever the page is opened again, so nobody walks in on someone's answers.
  const [holding, setHolding] = useState<string | null>(null), d: Decision = localView(l, holding ?? ''), dealer = useDealer(d);
  const next = l.people.find((p) => (l.stage === 'asking' ? !p.answer : l.stage === 'swiping' ? !doneSwiping(l, p) : false)), key = `${l.stage}${l.round}${next?.id}`;
  if (l.stage === 'settled') return <Page key="settled" back><Settled d={d} /><End l={l} /></Page>;
  if (l.stage === 'picking') return <Results key={`results${l.round}`} d={d} dealer={dealer} together below={<End l={l} />} />;
  if (!next) return (
    <Page key="ready" back><Col gap={6}><Muted>{decisionName(d)}</Muted><T v="title">Everyone has answered</T><T>Next you’ll each swipe the same places, one at a time.</T></Col>{!!dealer.problem && <T>{dealer.problem}</T>}
      <Button title={dealer.busy ? 'Finding places…' : 'Find our places'} disabled={dealer.busy} onPress={dealer.go} />{!!dealer.problem && <Redo l={l} />}<End l={l} /></Page>
  );
  if (holding !== next.id) return <HandOver key={`over${key}`} l={l} name={next.name} id={next.id} onReady={() => setHolding(next.id)} />;
  if (l.stage === 'swiping') return <Page key={key} back><SwipeRound d={d} who={next.id} name={next.name} /></Page>;
  return (
    <Page key={key} back>
      <Col gap={6}><T v="title">What are you after, {next.name}?</T><T>{[decisionFacts(d), 'Nobody else will see this.'].filter(Boolean).join('. ')}</T></Col>
      <AnswerForm outing={l.outing} places={data.places} hoods={data.hoods} go="Done, pass it on" note="Your answers are put away before the next person looks." onSave={(a) => { setHolding(null); void answer(l.id, a, next.id); }} />
    </Page>
  );
}
/** Says whose turn is next and nothing else at all. */
function HandOver({ l, name, id, onReady }: { l: Local; name: string; id: string; onReady: () => void }) {
  const t = useTheme(), at = l.people.findIndex((p) => p.id === id);
  return (
    <Page back>
      <Bar value={at / l.people.length} />
      <View style={{ backgroundColor: t.c.surface, borderRadius: 32, padding: 28, paddingVertical: 48, alignItems: 'center', gap: 18 }}>
        <Face name={name} size={84} />
        <Col gap={6} style={{ alignItems: 'center' }}><T v="title" center>{at ? `Pass the phone to ${name}` : `${name} goes first`}</T><T center>{l.stage === 'asking' ? 'A few quick questions.' : 'Swipe the same places as everyone else.'}</T></Col>
        <Button title={`I’m ${name}`} onPress={onReady} style={{ alignSelf: 'stretch' }} />
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Lock size={14} color={t.c.muted} /><Muted>What anyone else said is hidden.</Muted></View>
      </View>
      <End l={l} />
    </Page>
  );
}
const start = () => router.replace('/decide/new');
const Redo = ({ l }: { l: Local }) => <Button kind="quiet" title="Start again" onPress={() => { void leave(l.id); start(); }} />;
function End({ l }: { l: Local }) {
  const [sure, setSure] = useState(false);
  return <View style={{ alignItems: 'flex-start' }}>{sure ? <Col gap={4}><T>Delete this from the phone? It can’t be undone.</T><View style={{ flexDirection: 'row', gap: 20 }}><Button kind="plain" title="Yes, delete it" onPress={() => { void leave(l.id); router.replace('/friends'); }} /><Button kind="plain" title="Keep it" onPress={() => setSure(false)} /></View></Col> : <Button kind="plain" title="Delete this" onPress={() => setSure(true)} />}</View>;
}
