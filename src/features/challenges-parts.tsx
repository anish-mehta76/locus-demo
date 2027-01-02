import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import Svg, { Path } from 'react-native-svg';
import { BRAND } from '@/config/brand';
import type { Def } from '@/config/challenges';
import { TAG } from '@/config/tags';
import { place } from '@/data';
import { sitePage } from '@/data/opened';
import { send, whole } from '@/data/send';
import { challengeText } from '@/logic/challenges';
import { ordered } from '@/logic/ranking';
import { useStore } from '@/store';
import { Bookmark, Compass, Flag, Footprints, House, MapPin, Repeat, Route, Sparkles, Star, Users, type LucideIcon } from '@/ui/icons';
import { Bar, Button, Col, Muted, Row, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import type { Mine } from './challenges-data';
import { TAG_ICON } from './shared';

const ICON: Record<string, LucideIcon> = { kinds: Compass, borough: Flag, area: House, best: Star, friends: Users, crawl: Route, walks: Footprints, rain: Bookmark, free: Sparkles, again: Repeat, fresh: MapPin };
export const iconOf = (def: Def): LucideIcon => ICON[def.id] ?? TAG_ICON[def.tag];
/** Bigger challenges get more corners, as higher levels do on the neighborhood badges. */
const SHAPES = ['M50 3L95 27L95 73L50 97L5 73L5 27Z', 'M30 3L70 3L97 30L97 70L70 97L30 97L3 70L3 30Z', 'M50 1L63 12L81 9L86 27L99 38L93 55L96 73L80 80L73 96L55 92L38 99L27 86L9 81L12 63L1 50L12 37L9 19L27 14L38 1Z'];
export function ChallengeBadge({ def, done, size = 46 }: { def: Def; done?: boolean; size?: number }) {
  const t = useTheme(), Icon = ICON[def.id] ?? TAG_ICON[def.tag], [bg, fg] = TAG[def.tag][t.dark ? 'dark' : 'light'], fill = done ? fg : bg;
  return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}><Path d={SHAPES[def.goal < 3 ? 0 : def.goal < 5 ? 1 : 2]} fill={fill} stroke={fill} strokeWidth={4} strokeLinejoin="round" /></Svg>
    {/* Its own View, or the shape covers it on the web. */}
    <View><Icon size={size * 0.42} color={done ? bg : fg} strokeWidth={2.2} /></View>
  </View>;
}
export const titleOf = ({ c, name }: Mine) => c.def.title(name);
/** "Go to three museums or galleries." */
export const sentence = (what: string) => `${what[0].toUpperCase()}${what.slice(1)}.`;
export function ChallengeLine({ m }: { m: Mine }) {
  const { c: { def }, pr } = m;
  return <Row gap={12}><ChallengeBadge def={def} /><Col gap={5} style={{ flex: 1 }}><Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{titleOf(m)}</T><T v="small" bold>{pr.n} of {def.goal}</T></Row><Bar value={pr.n / def.goal} /></Col></Row>;
}
export const finishDate = (at: number) => new Date(at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
/** Their number one, for a challenge about finding the best. */
export function useWinner(m?: Mine) {
  const ranking = useStore((s) => s.ranking);
  if (!m?.c.def.ranked) return undefined;
  const ids = new Set(m.pr.places.map((p) => p.id)), top = ordered(ranking).find((id) => ids.has(id));
  return top && place(top);
}
export function Finished({ rows }: { rows: Mine[] }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{rows.map((m) => <Badge key={m.c.id} m={m} />)}</View>;
}
function Badge({ m }: { m: Mine }) {
  const top = useWinner(m), date = finishDate(m.pr.finished!);
  return <View accessible accessibilityLabel={`${titleOf(m)}, finished ${date}`} style={{ width: 142, gap: 4, alignItems: 'center' }}><ChallengeBadge def={m.c.def} done size={72} /><T v="small" bold center>{titleOf(m)}</T><Muted center>{top ? `Best: ${top.name}` : date}</Muted></View>;
}
/** A plain message with a link to the site. It says nothing about how far they've got. */
export function ChallengeAFriend({ what }: { what: string }) {
  const message = { text: challengeText(BRAND.name, what), url: sitePage() }, [how, setHow] = useState<'popup' | 'copied' | 'failed'>('popup');
  return <Col gap={8} style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="Challenge a friend" onPress={() => { void send(message).then(setHow); }} />{how !== 'popup' && <T bold>{how === 'copied' ? 'Copied. Paste it to a friend.' : 'Copy it from here:'}</T>}{how === 'failed' && <T style={{ userSelect: 'text' }}>{whole(message)}</T>}</Col>;
}
/** Shown once, when a challenge is finished. */
export function Won({ m, onClose }: { m?: Mine; onClose: () => void }) {
  return <Modal visible={!!m} transparent animationType="fade" onRequestClose={onClose}>{m && <Inner key={m.c.id} m={m} onClose={onClose} />}</Modal>;
}
function Inner({ m, onClose }: { m: Mine; onClose: () => void }) {
  const t = useTheme(), still = useStill(), k = useSharedValue(still ? 1 : 0), top = useWinner(m), { places } = m.pr;
  useEffect(() => { if (!still) k.value = withDelay(120, withSpring(1, MOTION.stamp)); }, [still, k]);
  const stamp = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 3), transform: [{ scale: 2.1 - 1.1 * k.value }] }));
  return (
    <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: t.c.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Col gap={24} style={{ alignItems: 'center', width: '100%', maxWidth: 420 }}>
        <Animated.View style={stamp}><ChallengeBadge def={m.c.def} done size={150} /></Animated.View>
        <Animated.View entering={still ? undefined : FadeIn.delay(300)} style={{ alignSelf: 'stretch', gap: 10 }}>
          <T v="title" center>{titleOf(m)}</T><T center>{top ? `Done. Your favorite is ${top.name}.` : 'Done. The badge is yours to keep.'}</T>
          {!!places.length && <Muted center>{places.map((p) => p.name).join(', ')}</Muted>}
        </Animated.View>
        <Button title="Nice" onPress={onClose} style={{ alignSelf: 'stretch' }} />
      </Col>
    </View>
  );
}
