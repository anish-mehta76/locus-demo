import { router } from 'expo-router';
import { ChevronRight } from '@/ui/icons';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { DEMO_USERS, hood } from '@/data';
import { canSee, rank, viewScore, type ViewScore } from '@/logic/ratings';
import { statusFor } from '@/logic/status';
import { useStore, useViewLabel, useWorld } from '@/store';
import { CATEGORIES, CATEGORY_LABEL, type Category, type Place, type Taste, type View as RatingView } from '@/types';
import { Art } from '@/ui/art';
import type { Pin } from '@/ui/city-map';
import { Bar, Button, Chip, Col, Muted, Press, Row, Score, Segments, Sheet, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { SPACE, useTheme } from '@/ui/theme';

/** Same control, same four options, on every page that shows scores. The choice is remembered. */
export function ViewSwitcher({ cityId }: { cityId?: string }) {
  const v = useStore((s) => s.view), set = useStore((s) => s.set), world = useWorld();
  const [pick, setPick] = useState(false);
  const person = world.users.get(v.personId ?? '');
  const friends = [...world.friendIds].map((id) => world.users.get(id)!);
  return (
    <Col gap={8}>
      <Segments label="Whose ratings" value={v.view} onChange={(view: RatingView) => (view === 'person' ? setPick(true) : set({ view: { ...v, view } }))}
        options={[{ id: 'everyone', title: 'Everyone' }, { id: 'locals', title: 'Locals' }, { id: 'friends', title: 'Friends' }, { id: 'person', title: v.view === 'person' && person ? person.name : 'Person' }]} />
      {v.view === 'friends' && cityId && <Row><Chip role="checkbox" title="Only friends who live here" on={!!v.friendsInCity} onPress={() => set({ view: { ...v, friendsInCity: !v.friendsInCity } })} /></Row>}
      <Sheet open={pick} onClose={() => setPick(false)} title="Whose taste do you want?">
        {!friends.length && <T>Add a friend first, then you can see any place through their eyes.</T>}
        {friends.map((f) => canSee(world, f.id)
          ? <Press key={f.id} label={`See ${f.name}'s ratings`} onPress={() => { set({ view: { view: 'person', personId: f.id } }); setPick(false); }}><FriendLine id={f.id} /></Press>
          : <Row key={f.id} style={{ minHeight: 52, opacity: 0.6 }}><FriendLine id={f.id} note="Keeps ratings private" /></Row>)}
      </Sheet>
    </Col>
  );
}
export function FriendLine({ id, note }: { id: string; note?: string }) {
  const t = useTheme(), u = DEMO_USERS.find((x) => x.id === id)!;
  return <Row gap={12} style={{ minHeight: 56, flex: 1 }}><Avatar id={id} /><View style={{ flex: 1 }}><T v="item">{u.name}</T><Muted lines={1}>{note ?? `${hood(u.homeHood).name}. ${u.bio}`}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row>;
}
export function Avatar({ id, size = 44 }: { id: string; size?: number }) {
  const t = useTheme(), name = DEMO_USERS.find((u) => u.id === id)?.name ?? '?';
  const fills = [t.art.hot, t.art.mid, t.art.sun, t.art.near, t.art.far], n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 5;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fills[n], alignItems: 'center', justifyContent: 'center' }}><T color={n === 2 || n === 4 ? t.art.dark : t.art.light} style={{ fontFamily: t.font.head, fontSize: size * 0.46, lineHeight: size * 0.6 }}>{name[0]}</T></View>;
}
export function TooFew({ s }: { s: ViewScore }) {
  const v = useStore((x) => x.view), set = useStore((x) => x.set), label = useViewLabel();
  if (s.score !== null || !s.wider) return null;
  const who = v.view === 'person' ? `${label} hasn’t rated this.` : v.view === 'friends' ? 'None of your friends have rated this.' : s.count ? `Only ${s.count} so far, too few to average.` : 'No ratings here yet.';
  const next = { friends: 'See all friends', locals: 'See locals', everyone: 'See everyone', person: '' }[s.wider];
  return <Row wrap style={{ justifyContent: 'space-between' }}><Muted>{who}</Muted><Button kind="plain" title={next} onPress={() => set({ view: { ...v, view: s.wider! } })} /></Row>;
}
export const openPlace = (id: string) => router.push({ pathname: '/place/[id]', params: { id } });
export function PlaceRow({ place, score, n, onPress, right, note }: { place: Place; score?: ViewScore; n?: number; onPress?: () => void; right?: ReactNode; note?: string }) {
  const t = useTheme(), been = useStore((s) => s.checkins.includes(place.id));
  return (
    <Press label={`${place.name}, ${place.kind}, ${hood(place.hoodId).name}`} onPress={onPress ?? (() => openPlace(place.id))}>
      <Row gap={12} style={{ paddingVertical: 8 }}>
        <View style={{ width: 62, height: 62, borderRadius: Math.min(t.radius, 14), overflow: 'hidden' }}><Art category={place.category} kind={place.kind} seed={place.id} height={62} /></View>
        <View style={{ flex: 1 }}><T v="item" lines={2}>{n ? `${n}. ` : ''}{place.name}</T><Muted lines={2}>{note ?? `${place.kind[0].toUpperCase()}${place.kind.slice(1)}, ${hood(place.hoodId).name}${place.price ? `, ${'$'.repeat(place.price)}` : ', free'}${been ? '. Been here' : ''}`}</Muted></View>
        {right ?? (score && <Score score={score.score} count={score.count} />)}
      </Row>
    </Press>
  );
}
/** Ranked by the selected view. Rows slide to their new spots when the view changes. */
export function RankedList({ places, limit = 5, start }: { places: Place[]; limit?: number; start?: ReactNode }) {
  const world = useWorld(), v = useStore((s) => s.view), still = useReducedMotion(), label = useViewLabel(), t = useTheme();
  const rows = rank(world, places, v).filter((r) => r.score !== null).slice(0, limit);
  if (!rows.length) return <T color={t.c.muted}>{v.view === 'person' ? `${label} hasn’t rated anything here yet.` : 'Nobody in this view has rated these yet.'} Try Locals or Everyone.</T>;
  return <View>{start}{rows.map((r, i) => <Animated.View key={r.place.id} layout={still ? undefined : LinearTransition.duration(MOTION.slow)}><PlaceRow n={i + 1} place={r.place} score={r} /></Animated.View>)}</View>;
}
export function useRatedPins(places: Place[], limit = 14): Pin[] {
  const world = useWorld(), v = useStore((s) => s.view);
  return rank(world, places, v).filter((r) => r.score !== null).slice(0, limit).map((r) => ({ id: r.place.id, lat: r.place.lat, lng: r.place.lng, name: `${r.place.name}, ${r.score!.toFixed(1)}`, label: r.score!.toFixed(1), tone: r.score! >= 8.5 ? 'hot' : 'soft' }));
}
export { viewScore };

