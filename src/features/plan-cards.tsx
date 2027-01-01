import { useMemo } from 'react';
import { place, placesIn } from '@/data';
import { mixMeals } from '@/logic/cuisine';
import { gameSlots, type Game } from '@/logic/games';
import { buildDeck, isShow, strongAreas, type DayOptions } from '@/logic/itinerary';
import { gameCard } from '@/logic/options';
import { placeScore, type ScoreInput } from '@/logic/score';
import { isWalk, passingStop, walkingRoutes } from '@/logic/walks';
import type { Hood, Place, Swipe } from '@/types';
import { Button, Chip, Muted, Page, Row } from '@/ui/kit';
import { Deck } from './deck';

type Props = { checking: boolean; chosen: string[]; hoods: Hood[]; must: string[]; o: DayOptions; score: ScoreInput; dealt: Game[]; /** Games already in the day, which don't need asking about. */ added: Game[]; keep: boolean; setKeep: (on: boolean) => void; onSwipe: (id: string, s?: Swipe) => void; onDone: () => void; onBack: () => void };
/** Swipe to tune: a dozen cards, and the days change to suit. */
export function PlanCards({ checking, chosen, hoods, must, o, score, dealt, added, keep, setKeep, onSwipe, onDone, onBack }: Props) {
  const deck = useMemo(() => {
    if (checking) return [];
    // In a big city, only show cards from areas the day could really end up in.
    const known = new Map<string, number>(), rate = (p: Place) => { if (!known.has(p.id)) known.set(p.id, placeScore(score, p)); return known.get(p.id)!; };
    const skip = new Set([...must, ...added.map((g) => g.venue)]), all = placesIn(chosen).filter((p) => !skip.has(p.id)), open = (p: Place) => !p.closedDays.includes(o.weekday) && Math.max(p.open, o.start) + p.minutes <= Math.min(p.close, o.end);
    const best = strongAreas(placesIn(chosen), hoods.filter((h) => chosen.includes(h.id)), rate, 6).map((h) => h.id), places = placesIn(best).filter((p) => !skip.has(p.id) && p.kind !== 'stadium');
    const walks = all.filter((p) => isWalk(p) && p.minutes <= o.end - o.start), cards0 = buildDeck(places, rate, 12, walks, all.filter((p) => p.kind !== 'stadium' && open(p)));
    // Offer a nearby activity with the same left/right choice as the walk itself.
    for (const walk of walkingRoutes(walks, Infinity, false).slice(0, 2)) {
      const i = cards0.indexOf(walk);
      if (i < 0 || !cards0[i + 1] || isWalk(cards0[i + 1]) || ['zoo', 'aquarium'].includes(cards0[i + 1].kind)) continue;
      const onTheWay = all.filter((p) => !p.path && !isShow(p) && !cards0.includes(p) && !walk.waypoints?.includes(p.id) && p.kind !== 'stadium' && !p.closedDays.includes(o.weekday) &&
        Math.abs(walk.lat - p.lat) * 111 <= (walk.km ?? 10) + .2 && passingStop(walk, p));
      if (onTheWay.length) cards0[i + 1] = onTheWay.sort((a, b) => rate(b) - rate(a))[0];
    }
    // An arena with a game on gets the game's card instead of its own.
    const cards = mixMeals(cards0, all.filter(open), score.mode === 'local' ? { cuisines: o.cuisines } : score, rate).filter((p) => !dealt.some((g) => g.venue === p.id));
    const slots = gameSlots();
    dealt.forEach((game, i) => cards.splice(slots[i], 0, gameCard(game, place(game.venue)!, o)));
    return cards.slice(0, 12);
    // Dealt once when swiping starts, so cards don't reshuffle under your thumb.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checking]);
  return (
    <Page>
      <Row style={{ justifyContent: 'space-between' }}><Button kind="plain" title="Back" onPress={onBack} /><Button kind="plain" title="Skip to the days" onPress={onDone} /></Row>
      {checking ? <Muted>Loading cards…</Muted> : <Deck ask="interest" places={deck} onSwipe={(p, x) => onSwipe(p.id, x)} onUndo={(p) => onSwipe(p.id)} onDone={onDone} />}
      <Row><Chip role="checkbox" title="Learn from these swipes" on={keep} onPress={() => setKeep(!keep)} /></Row>
    </Page>
  );
}
