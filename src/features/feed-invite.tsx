import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { EXTRAS, friendsWord, toGo, type ExtraId } from '@/logic/extras';
import { Check, Gift, Lock } from '@/ui/icons';
import { Col, Muted, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { BannerArt, InviteButton, Ringed, useExtras } from './extras';
import { INK, PAPER, PlayCard, SceneArt, sceneFor } from './feed-art';

const TO: Record<ExtraId, () => void> = {
  ring: () => router.push({ pathname: '/profile', params: { edit: '1' } }), banner: () => router.push({ pathname: '/profile', params: { edit: '1' } }),
  year: () => router.push({ pathname: '/recap/[when]', params: { when: thisYear() } }),
};
/** In January there's hardly a year to look back on, so it's the last one. */
export const thisYear = (d = new Date()) => `${d.getFullYear() - (d.getMonth() ? 0 : 1)}`;
const PAINT: Record<ExtraId, string> = { ring: '#D9CCF7', year: '#CDF24E', banner: '#A9DDEB' };
/** Extras that open as friends join. Once they all have, it's only a way to invite someone. */
export function InviteCard() {
  const t = useTheme(), x = useExtras(), [ask, setAsk] = useState<ExtraId | null>(null), all = EXTRAS.every((e) => x.open(e.id));
  const count = !x.n ? (x.real ? 'A friend counts once you follow each other.' : 'None of your friends are on Locus yet.') : x.real ? `You have ${friendsWord(x.n)} on Locus so far.` : `You have ${friendsWord(x.n).replace(' ', ' sample ')} in this demo.`;
  if (all) return <Row wrap gap={12} style={{ borderRadius: t.radius, backgroundColor: t.c.surface, padding: 16 }}><Gift size={22} color={t.c.ink} strokeWidth={2.2} /><View style={{ flex: 1, minWidth: 150 }}><T v="item">All your extras are open</T><Muted>{count}</Muted></View><InviteButton kind="quiet" style={{ minHeight: 46, paddingHorizontal: 16, backgroundColor: t.c.accent }} /></Row>;
  return (
    <Col gap={10} style={{ borderRadius: t.radius, borderWidth: 1, borderColor: t.c.line, backgroundColor: t.c.card, padding: 14 }}>
      <Col gap={0}><T v="item">Unlock extras as friends join</T><Muted>{count}</Muted></Col>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>{EXTRAS.map((e, i) => {
        const open = x.open(e.id);
        return <View key={e.id} style={{ flex: 1 }}><PlayCard i={i} label={`${e.title}. ${open ? 'Open' : `Locked. ${toGo(e.id, x.n)}`}`} onPress={() => (open ? TO[e.id]() : setAsk(ask === e.id ? null : e.id))} style={{ borderRadius: 16 }}>{(k) => <Col gap={6}>
          <View style={{ height: 68, borderRadius: 16, backgroundColor: open ? PAINT[e.id] : t.c.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <Pop k={k}><View style={{ opacity: open ? 1 : 0.45 }}>{e.id === 'ring' ? <Face /> : e.id === 'year' ? <SceneArt scene={sceneFor(undefined)} k={k} size={72} /> : <Strip />}</View></Pop>
            <View style={{ position: 'absolute', right: 6, top: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: open ? INK : t.c.card }}>{open ? <Check size={13} color="#CDF24E" strokeWidth={3} /> : <Lock size={12} color={t.c.ink} strokeWidth={2.6} />}</View>
          </View>
          <View><T v="small" bold center lines={1}>{e.title.split(' ').pop() === 'recap' ? e.title : e.title.split(' ')[1].replace(/^./, (c) => c.toUpperCase())}</T><Muted center lines={1} style={{ fontSize: 13, lineHeight: 17 }}>{open ? 'Open' : `At ${friendsWord(e.at)}`}</Muted></View>
        </Col>}</PlayCard></View>;
      })}</Row>
      {ask && <T v="small">{EXTRAS.find((e) => e.id === ask)!.line} {toGo(ask, x.n)}</T>}
      <InviteButton style={{ minHeight: 46 }} />
    </Col>
  );
}
function Pop({ k, children }: { k: SharedValue<number>; children: React.ReactNode }) {
  const s = useAnimatedStyle(() => ({ transform: [{ scale: 0.75 + 0.25 * k.value }] }));
  return <Animated.View style={s}>{children}</Animated.View>;
}
const Face = () => <Ringed ring="party" size={40}><Svg width={40} height={40} viewBox="0 0 40 40"><Circle cx={20} cy={20} r={20} fill="#FFCB57" /><Circle cx={20} cy={16} r={7} fill={INK} /><Path d="M7 35Q8 24 20 24T33 35A20 20 0 0 1 7 35Z" fill={INK} /></Svg></Ringed>;
const Strip = () => <View style={{ width: 74, height: 52, borderRadius: 10, backgroundColor: PAPER, padding: 4 }}><BannerArt id="hills" height={26} radius={6} /><View style={{ position: 'absolute', left: 10, top: 22, width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: PAPER, backgroundColor: '#FF7F5E' }} /><View style={{ position: 'absolute', left: 36, top: 36, width: 28, height: 4, borderRadius: 2, backgroundColor: '#D5DCDC' }} /></View>;
