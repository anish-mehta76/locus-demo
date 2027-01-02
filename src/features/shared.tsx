import { router } from 'expo-router';
import { Fish, PawPrint, Bike, ChevronRight, Clapperboard, Coffee, FerrisWheel, Footprints, Landmark, MapPin, Mountain, Search, ShoppingBag, Ticket, Trees, Utensils, Wine, type LucideIcon } from '@/ui/icons';
import { useMemo, useState, type ReactNode } from 'react';
import { Image, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import Svg, { Path } from 'react-native-svg';
import { city, hood, hoodWord, stateName, townFor } from '@/data';
import { TAG, tagOf, type Tag } from '@/config/tags';
import { summary, whatItIs } from '@/logic/describe';
import { plain } from '@/logic/find';
import { cityChoices, cityTitle, findCities } from '@/logic/find-city';
import { miles } from '@/logic/geo';
import { canSee, rank, viewScore, type ViewScore } from '@/logic/ratings';
import { statusFor } from '@/logic/status';
import { useStore, useViewLabel, useWorld } from '@/store';
import { useFace, usePerson } from '@/store/people';
import { CATEGORIES, CATEGORY_LABEL, type Category, type City, type Hood, type Place, type Taste, type View as RatingView } from '@/types';
import type { Pin } from '@/ui/city-map';
import { Bar, Button, Chip, Col, Input, Muted, Press, Row, Score, Segments, Sheet, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { SPACE, useTheme } from '@/ui/theme';

/** Same control, same four options, on every page that shows scores. The choice is remembered. */
export function ViewSwitcher({ cityId }: { cityId?: string }) {
  const v = useStore((s) => s.view), set = useStore((s) => s.set), world = useWorld();
  const [pick, setPick] = useState(false);
  const person = world.user(v.personId ?? '');
  const friends = [...world.friendIds].map((id) => world.user(id)!);
  return (
    <Col gap={8}>
      <Segments label="Whose ratings" value={v.view} onChange={(view: RatingView) => (view === 'person' ? setPick(true) : set({ view: { ...v, view } }))}
        options={[{ id: 'everyone', title: 'Everyone' }, { id: 'locals', title: 'Locals' }, { id: 'friends', title: 'Friends' }, { id: 'person', title: v.view === 'person' && person ? person.name : 'Person' }]} />
      {v.view === 'friends' && cityId && <Row><Chip role="checkbox" title="Only friends who live here" on={!!v.friendsInCity} onPress={() => set({ view: { ...v, friendsInCity: !v.friendsInCity } })} /></Row>}
      <Sheet open={pick} onClose={() => setPick(false)} title="Whose taste do you want?">
        {!friends.length && <T>Follow someone first, then you can see any place through their eyes.</T>}
        {friends.map((f) => canSee(world, f.id)
          ? <Press key={f.id} label={`See ${f.name}'s ratings`} onPress={() => { set({ view: { view: 'person', personId: f.id } }); setPick(false); }}><FriendLine id={f.id} /></Press>
          : <Row key={f.id} style={{ minHeight: 52, opacity: 0.6 }}><FriendLine id={f.id} note="Keeps ratings private" /></Row>)}
      </Sheet>
    </Col>
  );
}
export function FriendLine({ id, note }: { id: string; note?: string }) {
  const t = useTheme(), u = usePerson(id);
  if (!u) return null;
  return <Row gap={12} style={{ minHeight: 56, flex: 1 }}><Avatar id={id} /><View style={{ flex: 1 }}><T v="item">{u.name}</T><Muted lines={1}>{note ?? [u.homeHood ? hood(u.homeHood).name : `@${u.username}`, u.bio].filter(Boolean).join('. ')}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row>;
}
export function Avatar({ id, size = 44 }: { id: string; size?: number }) {
  const t = useTheme(), them = usePerson(id)?.name, mine = useStore((s) => (id === 'me' ? s.name : '')), own = useStore((s) => (id === 'me' ? s.photo : '')), photo = useFace(id) || own, name = them || mine || '?';
  const fills = [t.art.hot, t.art.mid, t.art.sun, t.art.near, t.art.far], n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 5;
  if (photo) return <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fills[n], alignItems: 'center', justifyContent: 'center' }}><T color={n === 3 ? t.art.light : t.art.dark} style={{ fontFamily: t.font.head, fontSize: size * 0.46, lineHeight: size * 0.6 }}>{name[0].toUpperCase()}</T></View>;
}
export function TooFew({ s }: { s: ViewScore }) {
  const v = useStore((x) => x.view), set = useStore((x) => x.set), label = useViewLabel();
  if (s.score !== null || !s.wider) return null;
  const who = v.view === 'person' ? `${label} hasn’t rated this.` : v.view === 'friends' ? 'None of your friends have rated this.' : s.count ? `Only ${s.count} so far, too few to average.` : 'No ratings here yet.';
  const next = { friends: 'See all friends', locals: 'See locals', everyone: 'See everyone', person: '' }[s.wider];
  return <Row wrap style={{ justifyContent: 'space-between' }}><Muted>{who}</Muted><Button kind="plain" title={next} onPress={() => set({ view: { ...v, view: s.wider! } })} /></Row>;
}
/** "Pizza", or for a route, "Walk, 1.4 miles". */
export const kindLine = (p: Place) => `${whatItIs(p)}${p.km ? `, ${miles(p.km) + (p.waypoints ? ' between points' : '')}` : ''}`;
export const priceLine = (p: Place) => (p.path ? '' : p.price ? '$'.repeat(p.price) : p.category === 'shopping' ? '' : 'free');
/** "Italian restaurant, SoHo, $$" */
export const factLine = (p: Place, withCity = false) => [kindLine(p), hood(p.hoodId).name, withCity && city(p.cityId).name, priceLine(p)].filter(Boolean).join(', ');
/** What sort of outing this is, in one glance. */
export function TagPill({ place, tag = tagOf(place!) }: { place?: Place; tag?: Tag }) {
  const t = useTheme(), [bg, fg] = TAG[tag][t.dark ? 'dark' : 'light'];
  return <View style={{ backgroundColor: bg, borderRadius: t.pill, paddingHorizontal: 9, paddingVertical: 2, alignSelf: 'flex-start' }}><T v="small" bold lines={1} color={fg} style={{ fontSize: 12, lineHeight: 17 }}>{TAG[tag].one}</T></View>;
}
export const openPlace = (id: string) => router.push({ pathname: '/place/[id]', params: { id } });
export function PlaceRow({ place, score, n, onPress, right, note, full, withCity, slim }: { place: Place; score?: ViewScore; n?: number; onPress?: () => void; right?: ReactNode; note?: string; /** Say what it's like, not only what it is. */ full?: boolean; withCity?: boolean; /** Leaves out the colored tag, where the line above it says enough. */ slim?: boolean }) {
  const t = useTheme(), been = useStore((s) => s.checkins.includes(place.id)), said = full ? summary(place, hood(place.hoodId)) : '';
  return (
    <Press label={`${place.name}, ${factLine(place)}`} onPress={onPress ?? (() => openPlace(place.id))}>
      <Row gap={12} style={{ paddingVertical: 8, alignItems: said ? 'flex-start' : 'center' }}>
        <KindDot category={place.category} kind={place.kind} />
        <View style={{ flex: 1 }}><T v="item" lines={2}>{n ? <T v="item" color={t.c.muted}>{n}  </T> : null}{place.name}</T><Muted lines={2}>{note ?? `${factLine(place, withCity)}${been ? '. Been here' : ''}`}</Muted>{!!said && <T v="small" lines={2} style={{ marginTop: 2 }}>{said}</T>}{!slim && <View style={{ marginTop: 5 }}><TagPill place={place} /></View>}</View>
        {right ?? (score && <Score score={score.score} count={score.count} />)}
      </Row>
    </Press>
  );
}
/** Ranked by the selected view. Rows slide to their new spots when the view changes. */
export function RankedList({ places, limit = 5, start }: { places: Place[]; limit?: number; start?: ReactNode }) {
  const world = useWorld(), v = useStore((s) => s.view), still = useStill(), label = useViewLabel(), t = useTheme();
  const rows = useMemo(() => rank(world, places, v).filter((r) => r.score !== null).slice(0, limit), [world, places, v, limit]);
  if (!rows.length) return <T color={t.c.muted}>{v.view === 'person' ? `${label} hasn’t rated anything here yet.` : 'Nobody in this view has rated these yet.'} Try Locals or Everyone.</T>;
  return <View>{start}{rows.map((r, i) => <Animated.View key={r.place.id} layout={still ? undefined : LinearTransition.duration(MOTION.slow)}><PlaceRow n={i + 1} place={r.place} score={r} /></Animated.View>)}</View>;
}
export function useRatedPins(places: Place[], limit = 14): Pin[] {
  const world = useWorld(), v = useStore((s) => s.view);
  return useMemo(() => rank(world, places, v).filter((r) => r.score !== null).slice(0, limit).map((r): Pin => ({ id: r.place.id, lat: r.place.lat, lng: r.place.lng, name: `${r.place.name}, ${r.score!.toFixed(1)}`, label: r.score!.toFixed(1), tone: r.score! >= 8.5 ? 'hot' : 'soft' })), [world, places, v, limit]);
}
export { viewScore };

