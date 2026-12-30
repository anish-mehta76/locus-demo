import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { nextPair, pairKey } from '@/logic/learn';
import { useStore } from '@/store';
import type { Place } from '@/types';
import { Button, Col, Muted, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { Pair } from './rank';

/** Pairs passed over since the app opened. They can come round again another day. */
const passed = new Set<string>();
/** One quick question that sharpens someone's taste. Nothing shows when there's no pair worth asking about. */
export function WhichOne() {
  const t = useTheme(), ranking = useStore((s) => s.ranking), checkins = useStore((s) => s.checkins), duels = useStore((s) => s.duels), prefer = useStore((s) => s.prefer);
  const [skips, setSkips] = useState(0), [picked, setPicked] = useState<Place | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pair = useMemo(() => nextPair({ ranking, checkins, duels }, place, passed), [ranking, checkins, duels, skips]);
  // One question a visit. More would be a quiz.
  if (picked) return <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, padding: 18 }}><T v="item">Noted.</T><T>We’ll lean a little more toward places like {picked.name}.</T></View>;
  if (!pair) return null;
  const [a, b] = pair;
  return (
    <Col gap={14}>
      <View><T v="heading">Which would you go back to first?</T><Muted>Your answer shapes what we suggest.</Muted></View>
      <Pair key={pairKey(a.id, b.id)} a={a} b={b} onPick={(who) => { const [win, lose] = who === 'new' ? [a, b] : [b, a]; prefer(win.id, lose.id); cheer(); setPicked(win); }} />
      <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Skip this one" onPress={() => { passed.add(pairKey(a.id, b.id)); setSkips(skips + 1); }} /></View>
    </Col>
  );
}
