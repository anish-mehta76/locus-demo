import { useCallback, useEffect, useState } from 'react';
import { place } from '@/data';
import { useLive, vote } from '@/store/decisions';
import type { Decision } from '@/logic/decide';
import type { Place, Swipe } from '@/types';
import { Button, Col, Muted, T } from '@/ui/kit';
import { decisionName, useGave } from './decide-bits';
import { Deck } from './deck';

/** One person's go at the round's places, from wherever they left off. Mount it afresh for each person and round. */
export function SwipeRound({ d, who, name }: { d: Decision; who?: string; /** Whose turn, on a phone being passed around. */ name?: string }) {
  // Dealt once: the cards mustn't shift as swipes are saved.
  const [cards] = useState(() => d.deck.flatMap((id) => (d.mine.votes[id] ? [] : place(id) ?? []))), had = d.deck.filter((id) => d.mine.votes[id]).length;
  const [before] = useState(had), gave = useGave(d), [told, setTold] = useState(before > 0), unsaved = useLive((s) => !!s.unsaved[d.id]);
  const { id, round } = d;
  // A place this copy of the map doesn't have can't be shown, so it counts as "not sure" rather than holding everyone up.
  useEffect(() => { const lost = d.deck.filter((x) => !d.mine.votes[x] && !place(x)); if (lost.length) vote(id, round, Object.fromEntries(lost.map((x) => [x, 'unseen' as const])), who); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on opening
  const onSwipe = useCallback((p: Place, s: Swipe) => vote(id, round, { [p.id]: s }, who), [id, round, who]);
  const onUndo = useCallback((p: Place) => vote(id, round, { [p.id]: null }, who), [id, round, who]);
  if (!cards.length) return <Muted>One moment…</Muted>;
  const about = `${name ? `${name}’s turn. ` : ''}${decisionName(d)}${d.round > 1 ? `, round ${d.round}` : ''}`;
  // Said before the cards, so it's read, and so the cards still fit on a phone.
  if (gave && !told) return <Col gap={16}><Col gap={6}><Muted>{about}</Muted><T v="title">{cards.length} places to swipe</T><T>{gave}</T></Col><Button title="Show me" onPress={() => setTold(true)} /></Col>;
  return (
    <Col gap={16}>
      <Col gap={2}><Muted>{about}</Muted>{!!before && <Muted>Picking up where you left off, with {before} done.</Muted>}</Col>
      <Deck places={cards} ask="interest" onSwipe={onSwipe} onUndo={onUndo} onDone={noop} />
      <Muted center>Everyone gets the same places. Nobody sees how you swiped{who && who !== 'me' ? '' : ', and it doesn’t change your own taste'}.</Muted>
      {unsaved && <T v="small" center>Your last swipes haven’t been sent yet. They’re safe on this device, and we’ll keep trying.</T>}
    </Col>
  );
}
const noop = () => undefined;