const MARKS = ['M12 5v14M5 12h14', 'M4 17l5-9l4 6l3-4l4 7z', 'M12 4l8 8l-8 8l-8-8z', 'M12 3l2.7 5.8l6.3.8l-4.6 4.4l1.2 6.2L12 17.1l-5.6 3.1l1.2-6.2L3 9.6l6.3-.8z', 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z'];
/** One badge shape per level: plus, peaks, diamond, star, crown. */
export function StatusBadge({ level, size = 44 }: { level: number; size?: number }) {
  const t = useTheme(), sides = [[50, 2, 95, 26, 95, 74, 50, 98, 5, 74, 5, 26], [50, 2, 98, 38, 80, 95, 20, 95, 2, 38], [15, 5, 85, 5, 98, 50, 85, 95, 15, 95, 2, 50], [30, 2, 70, 2, 98, 30, 98, 70, 70, 98, 30, 98, 2, 70, 2, 30], [50, 0, 63, 12, 81, 9, 86, 27, 100, 38, 93, 55, 97, 73, 80, 80, 73, 97, 55, 92, 38, 100, 27, 86, 9, 81, 12, 63, 0, 50, 12, 37, 9, 19, 27, 14, 38, 0]][level];
  return <Svg width={size} height={size} viewBox="0 0 100 100"><Path d={`M${sides.join(' ')}Z`} fill={t.c.levels[level]} stroke={t.c.levels[level]} strokeWidth={6} strokeLinejoin="round" /><Path transform="translate(23 23) scale(2.25)" d={MARKS[level]} fill={level ? t.c.onLevels[level] : 'none'} stroke={t.c.onLevels[level]} strokeWidth={level ? 0.5 : 2.4} strokeLinecap="round" /></Svg>;
}
export function StatusLine({ hoodId, s }: { hoodId: string; s: ReturnType<typeof statusFor> }) {
  const t = useTheme(), h = hood(hoodId);
  return (
    <Press label={`${h.name}: ${s.label}`} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: hoodId } })}>
      <Row gap={12} style={{ paddingVertical: 8 }}>
        <StatusBadge level={s.level} />
        <Col gap={5} style={{ flex: 1 }}><Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{h.name}</T><T v="small" bold color={t.c.muted}>{s.label}</T></Row><Bar value={s.share} /><Muted>{s.next ? `${s.need} more ${s.need === 1 ? 'place' : 'places'} to reach ${s.next}` : 'You’ve been nearly everywhere here.'}</Muted></Col>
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
          <View style={{ flex: 1, gap: 5 }}><Row style={{ justifyContent: 'space-between' }}><T v="small" bold>{CATEGORY_LABEL[c]}</T><T v="small" bold>{taste[c]}</T></Row><Bar value={taste[c] / 100} color={taste[c] >= 65 ? t.c.levels[3] : taste[c] <= 35 ? t.c.muted : t.c.levels[2]} height={10} /></View>
          {onChange && <Row gap={4}><Press label={`${CATEGORY_LABEL[c]} down`} onPress={() => onChange(c, Math.max(0, taste[c] - 10))} style={{ backgroundColor: t.c.surface, borderRadius: t.pill, alignItems: 'center' }}><T v="heading">−</T></Press><Press label={`${CATEGORY_LABEL[c]} up`} onPress={() => onChange(c, Math.min(100, taste[c] + 10))} style={{ backgroundColor: t.c.surface, borderRadius: t.pill, alignItems: 'center' }}><T v="heading">+</T></Press></Row>}
        </Row>
      ))}
    </Col>
  );
}
export const Gap = () => <View style={{ height: SPACE.s }} />;

