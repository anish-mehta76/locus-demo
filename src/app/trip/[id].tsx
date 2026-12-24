import { router, useLocalSearchParams } from 'expo-router';
import { Repeat, Share2, Trash2, X } from '@/ui/icons';
import { useMemo, useState } from 'react';
import { Platform, ScrollView, Share, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND } from '@/config/brand';
import { hood, hoodsOf, place, placesIn } from '@/data';
import { alternatives, bestOrder, clock, leftFar, planDay, type Plan } from '@/logic/itinerary';
import { placeScore, reasonFor } from '@/logic/score';
import { kindLine, KindDot, openPlace } from '@/features/shared';
import { directionsUrl, openLink, routeUrl } from '../place/[id]';
import { useScoreInput, useStatus, useStore, type Trip } from '@/store';
import type { Place } from '@/types';
import { CATEGORY_LABEL } from '@/types';
import { Art } from '@/ui/art';
import { CityMap, type Pin } from '@/ui/city-map';
import { Back, Button, Chip, Col, IconButton, Muted, Page, Press, Row, Sheet, T } from '@/ui/kit';
import { TAB_SPACE, useLayout, useTheme } from '@/ui/theme';

export default function TripPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useStore((s) => s.trips.find((t) => t.id === id));
  if (!trip) return <Page back><T v="title">No plan here</T><T>It was deleted, or it was saved on another device.</T><Button title="Plan a new day" onPress={() => router.replace('/plan')} /></Page>;
  return <Day trip={trip} />;
}
const NAMES = { back: 'Back to your day', pile: 'Your day' };
const near = (n: number) => `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ''}${n % 60 ? `${n % 60} min` : ''}`.trim();

