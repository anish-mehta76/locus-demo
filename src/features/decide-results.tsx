import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { directionsUrl, mapsUrl, openLink } from '@/app/place/[id]';
import { BRAND } from '@/config/brand';
import { hood, place } from '@/data';
import { dayLabel, type Decision } from '@/logic/decide';
import { cheered, favor, settle, useSaved } from '@/store/decisions';
import type { Place } from '@/types';
import { Heart, MapPin, Sparkles } from '@/ui/icons';
import { Button, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { cheer, MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { decisionName, OFFLINE, SendButton } from './decide-bits';
import type { useDealer } from './decide-deal';
import { PlacePhoto } from './photo';
import { factLine, openPlace, PlaceRow } from './shared';

/** Where everyone agreed. Only ever which places, never whose vote. `together` is one phone with everyone around it. */
export function Results({ d, dealer, together, onChangeAnswer, above, below }: { d: Decision; dealer: ReturnType<typeof useDealer>; together?: boolean; onChangeAnswer?: () => void; above?: ReactNode; below?: ReactNode }) {
  const [mine, setMine] = useState<string | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const picked = together ? mine : d.mine.favorite, options = [...d.matches, ...d.almost], any = options.length > 0, boss = d.people.find((p) => p.starter)?.name ?? 'Whoever started this';
  const run = (job: Promise<unknown>, wait = true) => { if (wait) setBusy(true); setProblem(''); job.catch(() => setProblem(OFFLINE)).finally(() => setBusy(false)); };
  const choose = (id: string) => (together ? setMine(picked === id ? null : id) : run(favor(d.id, d.round, picked === id ? null : id), false));
  const row = (id: string) => { const p = place(id); return p ? <Pick key={id} p={p} on={picked === id} n={d.tallies[id]} onPress={() => choose(id)} /> : null; };
  const stuck = busy || dealer.busy, final = picked ? place(picked) : undefined, draw = (main: boolean) => <Button kind={main ? 'main' : 'quiet'} icon={Sparkles} title="Pick for us" disabled={stuck} onPress={() => run(settle(d.id, d.round, null))} />;
  const another = dealer.last ? <Muted>That’s five rounds. Starting a new one with different answers may go better.</Muted>
    : <Button kind={any ? 'quiet' : 'main'} title={dealer.busy ? 'Finding places…' : 'Another round'} disabled={stuck} onPress={dealer.go} />;
  return (
    <Page back footer={d.canMove && any ? (final ? <Button title={`Go with ${final.name}`} disabled={stuck} onPress={() => run(settle(d.id, d.round, final.id))} /> : draw(true)) : undefined}>
      {above}
      <Col gap={6}><Muted>{decisionName(d)}</Muted><T v="title">{d.matches.length ? (d.matches.length === 1 ? 'You all liked one place' : `You all liked ${d.matches.length} places`) : 'Nothing everyone liked'}</T>
        <T>{any ? (together ? 'Talk it over, then tap the one you want.' : 'Tap your favorite.') : 'It happens. Another round brings back the closest ones, with new places around them.'}</T></Col>
      {!!d.matches.length && <Section title="Everyone liked these"><View>{d.matches.map(row)}</View></Section>}
      {!!d.almost.length && <Section title="Almost"><Muted>All but one of you liked these. We don’t say who didn’t.</Muted><View>{d.almost.map(row)}</View></Section>}
      {(!!problem || !!dealer.problem) && <T>{problem || dealer.problem}</T>}
      {d.canMove ? <Col gap={10}>
        {any && <>{!!final && draw(false)}<Muted center>{together ? `“Pick for us” draws one at random from ${d.matches.length ? 'the places everyone liked' : 'these'}.` : '“Pick for us” draws from the group’s favorites. A tie is settled by chance.'}</Muted></>}
        {another}
      </Col> : <T>{any ? `${boss} makes the final call.` : `${boss} can start another round.`} If nothing happens for a day, any of you can.</T>}
      {onChangeAnswer && !dealer.last && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Change what I asked for first" onPress={onChangeAnswer} /></View>}
      {below}
    </Page>
  );
}
/** A place with a heart to give it. The row still opens the place. */
function Pick({ p, on, n, onPress }: { p: Place; on: boolean; n?: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Row gap={4}>
      <View style={{ flex: 1 }}><PlaceRow place={p} right={<View />} /></View>
      <Press role="radio" selected={on} label={`${on ? 'Your favorite' : 'Make this your favorite'}: ${p.name}${n ? `. ${n} so far` : ''}`} onPress={onPress} style={{ minWidth: 56, height: 48, borderRadius: t.pill, alignItems: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}>
        <Row gap={5}><Heart size={19} color={on ? t.c.onAccent : t.c.ink} fill={on ? t.c.onAccent : 'none'} strokeWidth={2.3} />{!!n && <T v="small" bold color={on ? t.c.onAccent : t.c.ink}>{n}</T>}</Row>
      </Press>
    </Row>
  );
}

/** Where they're going. Lands like a stamp the first time, and just says so after that. */
export function Settled({ d }: { d: Decision }) {
  const t = useTheme(), p = d.place ? place(d.place) : undefined, [fresh] = useState(() => !useSaved.getState().cheered.includes(d.id)), still = useStill() || !fresh;
  const k = useSharedValue(still ? 1 : 0), flood = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (fresh) { cheer(); cheered(d.id); }
    if (still) return;
    k.value = withDelay(160, withSpring(1, MOTION.stamp)); flood.value = withTiming(1, { duration: MOTION.slow * 2, easing: MOTION.out });
  }, [fresh, still, d.id, k, flood]);
  const stamp = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 3), transform: [{ rotate: '-4deg' }, { scale: 1.9 - 0.9 * k.value }] })), back = useAnimatedStyle(() => ({ transform: [{ scale: flood.value }] }));
  if (!p) return <Col><T v="title">It’s decided</T><T>This version of the map doesn’t have the place you settled on. Update or reload to see it.</T></Col>;
  const when = d.day ? dayLabel(d.day) : '', soon = when === 'Today' || when === 'Tomorrow';
  return (
    <>
      <View style={{ borderRadius: 32, overflow: 'hidden', backgroundColor: t.c.surface, paddingHorizontal: 20, paddingVertical: 40, alignItems: 'center', gap: 20 }}>
        <Animated.View style={[{ position: 'absolute', top: '50%', marginTop: -600, width: 1200, height: 1200, borderRadius: 600, backgroundColor: t.c.accentSoft }, back]} />
        <T v="heading" center>{soon ? `${when}, you’re going to` : 'You’re going to'}</T>
        <Animated.View style={[{ borderWidth: 3, borderColor: t.c.levels[3], borderRadius: 40, padding: 6, maxWidth: '100%', backgroundColor: t.c.bg }, stamp]}>
          <View style={{ borderWidth: 1.5, borderColor: t.c.levels[3], borderRadius: 32, paddingHorizontal: 24, paddingVertical: 18, alignItems: 'center', gap: 2 }}><T v="title" center>{p.name}</T><T bold center color={t.c.muted}>{[hood(p.hoodId).name, !soon && when].filter(Boolean).join(', ')}</T></View>
        </Animated.View>
        <Animated.View entering={still ? undefined : FadeIn.delay(420)}><T center>Picked together.</T></Animated.View>
      </View>
      <Press label={`Open ${p.name}`} onPress={() => openPlace(p.id)} style={{ borderRadius: t.radius, overflow: 'hidden', backgroundColor: t.c.surface }}><View style={{ height: 180 }}><PlacePhoto place={p} height="100%" /></View><View style={{ padding: 16, gap: 2 }}><T v="item">{p.name}</T><Muted>{factLine(p)}</Muted></View></Press>
      <Col gap={10}>
        <Button icon={MapPin} title="Get directions" onPress={() => openLink(directionsUrl(p))} />
        <Button kind="quiet" icon={Sparkles} title="Build a day around it" onPress={() => router.push({ pathname: '/plan', params: { to: p.cityId, around: p.id } })} />
        <SendButton title="Share the plan" copy="Copy the plan" done="Copied. Paste it to the group." text={`We’re going to ${p.name} in ${hood(p.hoodId).name}${when ? ` (${when})` : ''}. Picked together on ${BRAND.name}.`} url={mapsUrl(p)} />
      </Col>
    </>
  );
}
