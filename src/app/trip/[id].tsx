import { CityBanner } from '@/ui/city-banner';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDown, ArrowUp, Pencil, Plus, Repeat, Share2, Trash2, X } from '@/ui/icons';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hood, hoodsOf, place, placesIn } from '@/data';
import { ACCOUNTS, GOOGLE } from '@/data/account';
import { alternatives, bestOrder, clock, insertAt, isMeal, layOut, leftFar, planDay, problems, type DayOptions, type Plan } from '@/logic/itinerary';
import { dayConfidence } from '@/logic/confidence';
import { hoursSource } from '@/logic/hours';
import { km } from '@/logic/geo';
import { placeScore, reasonFor } from '@/logic/score';
import { tagOf } from '@/config/tags';
import { useStreetRoutes } from '@/logic/street-route';
import { ConfidenceTag } from '@/features/confidence-tag';
import { HoursPill } from '@/features/hours';
import { PartyFit, useParty } from '@/features/party';
import { PlacePhoto } from '@/features/photo';
import { PlacePreview } from '@/features/place-preview';
import { ShareSheet } from '@/features/share-sheet';
import { DayIntro, useWhy, WhyStop } from '@/features/why';
import type { Pin } from '@/ui/city-map';
import { DayDetails, LONG } from '@/features/day-details';
import { useDraftGuard, useGone } from '@/features/draft';
import { FinderBar, FinderResults, useFinder } from '@/features/finder';
import { factLine, KindDot, TagPill } from '@/features/shared';
import { summary } from '@/logic/describe';
import { directionsUrl, openLink, routeUrl } from '../place/[id]';
import { useEvidence, useScoreInput, useStatus, useStore, useTrip, type Trip } from '@/store';
import type { Place } from '@/types';
import { PlanMap, StopIndex } from '@/features/plan-card';
import { Back, Button, Chip, Col, IconButton, Input, Muted, Page, Press, Row, Sheet, T } from '@/ui/kit';
import { TAB_SPACE, useLayout, useTheme } from '@/ui/theme';

export default function TripPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useTrip(id), gone = useGone(id), trip = now ?? gone, draft = useDraftGuard(id);
  if (!trip) return <Page back><T v="title">No plan here</T><T>It wasn’t saved, or it’s on another device.</T><Button title="Plan a new day" onPress={() => router.replace('/plan')} /></Page>;
  return <Day trip={trip} draft={draft || !now} />;
}

const near = (n: number) => `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ''}${n % 60 || n < 60 ? `${n % 60} min` : ''}`.trim();