const MARKS = ['M12 5v14M5 12h14', 'M4 17l5-9l4 6l3-4l4 7z', 'M12 4l8 8l-8 8l-8-8z', 'M12 3l2.7 5.8l6.3.8l-4.6 4.4l1.2 6.2L12 17.1l-5.6 3.1l1.2-6.2L3 9.6l6.3-.8z', 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z'];
/** One badge shape per level: plus, peaks, diamond, star, crown. */
export function StatusBadge({ level, size = 44 }: { level: number; size?: number }) {
  const t = useTheme(), sides = [[50, 2, 95, 26, 95, 74, 50, 98, 5, 74, 5, 26], [50, 2, 98, 38, 80, 95, 20, 95, 2, 38], [15, 5, 85, 5, 98, 50, 85, 95, 15, 95, 2, 50], [30, 2, 70, 2, 98, 30, 98, 70, 70, 98, 30, 98, 2, 70, 2, 30], [50, 0, 63, 12, 81, 9, 86, 27, 100, 38, 93, 55, 97, 73, 80, 80, 73, 97, 55, 92, 38, 100, 27, 86, 9, 81, 12, 63, 0, 50, 12, 37, 9, 19, 27, 14, 38, 0]][level];
  return <Svg width={size} height={size} viewBox="0 0 100 100"><Path d={`M${sides.join(' ')}Z`} fill={t.c.levels[level]} stroke={t.c.ink} strokeWidth={4} strokeLinejoin="round" /><Path transform="translate(23 23) scale(2.25)" d={MARKS[level]} fill={level ? t.c.onLevels[level] : 'none'} stroke={t.c.onLevels[level]} strokeWidth={level ? 0.5 : 2.4} strokeLinecap="round" /></Svg>;
}
export function StatusLine({ hoodId, s }: { hoodId: string; s: ReturnType<typeof statusFor> }) {
  const t = useTheme(), h = hood(hoodId);
  return (
    <Press label={`${h.name}: ${s.label}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: hoodId } })}>
      <Row gap={12} style={{ paddingVertical: 8 }}>
        <StatusBadge level={s.level} />
        <Col gap={5} style={{ flex: 1 }}><Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{h.name}</T><T bold>{s.label}</T></Row><Bar value={s.share} color={t.c.accent} /><Muted>{s.next ? `${s.need} more ${s.need === 1 ? 'place' : 'places'} to reach ${s.next}` : 'You’ve been nearly everywhere here.'}</Muted></Col>
      </Row>
    </Press>
  );
}
export function TasteBars({ taste, onChange }: { taste: Taste; onChange?: (c: Category, n: number) => void }) {
  const t = useTheme();
  return (
    <Col gap={onChange ? 6 : 12}>
      {CATEGORIES.map((c) => (
        <Row key={c} gap={10}>
          <View style={{ flex: 1, gap: 5 }}><Row style={{ justifyContent: 'space-between' }}><T v="small" bold>{CATEGORY_LABEL[c]}</T><T v="small" bold>{taste[c]}</T></Row><Bar value={taste[c] / 100} color={taste[c] >= 65 ? t.c.accent : taste[c] <= 35 ? t.c.muted : t.c.ink} height={10} /></View>
          {onChange && <Row gap={4}><Press label={`${CATEGORY_LABEL[c]} down`} onPress={() => onChange(c, Math.max(0, taste[c] - 10))} style={{ backgroundColor: t.c.surface, borderRadius: t.pill, alignItems: 'center' }}><T v="heading">−</T></Press><Press label={`${CATEGORY_LABEL[c]} up`} onPress={() => onChange(c, Math.min(100, taste[c] + 10))} style={{ backgroundColor: t.c.surface, borderRadius: t.pill, alignItems: 'center' }}><T v="heading">+</T></Press></Row>}
        </Row>
      ))}
    </Col>
  );
}
export const Gap = () => <View style={{ height: SPACE.s }} />;
