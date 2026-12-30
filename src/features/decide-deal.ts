import { useEffect, useRef, useState } from 'react';
import { cityData } from '@/data';
import { DECK, dealPlaces, LIMITS, mixOf, weekdayOf, type Decision } from '@/logic/decide';
import { placeScore } from '@/logic/score';
import { useScoreInput } from '@/store';
import { deal, mixFor, useSaved } from '@/store/decisions';
import { OFFLINE } from './decide-bits';
import { useParty } from './party';

const NONE = {};
/**
 * Works out the places on this phone and sends them off for everyone. The scores already know how to balance the tastes
 * of friends we can see. On a phone being passed around there are no profiles to go by, so it leans on locals' ratings instead.
 */
export function useDealer(d: Decision) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), on = useRef(true);
  const party = useParty(d.people.flatMap((p) => (p.id && !p.me && p.state === 'in' ? [p.id] : [])));
  const input = useScoreInput(d.mode === 'pass' ? 'local' : 'mix', NONE, undefined, { company: 'group', party: d.mode === 'pass' ? undefined : party });
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  const go = async () => {
    const data = cityData(d.cityId), round = d.round + 1;
    if (!data || busy) return;
    setBusy(true); setProblem('');
    try {
      const mix = d.mode === 'real' ? await mixFor(d.id) : mixOf(useSaved.getState().local.find((l) => l.id === d.id)?.people.flatMap((p) => p.answer ?? []) ?? []);
      if (!mix) return setProblem('Someone else has moved this along. One moment.');
      await new Promise((r) => setTimeout(r, 30)); // a big city takes a moment, so let the button say so first
      const out = dealPlaces({ places: data.places, hoods: data.hoods, outing: d.outing, mix, scoreOf: (p) => placeScore(input, p), seed: `${d.id}|${round}`, weekday: weekdayOf(d.day), seen: d.dealt, again: [...d.matches, ...d.close].slice(0, DECK.carry) });
      if (out.ids.length < DECK.least) return setProblem(round > 1 ? 'You’ve been through everything here that fits. Someone could ease a hard no, or try another city.' : 'Between the hard no’s, there’s nothing left here to swipe. Someone could ease one, or try another city.');
      const said = await deal(d.id, round, out);
      if (said === 'no' || said === 'unknown') setProblem('We couldn’t set up the places. Try again in a moment.');
    } catch { if (on.current) setProblem(OFFLINE); }
    finally { if (on.current) setBusy(false); }
  };
  return { go: () => void go(), busy, problem, last: d.round >= LIMITS.rounds };
}