function Day({ trip, draft }: { trip: Trip; /** Not saved yet. */ draft: boolean }) {
  const t = useTheme(), { wide, gutter, height } = useLayout(), inset = useSafeAreaInsets(), save = useStore((s) => s.editTrip), keep = useStore((s) => s.saveTrip), remove = useStore((s) => s.removeTrip);
  const score = useScoreInput(trip.mode, trip.swipes, trip.view, { cuisines: trip.options.cuisines, company: trip.options.company, party: useParty(trip.party) }), evidence = useEvidence(), wants = useStore((s) => s.wants);
  const [active, setActive] = useState(trip.plan.stops[0].placeId), [swap, setSwap] = useState<number | null>(null), [editing, setEditing] = useState(false), [adding, setAdding] = useState(false), [note, setNote] = useState(''), [sharing, setSharing] = useState(false), [peek, setPeek] = useState<string | null>(null), [kept, setKept] = useState(false);
  const [tops] = useState(() => new Map<string, number>());
  const status = useStatus(trip.hoodIds[0]);
  const { plan, options: o } = trip, { swap: ask } = useLocalSearchParams<{ swap?: string }>();
  // Sent back from the ratings check to replace one stop.
  useEffect(() => { if (!ask) return; const i = plan.stops.findIndex((s) => s.placeId === ask); if (i >= 0) { setSwap(i); setActive(ask); } router.setParams({ swap: undefined }); }, [ask, plan]);
  const stops = plan.stops.map((s) => ({ ...s, p: place(s.placeId)! }));
  const input = useMemo(() => ({ places: placesIn(trip.hoodIds).filter((p) => trip.swipes[p.id] !== 'dislike'), hoods: hoodsOf(trip.cityId).filter((h) => trip.hoodIds.includes(h.id)), scoreOf: (p: Place) => placeScore(score, p), options: trip.options }), [trip, score]);
  const list = stops.map((s) => s.p), problem = stops.map((s) => (trip.own ? problems(s, s.p, o) : []));
  // Once someone arranges the day themselves, their order stands and only the clock is worked out again.
  const arrange = (next: Place[], extra: Partial<Trip> = {}, opts: DayOptions = extra.options ?? o) => put(layOut(next, opts, extra.stays ?? trip.stays), { own: true, ...extra }, true);
  const move = (i: number, by: number) => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; arrange(next); setActive(list[i].id); };
  const stay = (i: number, by: number) => { const p = list[i], now = stops[i].leave - stops[i].arrive + (stops[i + 1]?.resume?.remaining ?? 0); arrange(list, { stays: { ...trip.stays, [p.id]: Math.max(15, now + by) } }); };
  const add = (p: Place) => {
    const i = trip.own ? insertAt(list, p, o) : -1, neat = trip.own ? null : bestOrder([...list, p], o);
    // A neat fit keeps the day's own rules. Otherwise it goes in where it costs least, and any clash is shown.
    if (neat && neat.stops.length === list.length + 1) put(neat, {}, true); else { const at = i < 0 ? insertAt(list, p, o) : i; arrange([...list.slice(0, at), p, ...list.slice(at)]); }
    setNote(`Added ${p.name}. Times updated.`); setAdding(false); setActive(p.id);
  };
  const others = () => { const out = list[swap!]; return input.places.filter((p) => p.kind !== 'stadium' && !list.includes(p) && plan.areas.includes(p.hoodId) && isMeal(p) === isMeal(out)).map((p) => ({ p, v: input.scoreOf(p) + (p.kind === out.kind ? 15 : 0) + (p.hoodId === out.hoodId ? 10 : 0) })).sort((a, b) => b.v - a.v).slice(0, 6).map(({ p }) => ({ place: p, plan: layOut(list.map((x, k) => (k === swap ? p : x)), o, trip.stays) })); };
  const neatSwaps = swap === null || trip.own ? [] : alternatives(plan, swap, input), options = swap === null ? [] : neatSwaps.length ? neatSwaps : others();
  const liked = Object.entries(trip.swipes).filter(([, x]) => x === 'like').map(([k]) => place(k)).filter((p): p is Place => !!p);
  const far = leftFar(plan, liked).find((p) => !trip.later.includes(p.id));
  const put = (plan: Plan, extra: Partial<Trip> = {}, still = false) => { save({ ...trip, plan, ...extra }); if (!still) setActive(plan.stops[0].placeId); };
  const drop = (i: number) => {
    const left = list.filter((_, k) => k !== i), must = trip.must.filter((m) => m !== stops[i].placeId), next = trip.own ? null : bestOrder(left, o);
    setNote(`${stops[i].p.name} is out. Times updated.`);
    if (next) put(next, { must }); else { arrange(left, { must }); setActive(left[0].id); }
  };
  const around = (p: Place) => {
    const next = planDay({ ...input, mustInclude: [...new Set([...trip.must, p.id])] });
    if (next?.stops.some((s) => s.placeId === p.id)) { setNote(`Rebuilt the day around ${p.name}.`); put(next, { must: [...new Set([...trip.must, p.id])], own: false, stays: {} }); } else { setNote(`We couldn’t fit ${p.name} into these hours. Saved for another trip.`); save({ ...trip, later: [...trip.later, p.id] }); }
  };
  const tidy = () => { const next = bestOrder(list, o); if (next) { setNote('Put in the best order.'); put(next, { own: false, stays: {} }); } else setNote('No order makes every opening time work, so we left yours alone.'); };
  const friendNote = (p: Place) => { const x = score.world.ratings(p.id).find((y) => y.userId === trip.from); return x ? `${friend!.name} gave this a ${x.score.toFixed(1)}` : reasonFor(score, p); };
  const count = (a: string) => stops.filter((s) => s.p.hoodId === a).length;
  const main = [...plan.areas].sort((a, b) => count(b) - count(a))[0], rest = plan.areas.filter((a) => a !== main).map((a) => hood(a).name);
  const likedHere = liked.filter((p) => plan.areas.includes(p.hoodId)).length;
  const why = `${rest.length ? `Mostly ${hood(main).name}, with ${rest.join(' and ')} close by` : `All in ${hood(main).name}`}. ${likedHere ? `${likedHere === liked.length ? (likedHere === 1 ? 'The place' : `All ${likedHere} places`) : `${likedHere} of the ${liked.length} places`} you liked ${likedHere === 1 ? 'is' : 'are'} around there.` : 'It has the best run of places for you.'}`;
  const friend = trip.from ? score.world.user(trip.from) : undefined;
  const [overview, setOverview] = useState(true);
  const whys = useWhy(plan, o, score), sure = useMemo(() => dayConfidence(score, list, evidence), [score, plan, evidence]); // eslint-disable-line react-hooks/exhaustive-deps
  // Finds near the route that aren't in the day. The map shows them small, as something to add rather than somewhere to be.
  const finds = useMemo(() => {
    const tags = new Set<string>(), saved = new Set(wants);
    return input.places.filter((p) => !p.path && !list.includes(p) && !p.closedDays.includes(o.weekday) && hoursSource(p) !== 'unknown' && list.some((x) => km(x, p) < 0.6))
      .map((p) => ({ p, v: input.scoreOf(p) + (saved.has(p.id) ? 40 : 0) })).sort((a, b) => b.v - a.v)
      .filter(({ p }) => !tags.has(tagOf(p)) && tags.add(tagOf(p))).slice(0, 5).map((x) => x.p);
  }, [input, plan, wants]); // eslint-disable-line react-hooks/exhaustive-deps
  const extras = useMemo(() => finds.map((p): Pin => ({ id: p.id, lat: p.lat, lng: p.lng, label: '+', name: `${p.name}, a find near the route` })), [finds]);
  // The plan starts from estimates. Once the streets have loaded, say where the real walk is longer.
  const walked = useStreetRoutes(list, o.travel), slower = walked.legs.reduce((n, l, i) => n + (l && stops[i + 1] && !stops[i + 1].resume ? Math.max(0, l.minutes - stops[i + 1].travelFromPrev) : 0), 0);
  const map = (height: number) => <PlanMap plan={plan} height={height} active={active} select={setActive} streets travel={o.travel} extras={extras} onExtra={setPeek} />;
  const loop = list.find((p) => p.path);
  const seen = peek ? place(peek) : undefined, seenAt = stops.findIndex((s) => s.placeId === peek);
  const extra = !!finds.length && <Col gap={4}><T v="item">If you have time</T><Muted>Near the route, not in the plan. They’re the small pins on the map.</Muted>{finds.map((p) => <Press key={p.id} label={`Look at ${p.name}`} onPress={() => setPeek(p.id)}><Row gap={12} style={{ paddingVertical: 6 }}><KindDot category={p.category} kind={p.kind} size={38} /><View style={{ flex: 1 }}><T bold>{p.name}</T><Muted lines={1}>{wants.includes(p.id) ? 'On your Want to go list' : reasonFor(score, p)}</Muted></View></Row></Press>)}</Col>;
  const honest = <>
    {sure && !friend && <Row gap={12} style={{ alignItems: 'flex-start' }}><ConfidenceTag c={sure} /><Muted style={{ flex: 1 }}>{sure.why}</Muted></Row>}
    {slower >= 5 && <Row gap={12} wrap style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 14 }}><T style={{ flex: 1, minWidth: 180 }}>Following real streets, the walking takes about {slower} min longer than we planned.</T><Button kind="plain" title="Update the times" onPress={() => { put(layOut(list, o, trip.stays), {}, true); setNote('Times now use real street distances.'); }} /></Row>}
  </>;
  const fits = !!trip.party?.length && <PartyFit places={list} party={trip.party} />;
  // The marker follows whichever stop is nearest the top of the list.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y + 140, { contentSize, layoutMeasurement, contentOffset } = e.nativeEvent;
    let now = stops[0].placeId;
    stops.forEach((s) => { if ((tops.get(s.placeId) ?? Infinity) <= y) now = s.placeId; });
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 8) now = stops[stops.length - 1].placeId;
    if (now !== active) setActive(now);
  };
  const state = draft ? <Muted>Not saved yet. Tap Save plan to keep it in your plans.</Muted> : kept && <View accessibilityLiveRegion="polite"><Muted>Saved to your plans.</Muted></View>;
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: t.c.bg, paddingTop: inset.top }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ paddingHorizontal: gutter, paddingTop: 8, gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}><Back label="Plans" /><Row>{draft && <Press label="Save plan" onPress={() => { keep(trip); setKept(true); }} style={{ paddingHorizontal: 16, borderRadius: t.pill, backgroundColor: t.c.action }}><T v="small" bold color={t.c.onAction}>Save plan</T></Press>}<IconButton size={44} icon={Pencil} label="Change the day" onPress={() => setEditing(true)} /><IconButton size={44} icon={Share2} label="Share this plan" onPress={() => setSharing(true)} />{!draft && <IconButton size={44} icon={Trash2} label="Delete this plan" onPress={() => { remove(trip.id); router.replace(trip.guide ? '/profile' : '/plan'); }} />}</Row></Row>
          <Row gap={8}>
            <Chip fit title="Route map" on={overview} onPress={() => setOverview(true)} />
            <Chip fit title="Full itinerary" on={!overview} onPress={() => setOverview(false)} />
          </Row>
          {!wide && map(Math.min(overview ? 370 : 210, height * (overview ? 0.37 : 0.22)))}
        </View>
        {overview ? <ScrollView key="overview" contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 16, gap: 12, paddingBottom: TAB_SPACE + 50 + inset.bottom }}>
          {wide && <CityBanner id={trip.cityId} />}
          <T v="heading">{trip.title}</T>
          {state}
          <Muted>{stops.length} stops · {near(plan.travelTotal)} of travel · About ${plan.spend} each</Muted>
          {trip.sharedBy && <Muted>The sender signed this “{trip.sharedBy}”. This copy is yours to change.</Muted>}
          <DayIntro plan={plan} options={o} />
          {honest}
          <Muted>Solid lines follow streets you can walk. Dashed lines only join two stops: a ride, or a walk we couldn’t trace.{loop ? ` The long line is ${loop.name}, one of your stops.` : ''}</Muted>
          <StopIndex full options={o} score={score} plan={plan} active={active} select={setActive} noteFor={p => trip.must.includes(p.id) ? 'Must-see · ' + (trip.pickedBy?.[p.id] || 'Me') : undefined} />
          {extra}
          {fits}
        </ScrollView> : <ScrollView key="details" onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 14, paddingBottom: wide ? 60 : TAB_SPACE + 40 + inset.bottom, gap: 18, maxWidth: 720 }}>
          <CityBanner id={trip.cityId} />
          <Col gap={6}><T v="title">{trip.title}</T>{state}<T>{friend ? `From ${friend.name}’s guide. This copy is yours to change.` : why}</T><Muted>{stops.length} stops. {near(plan.travelTotal)} of travel in total. About ${plan.spend} each.{trip.startName ? ` Starts from ${trip.startName}.` : ''}</Muted>
            {trip.guide && <Row wrap><Chip title="Private guide" on={trip.guide === 'private'} onPress={() => save({ ...trip, guide: 'private' })} /><Chip title="Public guide" on={trip.guide === 'public'} onPress={() => save({ ...trip, guide: 'public' })} /><Muted>By {score.world.user('me')!.name}, {status.label} in {hood(trip.hoodIds[0]).name}</Muted></Row>}
          </Col>
          {!!note && <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, paddingLeft: 14 }}><Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{note}</T><Press label="Dismiss" onPress={() => setNote('')} style={{ alignItems: 'center' }}><X size={18} color={t.c.ink} /></Press></Row></View>}
          {honest}
          {far && !trip.guide && <Col gap={10} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 16 }}><T v="item">You liked {far.name}, but {hood(far.hoodId).name} is off today’s route.</T><Row wrap><Button title="Build the day around it" onPress={() => around(far)} /><Button kind="plain" title="Save for another trip" onPress={() => save({ ...trip, later: [...trip.later, far.id] })} style={{ paddingHorizontal: 12 }} /></Row></Col>}
          <View>
            {stops.map((s, i) => {
              const next = stops[i + 1], on = s.placeId === active, free = next ? next.arrive - s.leave - next.travelFromPrev - (s.resume ? s.resume.remaining + s.resume.back : 0) : 0;
              return (
                <View key={s.placeId} onLayout={(e) => { tops.set(s.placeId, e.nativeEvent.layout.y + 130); }}>
                  <Row gap={14} style={{ alignItems: 'flex-start' }}>
                    <View style={{ width: 34, alignItems: 'center', alignSelf: 'stretch' }}>
                      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: on ? t.c.accent : t.c.surface, alignItems: 'center', justifyContent: 'center' }}><T bold color={on ? t.c.onAccent : t.c.ink}>{i + 1}</T></View>
                      {next && <View style={{ flex: 1, width: 3, borderRadius: 2, backgroundColor: t.c.line, marginVertical: 4 }} />}
                    </View>
                    <Col gap={6} style={{ flex: 1, paddingBottom: 18 }}>
                      <T bold style={{ lineHeight: 32 }}>{clock(s.arrive)} to {clock(s.leave)}{s.meal ? `, ${s.meal}` : ''}</T>
                      {trip.must.includes(s.placeId) && <T bold>Must-see · {trip.pickedBy?.[s.placeId] || 'Me'}</T>}
                      <Press label={`Open ${s.p.name}`} onPress={() => setPeek(s.placeId)}>
                        <Row gap={12} style={{ alignItems: 'flex-start' }}><View style={{ flex: 1, gap: 2 }}><T v="heading">{s.game ? s.game.name + " · " + s.p.name : s.p.name}</T><View style={{ marginVertical: 5 }}><TagPill place={s.p} /></View><Muted>{factLine(s.p)}</Muted><T>{summary(s.p, hood(s.p.hoodId))}</T>{friend ? <Muted>{friendNote(s.p)}</Muted> : whys?.[i] && <WhyStop why={whys[i]} />}<View style={{ marginTop: 5 }}><HoursPill place={s.p} at={{ weekday: o.weekday, minutes: s.arrive }} /></View></View><View style={{ width: 84 }}><PlacePhoto place={s.p} height={84} radius={24} credit={false} /></View></Row>
                      </Press>
                      {problem[i].map((x) => <View key={x} style={{ backgroundColor: t.c.fine, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' }}><T v="small" bold color={t.c.onFine}>{x}</T></View>)}
                      <Row gap={6} wrap><IconButton icon={ArrowUp} size={44} label={`Move ${s.p.name} earlier`} disabled={!i} onPress={() => move(i, -1)} /><IconButton icon={ArrowDown} size={44} label={`Move ${s.p.name} later`} disabled={!next} onPress={() => move(i, 1)} />
                        <Row gap={0} style={{ backgroundColor: t.c.surface, borderRadius: t.pill }}><Press label={`Less time at ${s.p.name}`} disabled={s.leave - s.arrive + (next?.resume?.remaining ?? 0) <= 15} onPress={() => stay(i, -15)} style={{ alignItems: 'center' }}><T bold>−</T></Press><T v="small" bold center style={{ minWidth: 74 }}>{near(s.leave - s.arrive + (next?.resume?.remaining ?? 0))}</T><Press label={`More time at ${s.p.name}`} onPress={() => stay(i, 15)} style={{ alignItems: 'center' }}><T bold>+</T></Press></Row></Row>
                      <Row gap={16} wrap><Button kind="plain" icon={Repeat} disabled={trip.must.includes(s.placeId)} title="Swap" onPress={() => setSwap(i)} /><Button kind="plain" title="Remove" disabled={stops.length < 2} onPress={() => drop(i)} /><Button kind="plain" title="Directions" onPress={() => openLink(s.p.path ? routeUrl(s.p) : directionsUrl(s.p))} /></Row>
                      {s.resume && <T bold>Resume {stops[i - 1].p.name} after this stop. Finish around {clock(s.leave + s.resume.back + s.resume.remaining)}.</T>}
                      {next?.resume && <T bold>Pause along the way for {next.p.name}{next.travelFromPrev ? `, about ${next.travelFromPrev} min off the route` : ''}.</T>}
                      {next && !next.resume && <Muted>{next.travelFromPrev} min {{ walk: 'on foot', transit: 'by foot or transit', car: 'by car' }[o.travel]} to {next.p.name}{free >= 15 ? `, with ${near(free)} to wander` : ''}</Muted>}
                      {!next && plan.travelToEnd > 0 && <Muted>{plan.travelToEnd} min to {trip.endName}</Muted>}
                    </Col>
                  </Row>
                </View>
              );
            })}
          </View>
          <Row wrap><Button kind="quiet" icon={Plus} title="Add a stop" onPress={() => setAdding(true)} />{trip.own && <Button kind="plain" title="Put it in the best order" onPress={tidy} style={{ paddingHorizontal: 12 }} />}</Row>
          {extra}
          {fits}
          {ACCOUNTS && <Button kind="quiet" title={GOOGLE ? 'Check the ratings and hours' : 'Check the ratings'} onPress={() => router.push({ pathname: '/check/[id]', params: { id: trip.id } })} />}
          <Muted>Travel times are estimates, and walks use real streets once you update them. Check opening hours on Google Maps before you go; many of ours are typical, not confirmed.</Muted>
        </ScrollView>}
      </View>
      {wide && <View style={{ flex: 1, padding: 24, maxWidth: 760 }}>{map(height - 90 - inset.top)}</View>}
      <Sheet open={swap !== null} onClose={() => setSwap(null)} title={swap === null ? '' : `Instead of ${stops[swap]?.p.name}`}>
        {!options.length && <T>Nothing else fits that slot without breaking the rest of the day.</T>}
        {options.map((a) => <Press key={a.place.id} label={`Swap in ${a.place.name}`} onPress={() => { setNote(`Swapped in ${a.place.name}.${a.plan.travelTotal !== plan.travelTotal ? ` Travel is now ${near(a.plan.travelTotal)}.` : ''}`); put(a.plan); setSwap(null); }}><Row gap={12} style={{ paddingVertical: 8 }}><KindDot category={a.place.category} kind={a.place.kind} /><View style={{ flex: 1 }}><T v="item">{o.games?.[a.place.id] ? o.games[a.place.id].name + ' · ' + a.place.name : a.place.name}</T><Muted>{reasonFor(score, a.place)}. {near(a.plan.travelTotal)} total travel</Muted></View></Row></Press>)}
      </Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Change the day">{editing && <Edit trip={trip} onSave={(x, rebuild) => {
        setEditing(false);
        const opts = x.options, fresh = rebuild ? planDay({ ...input, options: opts, mustInclude: trip.must }) : null;
        if (fresh) { setNote('Here’s a new day with those details.'); put(fresh, { ...x, own: false, stays: {} }); return; }
        const neat = trip.own ? null : bestOrder(list, opts);
        if (rebuild) setNote('Nothing new fits those details, so we kept your stops.');
        if (neat) put(neat, x, true); else arrange(list, x);
      }} />}</Sheet>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a stop">{adding && <AddStop trip={trip} taken={list} onPick={add} />}</Sheet>
      <ShareSheet trip={trip} open={sharing} onClose={() => setSharing(false)} />
      <PlacePreview place={seen} open={!!seen} onClose={() => setPeek(null)} at={seenAt >= 0 ? { weekday: o.weekday, minutes: stops[seenAt].arrive } : undefined}
        reason={!seen ? undefined : seenAt >= 0 ? (friend ? friendNote(seen) : whys?.[seenAt]?.why) : reasonFor(score, seen)}
        action={!seen ? undefined : seenAt >= 0 ? { title: 'Get directions', onPress: () => openLink(seen.path ? routeUrl(seen) : directionsUrl(seen)) } : { title: 'Add to this day', onPress: () => { setPeek(null); add(seen); } }} />
    </View>
  );
}