export const TAG_ICON: Record<Tag, LucideIcon> = { eat: Utensils, cafe: Coffee, drinks: Wine, museums: Landmark, sights: Mountain, aquarium: Fish, zoo: PawPrint, fun: FerrisWheel, outdoors: Trees, walks: Footprints, movies: Clapperboard, live: Ticket, shopping: ShoppingBag };
export function KindDot({ kind = '', size = 46 }: { category?: Category; kind?: string; size?: number }) {
  const t = useTheme(), tag = tagOf({ kind }), Icon = kind === 'bike ride' ? Bike : TAG_ICON[tag], [bg, fg] = TAG[tag][t.dark ? 'dark' : 'light'];
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon size={size * 0.42} color={fg} strokeWidth={2} /></View>;
}
export function SearchBox({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (s: string) => void; placeholder: string }) {
  const t = useTheme();
  return <View style={{ justifyContent: 'center' }}><Input label={label} placeholder={placeholder} value={value} onChangeText={onChange} autoCorrect={false} style={{ paddingLeft: 48 }} /><View style={{ position: 'absolute', left: 18, pointerEvents: 'none' }}><Search size={19} color={t.c.muted} strokeWidth={2.4} /></View></View>;
}
export const cityLine = (c: City) => c.id === 'shanghai' ? `China. A demo city, with made-up places` : `${stateName(c.state)}. ${c.hoodCount} ${hoodWord(c.id, c.hoodCount)}, ${c.placeCount.toLocaleString('en-US')} places`;
export function CityRow({ c, onPress, note }: { c: City; onPress: () => void; note?: string }) {
  const t = useTheme();
  return <Press label={`${c.name}, ${stateName(c.state)}`} onPress={onPress}><Row gap={14} style={{ minHeight: 60 }}><View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t.c.surface, alignItems: 'center', justifyContent: 'center' }}><MapPin size={19} color={t.c.ink} strokeWidth={2.2} /></View><View style={{ flex: 1 }}><T v="item" lines={1}>{c.name}</T><Muted lines={1}>{note ?? cityLine(c)}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>;
}
/** Type to find any city. Before that: their own, ones they've used lately, and popular ones, so nobody has to think of a name. */
export function CityResults({ q, onPick, quiet, list }: { q: string; onPick: (c: City, town?: string) => void; /** Something else on the page has results, so finding no city isn't worth mentioning. */ quiet?: boolean; /** Already worked out somewhere else on the page. */ list?: City[] }) {
  const found = useMemo(() => list ?? findCities(q), [q, list]);
  if (!q.trim()) return <CityStart onPick={onPick} />;
  if (!found.length) return quiet ? null : <T>Nothing called “{q.trim()}” here yet. Try the area or a bigger city close by.</T>;
  return <View>{found.map((c) => { const town = townFor(q, c); return <CityRow key={c.id} c={c} note={town ? `${town} is in here, with ${c.hoodCount - 1} other towns` : undefined} onPress={() => onPick(c, town)} />; })}</View>;
}
/** Their own city, then the latest ones they've planned in or been to, then popular ones. */
export function useCityChoices(limit?: number) {
  const s = useStore(), own = s.onboarded ? homeCity(s.homeHood).id : undefined, latest = [s.draft?.cityId, ...s.trips.map((x) => x.cityId), ...[...s.checkins].reverse().map((x) => x.split('~')[0])].filter((x): x is string => !!x).map((x) => city(x).id).join();
  return useMemo(() => cityChoices(own, latest.split(',').filter(Boolean), limit), [own, latest, limit]);
}
function CityStart({ onPick }: { onPick: (c: City) => void }) {
  return <Row wrap style={{ paddingTop: 10 }}>{useCityChoices().map((c) => <Chip key={c.id} role="button" title={cityTitle(c)} onPress={() => onPick(c)} />)}</Row>;
}
/** A city can have hundreds of neighborhoods, so: borough first where there is one, then search, then the busiest. */
export function HoodPicker({ hoods, picked, onPick, role = 'radio', limit = 18 }: { hoods: Hood[]; picked: string[]; onPick: (id: string) => void; role?: 'radio' | 'checkbox' | 'button'; limit?: number }) {
  const boroughs = useMemo(() => [...new Set(hoods.flatMap((h) => h.borough ?? []))].sort(), [hoods]);
  const [b, setB] = useState<string | null>(null), [q, setQ] = useState(''), [all, setAll] = useState(false);
  const match = hoods.filter((h) => (!b || h.borough === b) && plain(h.name).includes(plain(q))).sort((x, y) => Number(picked.includes(y.id)) - Number(picked.includes(x.id)) || (b || q ? x.name.localeCompare(y.name) : y.count - x.count));
  const shown = all ? match : match.slice(0, limit);
  return (
    <Col gap={12}>
      {boroughs.length > 1 && <Row wrap>{boroughs.map((x) => <Chip key={x} title={x} on={b === x} onPress={() => { setB(b === x ? null : x); setAll(false); }} />)}</Row>}
      {hoods.length > limit && <SearchBox label={`Find a ${hoodWord(hoods[0].cityId, 1)}`} placeholder={`Search ${b ?? 'all'} ${hoods.filter((h) => !b || h.borough === b).length} ${hoodWord(hoods[0].cityId, 2)}`} value={q} onChange={setQ} />}
      <Row wrap>{shown.map((h) => <Chip key={h.id} role={role} title={h.name} on={picked.includes(h.id)} onPress={() => onPick(h.id)} />)}</Row>
      {!match.length && <Muted>Nothing by that name here.</Muted>}
      {match.length > shown.length && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`Show all ${match.length}`} onPress={() => setAll(true)} /></View>}
    </Col>
  );
}
export function SampleNote() {
  const real = useStore((s) => !!s.account);
  return <Muted>Places are real, from Overture Maps, OpenStreetMap and Wikidata. {real ? 'Scores come from people on Locus. An average shows once three have rated a place.' : 'Scores are samples from made-up people.'}</Muted>;
}
/** Shown while a city's places load, and when they can't. */
export function Loading({ name, failed, retry }: { name: string; failed: boolean; retry: () => void }) {
  return <Col gap={14} style={{ paddingVertical: 60, alignItems: 'center' }}>{failed ? <><T center>We couldn’t load {name}. Check your connection.</T><Button title="Try again" onPress={retry} /></> : <Muted>Opening {name}…</Muted>}</Col>;
}
export const homeCity = (hoodId: string) => city(hood(hoodId).cityId);
