import { Check, Undo2 } from '@/ui/icons';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { scheduleOnRN } from 'react-native-worklets';
import { categoryOf, city, hood, place } from '@/data';
import { answer, BUCKETS, isSettled, questionsLeft, rankedAs, rankedWith, rival, scoreOf, settle, startDuel, type Bucket, type Duel } from '@/logic/ranking';
import { useStore } from '@/store';
import { CATEGORY_LABEL, type Place, type Preference } from '@/types';
import { Art } from '@/ui/art';
import { Button, Col, Input, Muted, Press, Row, Score, Sheet, T } from '@/ui/kit';
import { cheer, MOTION } from '@/ui/motion';
import { useLayout, useTheme } from '@/ui/theme';

/** Pick a pile, then settle where it lands by comparing it with others in its category. No numbers to type. */
export function RankSheet({ placeId, open, onClose }: { placeId: string; open: boolean; onClose: () => void }) {
  const p = place(placeId);
  return p ? <Sheet open={open} onClose={onClose} title={p.name}>{open && <Flow p={p} onClose={onClose} />}</Sheet> : null;
}
function Flow({ p, onClose }: { p: Place; onClose: () => void }) {
  const t = useTheme(), still = useStill(), ranking = useStore((s) => s.ranking), set = useStore((s) => s.set), duels = useStore((s) => s.duels), tip = useStore((s) => s.tips[p.id]), setTip = useStore((s) => s.setTip);
  const [trail, setTrail] = useState<Duel[]>([]), [said, setSaid] = useState<(Preference | null)[]>([]), [saved, setSaved] = useState<Bucket | null>(null), [text, setText] = useState(tip ?? '');
  const duel = trail[trail.length - 1];
  const push = (d: Duel, says: Preference | null = null) => {
    const all = [...said, says];
    if (!isSettled(d)) { setSaid(all); return setTrail([...trail, d]); }
    // Each choice along the way also says which kind of place they'd return to.
    set({ ranking: settle(ranking, d), duels: [...duels, ...all.filter((x) => x !== null)] });
    setSaved(d.bucket); cheer();
  };
  const fade = still ? {} : { entering: FadeIn.duration(MOTION.base) };
  if (saved) {
    const list = rankedWith(ranking, p.id, categoryOf), at = list.indexOf(p.id), kind = CATEGORY_LABEL[rankedAs(p)];
    return (
      <Animated.View key="done" {...fade} style={{ gap: 16 }}>
        <Col gap={8} style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Animated.View entering={still ? undefined : ZoomIn.springify().damping(14)}><Score score={scoreOf(ranking, p.id, categoryOf)} size={96} /></Animated.View>
          <T v="heading" center>{list.length === 1 ? `First in ${kind}` : `Number ${at + 1} of ${list.length} in ${kind}`}</T>
          <Muted center>{list.length === 1 ? `We only compare it with other places in ${kind}.` : at === 0 ? `Knocked ${place(list[1])?.name ?? 'the old favorite'} off the top.` : `Right behind ${place(list[at - 1])?.name}.`}</Muted>
        </Col>
        <Input label="Tip, optional" placeholder="A tip for the next person (optional)" value={text} onChangeText={setText} maxLength={140} />
        <Button title="Done" onPress={() => { setTip(p.id, text.trim()); onClose(); }} />
      </Animated.View>
    );
  }
  if (!duel) return (
    <Animated.View key="pile" {...fade} style={{ gap: 18, paddingBottom: 8 }}>
      <T>How do you feel about it now?</T>
      <Row gap={8} style={{ alignItems: 'flex-start' }}>
        {BUCKETS.map((b) => { const [bg, fg] = pile(t.c, b.id), was = ranking[b.id].includes(p.id); return (
          <Press key={b.id} label={`${b.label}. ${b.line}`} onPress={() => push(startDuel(ranking, p.id, b.id, categoryOf))} style={{ flex: 1, alignItems: 'center', gap: 10, paddingVertical: 6, justifyContent: 'flex-start' }}>
            <View style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{was ? <Check size={30} color={fg} strokeWidth={2.8} /> : <Face mood={b.id} color={fg} />}</View>
            <View><T bold center>{b.label}</T><Muted center>{b.line}</Muted></View>
          </Press>); })}
      </Row>
    </Animated.View>
  );
  const other = place(rival(duel)), left = questionsLeft(duel);
  if (!other) return null;
  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flex: 1 }}>Which would you go back to first?</T><Muted>{left === 1 ? 'Last one' : `${left} at most`}</Muted></Row>
      <Pair key={other.id + trail.length} a={p} b={other} onPick={(who) => push(answer(duel, who), { win: who === 'new' ? p.id : other.id, lose: who === 'new' ? other.id : p.id, at: Date.now() })} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Button kind="plain" icon={Undo2} title="Undo" onPress={() => { setTrail(trail.slice(0, -1)); setSaid(said.slice(0, -1)); }} />
        <Button kind="plain" title="Too close to call" onPress={() => push(answer(duel, 'same'))} />
      </Row>
    </View>
  );
}
const pile = (c: ReturnType<typeof useTheme>['c'], b: Bucket) => (b === 'great' ? [c.great, c.onGreat] : b === 'fine' ? [c.fine, c.onFine] : [c.no, c.onNo]);
/** Three marks drawn from the same two strokes: up, level, down. */
function Face({ mood, color }: { mood: Bucket; color: string }) {
  const bar = (r: string, x: number) => <View style={{ position: 'absolute', width: 21, height: 5, borderRadius: 3, backgroundColor: color, transform: [{ translateX: x }, { rotate: r }] }} />;
  const a = mood === 'great' ? 40 : mood === 'no' ? -40 : 0;
  return <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>{bar(`${-a}deg`, a ? -7 : -8)}{bar(`${a}deg`, a ? 7 : 8)}</View>;
}
/** Two places side by side. The one not chosen steps back. */
export function Pair({ a, b, onPick }: { a: Place; b: Place; onPick: (who: 'new' | 'old') => void }) {
  const still = useStill(), { width } = useLayout(), won = useSharedValue(0), [picked, setPicked] = useState(false);
  const choose = (who: 'new' | 'old') => {
    if (picked) return;
    setPicked(true);
    if (still) return onPick(who);
    won.value = withTiming(who === 'new' ? -1 : 1, { duration: MOTION.base, easing: MOTION.out }, (ok) => { 'worklet'; if (ok) scheduleOnRN(onPick, who); });
  };
  const left = useAnimatedStyle(() => ({ opacity: 1 - 0.75 * Math.max(0, won.value), transform: [{ scale: 1 - 0.08 * Math.max(0, won.value) + 0.03 * Math.max(0, -won.value) }] }));
  const right = useAnimatedStyle(() => ({ opacity: 1 - 0.75 * Math.max(0, -won.value), transform: [{ scale: 1 - 0.08 * Math.max(0, -won.value) + 0.03 * Math.max(0, won.value) }] }));
  const h = width < 350 ? 96 : 124;
  return (
    <Animated.View entering={still ? undefined : FadeIn.duration(MOTION.base)} exiting={still ? undefined : FadeOut.duration(80)} style={{ flexDirection: 'row', gap: 10 }}>
      <Animated.View style={[{ flex: 1 }, left]}><Side p={a} h={h} onPress={() => choose('new')} /></Animated.View>
      <Animated.View style={[{ flex: 1 }, right]}><Side p={b} h={h} onPress={() => choose('old')} /></Animated.View>
    </Animated.View>
  );
}
function Side({ p, h, onPress }: { p: Place; h: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press label={`${p.name} in ${hood(p.hoodId).name}`} onPress={onPress} style={{ flex: 1, borderRadius: 26, overflow: 'hidden', backgroundColor: t.c.surface, justifyContent: 'flex-start' }}>
      <View style={{ height: h }}><Art category={p.category} kind={p.kind} seed={p.id} height={h} /></View>
      <View style={{ padding: 14, gap: 2, minHeight: 96 }}><T v="item" lines={2}>{p.name}</T><Muted lines={2}>{hood(p.hoodId).name}, {city(p.cityId).name}</Muted></View>
    </Press>
  );
}