function Edit({ trip, onSave }: { trip: Trip; onSave: (x: { title: string; options: DayOptions }, rebuild: boolean) => void }) {
  const [title, setTitle] = useState(trip.title), [o, setO] = useState(trip.options), was = LONG[trip.options.weekday];
  // "Friday in White Plains" follows the day, unless someone has named it themselves.
  const name = title.trim() || trip.title, x = { title: name === trip.title && name.startsWith(was) ? LONG[o.weekday] + name.slice(was.length) : name, options: o };
  return (
    <Col gap={20}>
      <Col gap={8}><T v="item">Name</T><Input label="Name of this day" value={title} onChangeText={setTitle} maxLength={60} /></Col>
      <DayDetails o={o} onChange={setO} />
      <Col gap={10}><Button title="Keep my stops" onPress={() => onSave(x, false)} /><Button kind="quiet" title="Suggest new stops" onPress={() => onSave(x, true)} /></Col>
    </Col>
  );
}
/** Anywhere in the city, with the places near the rest of the day first. */
function AddStop({ trip, taken, onPick }: { trip: Trip; taken: Place[]; onPick: (p: Place) => void }) {
  const [near, setNear] = useState(true), places = useMemo(() => placesIn(near ? trip.plan.areas : hoodsOf(trip.cityId).map((h) => h.id)).filter((p) => !taken.includes(p)), [near, trip, taken]), finder = useFinder(places);
  return <Col gap={14}><Row wrap><Chip title="Near this day" on={near} onPress={() => setNear(true)} /><Chip title="Anywhere here" on={!near} onPress={() => setNear(false)} /></Row><FinderBar finder={finder} /><FinderResults finder={finder} group={false} onPick={onPick} /></Col>;
}
