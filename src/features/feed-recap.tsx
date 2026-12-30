import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { categoryOf, place } from '@/data';
import { extra, friendsWord } from '@/logic/extras';
import { scoreOf } from '@/logic/ranking';
import { isNow, recapOf, recapsFor, sumUp, whenName, type When } from '@/logic/recap';
import { useStore } from '@/store';
import { ArrowRight, Lock } from '@/ui/icons';
import { Row, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';
import { useExtras } from './extras';
import { INK, PlayCard, SceneArt, sceneFor } from './feed-art';
import { useTimeline } from './journal';
import { Shelf } from './shelf';

export function useRecap(when: When | null) {
  const list = useTimeline(), ranking = useStore((s) => s.ranking);
  return useMemo(() => when && recapOf(list, when, place, (id) => scoreOf(ranking, id, categoryOf)), [list, ranking, when]);
}
/** This month, last month and the year, or a nudge while the last two months are empty. */
export function RecapShelf() {
  const list = useTimeline(), { width, gutter } = useLayout(), x = useExtras(), when = useMemo(() => recapsFor(list, (id) => !!place(id)), [list]), wide = Math.min(420, width - gutter * 2 - (when.length > 1 || !when.some((w) => w.month !== undefined) ? 22 : 0));
  const recent = when.some((w) => w.month !== undefined), name = new Date().toLocaleDateString('en-US', { month: 'long' }), one = !when.length;
  const w = one ? Math.min(680, width - gutter * 2) : wide;
  return (
    <Shelf label="Recaps" snap={w + 12}>
      {!recent && <Banner w={w} i={0} scene="open" kicker={`Your ${name}`} title="Still wide open" line="Go somewhere and your recap starts here." onPress={() => router.push('/explore')} />}
      {when.map((y, i) => <RecapCard key={y.key} when={y} w={w} i={i} locked={y.month === undefined && !x.open('year')} />)}
    </Shelf>
  );
}
function RecapCard({ when, w, i, locked }: { when: When; w: number; i: number; locked: boolean }) {
  const r = useRecap(when)!;
  return <Banner w={w} i={i} scene={when.month} locked={locked} kicker={`Your ${whenName(when)}${isNow(when) ? ' so far' : ''}`} title="Recap" line={locked ? `Opens at ${friendsWord(extra('year').at)}` : sumUp(r)} onPress={() => router.push({ pathname: '/recap/[when]', params: { when: when.key } })} />;
}
function Banner({ w, i, scene, kicker, title, line, locked, onPress }: { w: number; i: number; scene: number | undefined | 'open'; kicker: string; title: string; line: string; locked?: boolean; onPress: () => void }) {
  const s = sceneFor(scene), fg = s.fg ?? INK;
  return (
    <PlayCard i={i} label={`${kicker}. ${title}. ${line}`} onPress={onPress} style={{ width: w, height: 132, backgroundColor: s.bg }}>{(k) => <>
      <View style={{ position: 'absolute', right: 0, bottom: 0 }}><SceneArt scene={s} k={k} /></View>
      <View style={{ flex: 1, padding: 16, paddingRight: 146, justifyContent: 'space-between' }}>
        <View><T v="small" bold lines={1} color={fg}>{kicker}</T><T v="title" lines={2} color={fg} style={title.length > 8 ? { fontSize: 24, lineHeight: 27 } : { fontSize: 34, lineHeight: 38 }}>{title}</T></View>
        <Row gap={6}>{locked && <Lock size={14} color={fg} strokeWidth={2.6} />}<T v="small" bold lines={2} color={fg} style={{ flexShrink: 1 }}>{line}</T>{!locked && <View style={{ flexShrink: 0 }}><ArrowRight size={16} color={fg} strokeWidth={2.6} /></View>}</Row>
      </View>
    </>}</PlayCard>
  );
}