function Day({ trip }: { trip: Trip }) {
  const t = useTheme(), { wide, gutter, height } = useLayout(), inset = useSafeAreaInsets(), save = useStore((s) => s.saveTrip), remove = useStore((s) => s.removeTrip);
  const score = useScoreInput(trip.mode, trip.swipes, trip.view);
  const [active, setActive] = useState(trip.plan.stops[0].placeId), [swap, setSwap] = useState<number | null>(null), [note, setNote] = useState(''), [shareText, setShareText] = useState('');
  const [tops] = useState(() => new Map<string, number>());
  const status = useStatus(trip.hoodIds[0]);
  const { plan, options: o } = trip;
  const stops = plan.stops.map((s) => ({ ...s, p: place(s.placeId)! }));
  const input = useMemo(() => ({ places: placesIn(trip.hoodIds).filter((p) => trip.swipes[p.id] !== 'dislike'), hoods: hoodsOf(trip.cityId).filter((h) => trip.hoodIds.includes(h.id)), scoreOf: (p: Place) => placeScore(score, p), options: trip.options }), [trip, score]);
  const options = swap === null ? [] : alternatives(plan, swap, input);
  const liked = Object.entries(trip.swipes).filter(([, x]) => x === 'like').map(([k]) => place(k)).filter((p): p is Place => !!p);
  const far = leftFar(plan, liked).find((p) => !trip.later.includes(p.id));
  const put = (plan: Plan, extra: Partial<Trip> = {}) => { save({ ...trip, plan, ...extra }); setActive(plan.stops[0].placeId); };
  const drop = (i: number) => {
    const next = bestOrder(stops.filter((_, k) => k !== i).map((s) => s.p), o);
    if (next) { setNote(`${stops[i].p.name} is out. Times updated.`); put(next, { must: trip.must.filter((m) => m !== stops[i].placeId) }); } else setNote(`Without ${stops[i].p.name} the timing falls apart. Try swapping it instead.`);
  };
  const around = (p: Place) => {
    const next = planDay({ ...input, mustInclude: [p.id] });
    if (next?.stops.some((s) => s.placeId === p.id)) { setNote(`Rebuilt the day around ${p.name}.`); put(next, { must: [p.id] }); } else { setNote(`We couldn’t fit ${p.name} into these hours. Saved for another trip.`); save({ ...trip, later: [...trip.later, p.id] }); }
  };
  const share = async () => {
    const text = `${trip.title}\n${stops.map((s) => `${clock(s.arrive)}  ${s.p.name}, ${hood(s.p.hoodId).name}`).join('\n')}\nMade with ${BRAND.name}`;
    try { if (Platform.OS !== 'web') { await Share.share({ message: text }); return; } await navigator.clipboard.writeText(text); setNote('Copied. Paste it to whoever’s coming.'); } catch { setShareText(text); }
  };
  const count = (a: string) => stops.filter((s) => s.p.hoodId === a).length;
  const main = [...plan.areas].sort((a, b) => count(b) - count(a))[0], rest = plan.areas.filter((a) => a !== main).map((a) => hood(a).name);
  const likedHere = liked.filter((p) => plan.areas.includes(p.hoodId)).length;
  const why = `${rest.length ? `Mostly ${hood(main).name}, with ${rest.join(' and ')} close by` : `All in ${hood(main).name}`}. ${likedHere ? `${likedHere === liked.length ? (likedHere === 1 ? 'The place' : `All ${likedHere} places`) : `${likedHere} of the ${liked.length} places`} you liked ${likedHere === 1 ? 'is' : 'are'} around there.` : 'It has the best run of places for you.'}`;
  const pins: Pin[] = stops.map((s, i) => ({ id: s.placeId, lat: s.p.lat, lng: s.p.lng, label: String(i + 1), name: `Stop ${i + 1}, ${s.p.name}`, tone: s.placeId === active ? 'hot' : 'soft' }));
  const route = useMemo(() => plan.stops.map((s) => place(s.placeId)!), [plan]), paths = useMemo(() => route.flatMap((p) => (p.path ? [p.path] : [])), [route]), fit = useMemo(() => [...route, ...paths.flat()], [route, paths]);
  const map = (h: number) => <CityMap cityId={trip.cityId} fit={fit} fill={(x) => (plan.areas.includes(x.id) ? t.c.accentSoft : t.c.land)} pins={pins} route={route} paths={paths} active={active} height={h} onPin={setActive} names={NAMES} />;
  // The marker follows whichever stop is nearest the top of the list.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y + 140, { contentSize, layoutMeasurement, contentOffset } = e.nativeEvent;
    let now = stops[0].placeId;
    stops.forEach((s) => { if ((tops.get(s.placeId) ?? Infinity) <= y) now = s.placeId; });
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 8) now = stops[stops.length - 1].placeId;
    if (now !== active) setActive(now);
  };
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: t.c.bg, paddingTop: inset.top }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ paddingHorizontal: gutter, paddingTop: 8, gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}><Back label="Plans" /><Row><IconButton size={44} icon={Share2} label="Share this plan" onPress={share} /><IconButton size={44} icon={Trash2} label="Delete this plan" onPress={() => { remove(trip.id); router.replace(trip.guide ? '/profile' : '/plan'); }} /></Row></Row>
          {!wide && map(Math.min(230, height * 0.28))}
        </View>
        <ScrollView onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 14, paddingBottom: wide ? 60 : TAB_SPACE + 40 + inset.bottom, gap: 18, maxWidth: 720 }}>
          <Col gap={6}><T v="title">{trip.title}</T><T>{why}</T><Muted>{stops.length} stops. {near(plan.travelTotal)} of travel in total. About ${plan.spend} each.{trip.startName ? ` Starts from ${trip.startName}.` : ''}</Muted>
            {trip.guide && <Row wrap><Chip title="Private guide" on={trip.guide === 'private'} onPress={() => save({ ...trip, guide: 'private' })} /><Chip title="Public guide" on={trip.guide === 'public'} onPress={() => save({ ...trip, guide: 'public' })} /><Muted>By {score.world.user('me')!.name}, {status.label} in {hood(trip.hoodIds[0]).name}</Muted></Row>}
          </Col>
          {!!note && <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, paddingLeft: 14 }}><Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{note}</T><Press label="Dismiss" onPress={() => setNote('')} style={{ alignItems: 'center' }}><X size={18} color={t.c.ink} /></Press></Row></View>}
          {far && !trip.guide && <Col gap={10} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}><T v="item">You liked {far.name}, but {hood(far.hoodId).name} is off today’s route.</T><Row wrap><Button title="Build the day around it" onPress={() => around(far)} /><Button kind="plain" title="Save for another trip" onPress={() => save({ ...trip, later: [...trip.later, far.id] })} style={{ paddingHorizontal: 12 }} /></Row></Col>}
          <View>
            {stops.map((s, i) => {
              const next = stops[i + 1], on = s.placeId === active, free = next ? next.arrive - s.leave - next.travelFromPrev : 0;
              return (
                <View key={s.placeId} onLayout={(e) => { tops.set(s.placeId, e.nativeEvent.layout.y + 130); }}>
                  <Row gap={14} style={{ alignItems: 'flex-start' }}>
                    <View style={{ width: 34, alignItems: 'center', alignSelf: 'stretch' }}>
                      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: on ? t.c.accent : t.c.surface, alignItems: 'center', justifyContent: 'center' }}><T bold color={on ? t.c.onAccent : t.c.ink}>{i + 1}</T></View>
                      {next && <View style={{ flex: 1, width: 3, borderRadius: 2, backgroundColor: t.c.line, marginVertical: 4 }} />}
                    </View>
                    <Col gap={6} style={{ flex: 1, paddingBottom: 18 }}>
                      <T bold style={{ lineHeight: 32 }}>{clock(s.arrive)} to {clock(s.leave)}{s.meal ? `, ${s.meal}` : ''}</T>
                      <Press label={`Open ${s.p.name}`} onPress={() => openPlace(s.placeId)}>
                        <Row gap={12} style={{ alignItems: 'flex-start' }}><View style={{ flex: 1, gap: 2 }}><T v="heading">{s.p.name}</T><Muted>{s.p.path ? kindLine(s.p) : CATEGORY_LABEL[s.p.category]}, {hood(s.p.hoodId).name}. About {near(s.p.minutes)}</Muted><T>{reasonFor(score, s.p)}</T></View><View style={{ width: 84, height: 84, borderRadius: 24, overflow: 'hidden' }}><Art category={s.p.category} kind={s.p.kind} seed={s.p.id} height={84} /></View></Row>
                      </Press>
                      <Row gap={16} wrap><Button kind="plain" icon={Repeat} title="Swap" onPress={() => setSwap(i)} /><Button kind="plain" title="Remove" disabled={stops.length < 3} onPress={() => drop(i)} /><Button kind="plain" title="Directions" onPress={() => openLink(s.p.path ? routeUrl(s.p) : directionsUrl(s.p))} /></Row>
                      {next && <Muted>{next.travelFromPrev} min {{ walk: 'on foot', transit: 'by foot or transit', car: 'by car' }[o.travel]} to the next stop{free >= 15 ? `, with ${near(free)} to wander` : ''}</Muted>}
                      {!next && plan.travelToEnd > 0 && <Muted>{plan.travelToEnd} min to {trip.endName}</Muted>}
                    </Col>
                  </Row>
                </View>
              );
            })}
          </View>
          <Muted>Travel times are estimates from distance. Check opening hours on Google Maps before you go; many of ours are typical, not confirmed.</Muted>
        </ScrollView>
      </View>
      {wide && <View style={{ flex: 1, padding: 24, maxWidth: 760 }}>{map(height - 48)}</View>}
      <Sheet open={swap !== null} onClose={() => setSwap(null)} title={swap === null ? '' : `Instead of ${stops[swap]?.p.name}`}>
        {!options.length && <T>Nothing else fits that slot without breaking the rest of the day.</T>}
        {options.map((a) => <Press key={a.place.id} label={`Swap in ${a.place.name}`} onPress={() => { setNote(`Swapped in ${a.place.name}.${a.plan.travelTotal !== plan.travelTotal ? ` Travel is now ${near(a.plan.travelTotal)}.` : ''}`); put(a.plan); setSwap(null); }}><Row gap={12} style={{ paddingVertical: 8 }}><KindDot category={a.place.category} kind={a.place.kind} /><View style={{ flex: 1 }}><T v="item">{a.place.name}</T><Muted>{reasonFor(score, a.place)}. {near(a.plan.travelTotal)} total travel</Muted></View></Row></Press>)}
      </Sheet>
      <Sheet open={!!shareText} onClose={() => setShareText('')} title="Copy this plan"><T>{shareText}</T></Sheet>
    </View>
  );
}
