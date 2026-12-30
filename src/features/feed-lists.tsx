import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { TAG } from '@/config/tags';
import { hood, useCity, inCity, city } from '@/data';
import { choiceName, hasRoom, offers } from '@/logic/challenges';
import { beenOn, featured, type Featured } from '@/logic/featured';
import { useStore } from '@/store';
import { Art } from '@/ui/art';
import { Button, Section, T } from '@/ui/kit';
import { useChallenges } from './challenges-data';
import { iconOf, titleOf } from './challenges-parts';
import { INK, PAINT, PlayCard, SOFT, StepRing, type K } from './feed-art';
import { Shelf } from './shelf';

const NONE: Featured[] = [];
/** Lists made from the map around home. */
export function useFeatured() {
  const home = hood(useStore((s) => s.homeHood)), { data, failed, retry } = useCity(home.cityId);
  // The neighborhood is only a name until its city is in, so it's looked up again then.
  const lists = useMemo(() => (data ? featured(data.places, hood(home.id), inCity(city(home.cityId))) : NONE), [data, home.id, home.cityId]);
  return { lists, ready: !!data, failed, retry };
}
export const useBeen = () => { const c = useStore((s) => s.checkins); return useMemo(() => new Set(c), [c]); };
export const tally = (l: Featured, been: ReadonlySet<string>) => `You’ve been to ${beenOn(l, been)} of ${l.places.length}`;
export const ListArt = ({ l, height }: { l: Featured; height: number }) => <Art category={l.art} kind={l.kind} seed={l.key} height={height} />;

export function FeaturedCard({ l, i, width, lines = 2 }: { l: Featured; i: number; width: number | '100%'; lines?: 2 | 3 }) {
  const been = useBeen(), n = beenOn(l, been);
  return (
    <PlayCard i={i} label={`${l.title}. ${tally(l, been)}`} onPress={() => router.push({ pathname: '/featured/[id]', params: { id: l.key } })} style={{ width, height: lines === 3 ? 226 : 204, backgroundColor: PAINT[l.tag] }}>{(k) => <>
      <Grow k={k}><ListArt l={l} height={112} /></Grow>
      <View style={{ flex: 1, padding: 12, paddingTop: 9, justifyContent: 'space-between' }}><T v="item" bold lines={lines} color={INK} style={{ lineHeight: 21 }}>{l.title}</T><View style={{ gap: 6 }}><T v="small" lines={1} color={SOFT} style={{ lineHeight: 17 }}>{tally(l, been)}</T><View style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(15,23,32,0.14)', overflow: 'hidden' }}><View style={{ width: `${(n / l.places.length) * 100}%`, height: 5, borderRadius: 3, backgroundColor: INK }} /></View></View></View>
    </>}</PlayCard>
  );
}
function Grow({ k, children }: { k: K; children: React.ReactNode }) {
  const s = useAnimatedStyle(() => ({ transform: [{ scale: 1.16 - 0.16 * k.value }] }));
  return <View style={{ height: 112, overflow: 'hidden' }}><Animated.View style={s}>{children}</Animated.View></View>;
}
export function FeaturedShelf() {
  const { lists } = useFeatured();
  if (!lists.length) return null;
  return <Section title="Lists to work through" action={<Button kind="plain" title="See all" onPress={() => router.push('/featured')} />} style={{ gap: 6 }}><Shelf label="Lists" snap={218 + 12}>{lists.map((l, i) => <FeaturedCard key={l.key} l={l} i={i} width={218} />)}</Shelf></Section>;
}

const CARDS = 6;
/** The ones they're on, then a few to take on. */
export function ChallengeShelf() {
  const b = useChallenges(), { taken, facts, around, input, friends, ready } = b, going = b.rows.filter((r) => !r.pr.done), room = hasRoom(b.rows), left = room ? CARDS - going.length : 0;
  const open = useMemo(() => (ready && left > 0 ? offers(taken, facts, around, { taste: input.taste, kinds: input.kinds, friends, inHood: hood }).slice(0, left) : []), [ready, left, taken, facts, around, input, friends]);
  if (!going.length && !open.length) return null;
  const go = (pick?: string) => router.push({ pathname: '/challenges', params: pick ? { pick } : {} });
  return (
    <Section title="Challenges" action={<Button kind="plain" title="See all" onPress={() => go()} />} style={{ gap: 6 }}>
      <Shelf label="Challenges" snap={164 + 12}>
        {going.map((m, i) => <Card key={m.c.id} i={i} def={m.c.def} n={m.pr.n} title={titleOf(m)} line={`${m.pr.n} of ${m.c.def.goal}`} onPress={() => go()} />)}
        {open.map((o, i) => <Card key={o.def.id} i={going.length + i} def={o.def} n={0} title={o.def.title(choiceName({ def: o.def, key: o.keys[0] ?? '' }, hood, around.hoods))} line="Take it on" onPress={() => go(o.def.id)} />)}
      </Shelf>
    </Section>
  );
}
function Card({ i, def, n, title, line, onPress }: { i: number; def: Parameters<typeof iconOf>[0]; n: number; title: string; line: string; onPress: () => void }) {
  const Icon = iconOf(def), color = TAG[def.tag].light[1];
  return (
    <PlayCard i={i} label={`${title}. ${line}`} onPress={onPress} style={{ width: 164, height: 190, backgroundColor: PAINT[def.tag], padding: 14, justifyContent: 'space-between' }}>{(k) => <>
      <StepRing n={n} goal={def.goal} k={k}><Icon size={32} color={color} strokeWidth={2.2} /></StepRing>
      <View><T v="item" bold lines={2} color={INK} style={{ lineHeight: 21 }}>{title}</T><T v="small" bold={!!n} color={SOFT}>{line}</T></View>
    </>}</PlayCard>
  );
}
