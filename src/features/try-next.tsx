import { useMemo } from 'react';
import { View } from 'react-native';
import { hood, placesIn } from '@/data';
import { confidenceOf } from '@/logic/confidence';
import { placeScore, reasonFor } from '@/logic/score';
import { useEvidence, useScoreInput, useStore } from '@/store';
import { Section, T } from '@/ui/kit';
import { ConfidenceTag } from './confidence-tag';
import { PlaceRow } from './shared';

const NONE = {};
/** A few places near home they'd probably like and haven't been to. */
export function TryNext() {
  const checkins = useStore((s) => s.checkins), home = hood(useStore((s) => s.homeHood)), input = useScoreInput('mix', NONE), evidence = useEvidence();
  const next = useMemo(() => placesIn([home.id]).filter((p) => !checkins.includes(p.id)).map((p) => ({ p, v: placeScore(input, p) })).sort((a, b) => b.v - a.v).slice(0, 4).map((x) => x.p), [home.id, checkins, input]);
  return <Section title="Try these next">{next.length ? <View>{next.map((p) => { const sure = confidenceOf(input, p, evidence); return <PlaceRow key={p.id} place={p} note={sure?.level === 'guess' ? sure.why : reasonFor(input, p)} right={<ConfidenceTag c={sure} />} />; })}</View> : <T>You’ve been everywhere on the {home.name} list. Go bother another neighborhood.</T>}</Section>;
}
