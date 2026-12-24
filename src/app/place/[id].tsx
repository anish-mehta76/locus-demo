import { router, useLocalSearchParams } from 'expo-router';
import { ExternalLink, MapPin } from '@/ui/icons';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { hood, placeSource } from '@/data';
import { Celebrate, type Win } from '@/features/celebrate';
import { TooFew, ViewSwitcher } from '@/features/shared';
import { Tips } from '@/features/tips';
import { clock } from '@/logic/itinerary';
import { viewScore } from '@/logic/ratings';
import { useStore, useViewLabel, useWorld, visitedIn } from '@/store';
import { Art } from '@/ui/art';
import { Back, Button, Col, Input, Muted, Page, Press, Row, Score, Section, Sheet, T } from '@/ui/kit';
import { cheer, MOTION } from '@/ui/motion';
import { useLayout, useTheme } from '@/ui/theme';
import type { View as RatingView } from '@/types';

export default function PlacePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = placeSource.place(id);
  if (!p) return <Page back><T v="title">That place isn’t here</T><T>It may have been removed. Try searching for it in Explore.</T></Page>;
  return <Details key={p.id} id={p.id} />;
}
function Details({ id }: { id: string }) {
  const p = placeSource.place(id)!, h = hood(p.hoodId), t = useTheme(), { tablet } = useLayout(), s = useStore(), w = useWorld(), label = useViewLabel();
  const [rating, setRating] = useState(false), [win, setWin] = useState<Win | null>(null);
  const been = s.checkins.includes(id), mine = s.ratings[id], main = viewScore(w, p, s.view);
  const beenHere = () => {
    if (been) return setRating(true);
    const before = visitedIn(s.checkins, h.id);
    s.checkIn(id); cheer();
    const after = visitedIn(useStore.getState().checkins, h.id);
    setWin({ place: p, hood: h, before, after });
  };
  const compare: { v: RatingView; name: string }[] = [{ v: 'everyone', name: 'Everyone' }, { v: 'locals', name: 'Locals' }, { v: 'friends', name: 'Friends' }, { v: 'person', name: w.users.get(s.view.personId ?? 'u-bob')?.name ?? 'Person' }];
  const days = p.closedDays.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ');
  return (
    <>
      <Page max={760} footer={<Button title={been ? (mine ? 'Change your rating' : 'Rate it') : 'Been here'} icon={MapPin} onPress={beenHere} />}
        top={<View style={{ height: tablet ? 320 : 230, width: '100%' }}><Art category={p.category} kind={p.kind} seed={p.id} height="100%" /></View>}>
        <Back />
        <Row gap={16} style={{ alignItems: 'flex-start' }}>
          <Col gap={4} style={{ flex: 1 }}><T v="title">{p.name}</T><T>{p.blurb}</T><Muted>{p.kind[0].toUpperCase() + p.kind.slice(1)} in {h.name}{p.price ? `, ${'$'.repeat(p.price)}` : ', free'}. Demo place.</Muted></Col>
          <View style={{ alignItems: 'center' }}><Score score={main.score} size={68} /><Muted center style={{ maxWidth: 92 }}>{label}, {main.count} {main.count === 1 ? 'rating' : 'ratings'}</Muted></View>
        </Row>
        <ViewSwitcher cityId={p.cityId} />
        <TooFew s={main} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {compare.map((c) => { const x = viewScore(w, p, { ...s.view, view: c.v, personId: s.view.personId ?? 'u-bob' }); return <View key={c.v} style={{ alignItems: 'center', flex: 1 }}><Score score={x.score} count={x.count} size={42} /><Muted lines={1}>{c.name}</Muted></View>; })}
        </Row>
        <Col gap={4}><T>{p.open === 0 && p.close === 1440 ? 'Always open' : `Open ${clock(p.open)} to ${clock(p.close)}`}{days ? `. Closed ${days}` : ''}</T><T>Most people stay about {p.minutes} minutes.</T>
          <View style={{ alignItems: 'flex-start' }}><Button kind="plain" icon={ExternalLink} title="Directions" onPress={() => Linking.openURL(directionsUrl(p)).catch(() => {})} /></View></Col>
        <Section title="Tips"><Tips places={[p]} /></Section>
        <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`More in ${h.name}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })} /></View>
      </Page>
      <Celebrate win={win} onClose={() => { setWin(null); setRating(true); }} />
      <RateSheet key={String(rating)} open={rating} name={p.name} start={mine?.score} tip={mine?.tip} onClose={() => setRating(false)} onSave={(n, tip) => { s.rate(id, n, tip); setRating(false); }} />
    </>
  );
}
export const directionsUrl = (p: { lat: number; lng: number }) => `https://maps.apple.com/?daddr=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

/** Two taps: a whole number, then a tenth if you care. */
function RateSheet({ open, name, start, tip: was, onClose, onSave }: { open: boolean; name: string; start?: number; tip?: string; onClose: () => void; onSave: (n: number, tip: string) => void }) {
  const t = useTheme(), still = useReducedMotion();
  const [n, setN] = useState<number | null>(start ?? null), [tip, setTip] = useState(was ?? '');
  const pop = useSharedValue(1), style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const pick = (x: number) => { setN(Math.round(Math.max(0, Math.min(10, x)) * 10) / 10); if (!still) { pop.value = 0.86; pop.value = withSpring(1, MOTION.stamp); } };
  return (
    <Sheet open={open} onClose={onClose} title={`How was ${name}?`}>
      <Row style={{ justifyContent: 'center' }} gap={18}>
        <Press label="Down a tenth" disabled={n === null} onPress={() => pick((n ?? 5) - 0.1)} style={{ width: 52, height: 52, alignItems: 'center', borderRadius: 26, backgroundColor: t.c.surface }}><T v="heading">−</T></Press>
        <Animated.View style={style}><Score score={n} size={92} /></Animated.View>
        <Press label="Up a tenth" disabled={n === null} onPress={() => pick((n ?? 5) + 0.1)} style={{ width: 52, height: 52, alignItems: 'center', borderRadius: 26, backgroundColor: t.c.surface }}><T v="heading">+</T></Press>
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {Array.from({ length: 11 }, (_, i) => <Press key={i} role="radio" label={`${i} out of 10`} selected={n !== null && Math.floor(n) === i} onPress={() => pick(i)} style={{ width: 48, height: 48, alignItems: 'center', borderRadius: t.radius, backgroundColor: n !== null && Math.floor(n) === i ? t.c.ink : t.c.surface }}><T bold color={n !== null && Math.floor(n) === i ? t.c.bg : t.c.ink}>{i}</T></Press>)}
      </View>
      <Input label="Tip, optional" placeholder="A tip for the next person (optional)" value={tip} onChangeText={setTip} maxLength={140} />
      <Button title="Save" disabled={n === null} onPress={() => onSave(n!, tip.trim())} />
    </Sheet>
  );
}
