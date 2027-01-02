import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useFontScale } from '@/ui/look';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hood, hoodsOf, place, placesIn } from '@/data';
import { ACCOUNTS, GOOGLE } from '@/data/account';
import { addToCalendar, askToRemind, CAN_REMIND } from '@/data/reminders';
import { alternatives, bestOrder, insertAt, isMeal, layOut, leftFar, planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { BY, checkLine, count, earlyNote, span, wander, when, wrongWith } from '@/logic/day-pages';
import { dayConfidence, LEVEL_LABEL } from '@/logic/confidence';
import { hoursSource } from '@/logic/hours';
import { km } from '@/logic/geo';
import { placeScore, reasonFor } from '@/logic/score';
import { tagOf } from '@/config/tags';
import { phaseOf } from '@/logic/live-day';
import { nearbySwaps } from '@/logic/swaps';
import { useStreetRoutes } from '@/logic/street-route';
import { ConfidenceTag } from '@/features/confidence-tag';
import { DayFacts, DayNums, StopRow } from '@/features/day-card';
import { DayMap, FullMap } from '@/features/day-map';
import { useOwnScreen } from '@/features/day-view';
import { PartyFit, useParty } from '@/features/party';
import { DayNow } from '@/features/day-now';
import { PlacePreview } from '@/features/place-preview';
import { ShareSheet } from '@/features/share-sheet';
import { VoteEntry } from '@/features/vote-entry';
import { StopSheet } from '@/features/stop-sheet';
import { DayIntro, useWhy } from '@/features/why';
import type { Pin } from '@/ui/city-map';
import { DayDetails, LONG } from '@/features/day-details';
import { useDraftGuard, useGone } from '@/features/draft';
import { FinderBar, FinderResults, useFinder } from '@/features/finder';
import { KindDot } from '@/features/shared';
import { useEvidence, useScoreInput, useStatus, useStore, useTrip, type Trip } from '@/store';
import { useOpenVotes } from '@/store/votes';
import { usePageTitle } from '@/ui/page-title';
import type { Place } from '@/types';
import { PlanMap } from '@/features/plan-card';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Footprints, Globe, Heart, Info, ListOrdered, Maximize2, MoreHorizontal, Plus, Share2, Sparkles, Star, Trash2, Users, X, type LucideIcon } from '@/ui/icons';
import { Back, Button, Chip, Col, IconButton, Input, Muted, Page, Press, Row, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

export default function TripPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useTrip(id), gone = useGone(id), trip = now ?? gone, draft = useDraftGuard(id);
  usePageTitle(trip?.title);
  if (!trip) return <Page back><T v="title">No plan here</T><T>It wasn’t saved, or it’s on another device.</T><Button title="Plan a new day" onPress={() => router.replace('/plan')} /></Page>;
  return <Day trip={trip} draft={draft || !now} />;
}

/** iPhone can't open one sheet while another is still closing. */
const after = (f: () => void) => setTimeout(f, Platform.OS === 'web' ? 0 : 420);
type Panel = 'menu' | 'why' | 'before' | 'far' | 'finds' | 'suits' | 'guide' | 'edit' | 'add' | 'delete';

function Day({ trip, draft }: { trip: Trip; /** Not saved yet. */ draft: boolean }) {
  const t = useTheme(), { wide, gutter, height } = useLayout(), fontScale = useFontScale(), inset = useSafeAreaInsets(), save = useStore((s) => s.editTrip), keep = useStore((s) => s.saveTrip), remove = useStore((s) => s.removeTrip);
  const score = useScoreInput(trip.mode, trip.swipes, trip.view, { cuisines: trip.options.cuisines, company: trip.options.company, party: useParty(trip.party) }), evidence = useEvidence(), wants = useStore((s) => s.wants);
  const [active, setActive] = useState(trip.plan.stops[0].placeId), [open, setOpen] = useState<string | null>(null), [swapping, setSwapping] = useState(false), [panel, setPanel] = useState<Panel | null>(null), [note, setNote] = useState(''), [sharing, setSharing] = useState(false), [peek, setPeek] = useState<string | null>(null), [whole, setWhole] = useState(false);
  const status = useStatus(trip.hoodIds[0]);
  const { plan, options: o } = trip, { swap: ask } = useLocalSearchParams<{ swap?: string }>();
  useOwnScreen();
  const show = (id: string | null) => { setOpen(id); setSwapping(false); if (id) setActive(id); };
  // Sent back from the ratings check to replace one stop.
  useEffect(() => { if (!ask) return; const s = plan.stops.find((x) => x.placeId === ask); if (s) { setOpen(ask); setActive(ask); setSwapping(!s.game && !trip.must.includes(ask)); } router.setParams({ swap: undefined }); }, [ask, plan, trip.must]);
  const stops = plan.stops.map((s) => ({ ...s, p: place(s.placeId)! }));
  const input = useMemo(() => ({ places: [...new Set([...placesIn(trip.hoodIds).filter((p) => trip.swipes[p.id] !== 'dislike'), ...trip.plan.stops.map((s) => place(s.placeId)!) /* even one the map no longer lists */])], hoods: hoodsOf(trip.cityId).filter((h) => trip.hoodIds.includes(h.id)), scoreOf: (p: Place) => placeScore(score, p), options: trip.options }), [trip, score]);
  // A day we built follows its own rules, but a game's time can stop fitting when the day changes.
  const list = stops.map((s) => s.p), problem = stops.map((s) => (trip.own || s.game ? wrongWith(s, s.p, o) : []));
  // Once someone arranges the day themselves, their order stands and only the clock is worked out again.
  const arrange = (next: Place[], extra: Partial<Trip> = {}, opts: DayOptions = extra.options ?? o) => put(layOut(next, opts, extra.stays ?? trip.stays), { own: true, ...extra }, true);
  const at = open ? stops.findIndex((s) => s.placeId === open) : -1;
  const move = (i: number, by: number) => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; arrange(next); setActive(list[i].id); };
  const minutes = (i: number) => stops[i].leave - stops[i].arrive + (stops[i + 1]?.resume?.remaining ?? 0);
  const stay = (i: number, by: number) => arrange(list, { stays: { ...trip.stays, [list[i].id]: Math.max(15, minutes(i) + by) } });
  const add = (p: Place) => {
    const i = trip.own ? insertAt(list, p, o) : -1, neat = trip.own ? null : bestOrder([...list, p], o);
    // A neat fit keeps the day's own rules. Otherwise it goes in where it costs least, and any clash is shown.
    if (neat && neat.stops.length === list.length + 1) put(neat, {}, true); else { const at = i < 0 ? insertAt(list, p, o) : i; arrange([...list.slice(0, at), p, ...list.slice(at)]); }
    setNote(`Added ${p.name}. Times updated.`); setPanel(null); setActive(p.id);
  };
  const others = () => { const out = list[at]; return input.places.filter((p) => p.kind !== 'stadium' && !list.includes(p) && !p.closedDays.includes(o.weekday) && plan.areas.includes(p.hoodId) && isMeal(p) === isMeal(out)).map((p) => ({ p, v: input.scoreOf(p) + (p.kind === out.kind ? 15 : 0) + (p.hoodId === out.hoodId ? 10 : 0) })).sort((a, b) => b.v - a.v).slice(0, 6).map(({ p }) => ({ place: p, plan: layOut(list.map((x, k) => (k === at ? p : x)), o, trip.stays) })); };
  const looking = at >= 0 && swapping, neatSwaps = !looking || trip.own ? [] : alternatives(plan, at, input), swaps = !looking ? [] : neatSwaps.length ? neatSwaps : others();
  // Three to tap straight away, close by and with the rest of the day left alone.
  const near = useMemo(() => (at < 0 || stops[at].game || trip.must.includes(stops[at].placeId) ? [] : nearbySwaps({ stops: list, at, places: placesIn(hoodsOf(trip.cityId).map((h) => h.id)).filter((p) => trip.swipes[p.id] !== 'dislike'), scoreOf: input.scoreOf, options: o, stays: trip.stays })), [at, input]); // eslint-disable-line react-hooks/exhaustive-deps
  const liked = Object.entries(trip.swipes).filter(([, x]) => x === 'like').map(([k]) => place(k)).filter((p): p is Place => !!p);
  const far = trip.guide ? undefined : leftFar(plan, liked).find((p) => !trip.later.includes(p.id));
  const put = (plan: Plan, extra: Partial<Trip> = {}, still = false) => { save({ ...trip, plan, ...extra }); if (!still) setActive(plan.stops[0].placeId); };
  const drop = (i: number) => {
    const id = stops[i].placeId, left = list.filter((_, k) => k !== i), must = trip.must.filter((m) => m !== id);
    // A game that's been taken out shouldn't come back the next time the day is built.
    const { [id]: _, ...games } = o.games ?? {}, options = stops[i].game ? { ...o, games } : o, next = trip.own ? null : bestOrder(left, options);
    setNote(`${stops[i].game?.name ?? stops[i].p.name} is out. Times updated.`); show(null);
    if (next) put(next, { must, options }); else { arrange(left, { must, options }); setActive(left[0].id); }
  };
  const around = (p: Place) => {
    const next = planDay({ ...input, mustInclude: [...new Set([...trip.must, p.id])] });
    if (next?.stops.some((s) => s.placeId === p.id)) { setNote(`Rebuilt the day around ${p.name}.`); put(next, { must: [...new Set([...trip.must, p.id])], own: false, stays: {} }); } else { setNote(`We couldn’t fit ${p.name} into these hours. Saved for another trip.`); save({ ...trip, later: [...trip.later, p.id] }); }
    setPanel(null);
  };
  const tidy = () => { const next = bestOrder(list, o); if (next) { setNote('Put in the best order.'); put(next, { own: false, stays: {} }); } else setNote('No order makes every opening time work, so we left yours alone.'); setPanel(null); };
  const friend = trip.from ? score.world.user(trip.from) : undefined;
  const friendNote = (p: Place) => { const x = score.world.ratings(p.id).find((y) => y.userId === trip.from); return x ? `${friend!.name} gave this a ${x.score.toFixed(1)}` : reasonFor(score, p); };
  const total = (a: string) => stops.filter((s) => s.p.hoodId === a).length;
  const main = [...plan.areas].sort((a, b) => total(b) - total(a))[0], rest = plan.areas.filter((a) => a !== main).map((a) => hood(a).name);
  const likedHere = liked.filter((p) => plan.areas.includes(p.hoodId)).length;
  const why = `${rest.length ? `Mostly ${hood(main).name}, with ${rest.join(' and ')} close by` : `All in ${hood(main).name}`}. ${likedHere ? `${likedHere === liked.length ? (likedHere === 1 ? 'The place' : `All ${likedHere} places`) : `${likedHere} of the ${liked.length} places`} you liked ${likedHere === 1 ? 'is' : 'are'} around there.` : 'It has the best run of places for you.'}`;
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
  // Only for a day we built. Someone who took stops out knows why it's short.
  const hoursLine = checkLine(plan, place), once = hoursLine === 'Check hours before you go.', early = [trip.own || trip.guide || trip.from ? undefined : earlyNote(plan, o), once && hoursLine].filter(Boolean).join(' ');
  const seen = peek ? place(peek) : undefined, hours = when(o), big = fontScale >= 1.35;
  const voting = useOpenVotes().votes.some((v) => v.starting && v.tripId === trip.id);
  const mine = (id: string) => (trip.must.includes(id) ? `Must-see · ${trip.pickedBy?.[id] || 'Me'}` : undefined);
  const title: Record<Panel, string> = { menu: trip.title, why: 'Why this day', before: 'Before you go', far: far ? `You liked ${far.name}` : '', finds: 'If you have time', suits: 'Who it suits', guide: 'Who can see it', edit: 'Change the day', add: 'Add a stop', delete: 'Delete this plan?' };
  const row = (Icon: LucideIcon, name: string, under: string, go: () => void) => <Press key={name} label={under ? `${name}. ${under}` : name} onPress={go} style={{ minHeight: 54, paddingVertical: 6, borderTopWidth: 1, borderColor: t.c.line }}><Row gap={12}><Icon size={19} color={t.c.ink} strokeWidth={2.4} /><View style={{ flex: 1 }}><T bold>{name}</T>{!!under && <Muted>{under}</Muted>}</View><ChevronRight size={16} color={t.c.muted} strokeWidth={2.4} /></Row></Press>;
  const views: Record<Panel, () => ReactNode> = {
    menu: () => <>
      <Muted>{hours.day}, {hours.hours}.{trip.startName ? ` Starts from ${trip.startName}.` : ''}{trip.endName ? ` Ends near ${trip.endName}.` : ''}{friend ? ` From ${friend.name}’s guide. This copy is yours to change.` : ''}{trip.sharedBy ? ` The sender signed this “${trip.sharedBy}”. This copy is yours to change.` : ''}{draft ? ' Not saved yet.' : ''}</Muted>
      {!friend && <VoteEntry trip={trip} onOpen={() => setPanel(null)} />}
      <View>
        {row(Info, 'Why this day', sure && !friend ? LEVEL_LABEL[sure.level] : '', () => setPanel('why'))}
        {far && row(Heart, `You liked ${far.name}`, 'It’s off today’s route', () => setPanel('far'))}
        {!!finds.length && row(Sparkles, 'If you have time', `${count(finds.length, 'find')} near the route`, () => setPanel('finds'))}
        {row(Footprints, 'Before you go', slower >= 5 ? `Walks are about ${slower} min longer on real streets` : 'Travel times and opening hours', () => setPanel('before'))}
        {ACCOUNTS && row(Star, GOOGLE ? 'Check the ratings and hours' : 'Check the ratings', '', () => { setPanel(null); setTimeout(() => router.push({ pathname: '/check/[id]', params: { id: trip.id } }), 0); })}
        {!draft && !!o.date && phaseOf(trip) !== 'over' && (CAN_REMIND
          ? row(Bell, trip.remind ? 'Stop reminding me' : 'Remind me when to leave', trip.remind ? 'Reminders are on for this day' : 'A nudge before each stop, and an hour before a game or show', () => { setPanel(null); if (trip.remind) { save({ ...trip, remind: undefined }); setNote('Reminders are off.'); } else void askToRemind().then((ok) => { if (ok) save({ ...trip, remind: true }); setNote(ok ? 'We’ll remind you when it’s time to go.' : 'Notifications are off for Locus. Turn them on in your phone’s settings.'); }); })
          : row(Bell, 'Add it to your calendar', 'Every stop, with a reminder before it’s time to leave', () => { setPanel(null); addToCalendar(trip, place); }))}
        {row(CalendarDays, 'Change the name, day, time or budget', '', () => setPanel('edit'))}
        {trip.own && row(ListOrdered, 'Put the stops in the best order', '', tidy)}
        {!!trip.party?.length && row(Users, 'Who it suits', ['You', ...trip.party.flatMap((id) => score.world.user(id)?.name ?? [])].join(', '), () => setPanel('suits'))}
        {trip.guide && row(Globe, trip.guide === 'public' ? 'Public guide' : 'Private guide', 'Change who can see it', () => setPanel('guide'))}
        {!draft && row(Trash2, 'Delete this plan', '', () => setPanel('delete'))}
      </View>
    </>,
    why: () => <><DayIntro plan={plan} options={o} />{!friend && <T>{why}</T>}{sure && !friend && <Row gap={12} style={{ alignItems: 'flex-start' }}><ConfidenceTag c={sure} /><Muted style={{ flex: 1 }}>{sure.why}</Muted></Row>}<DayFacts plan={plan} /></>,
    before: () => <>
      {slower >= 5 && <Col gap={8} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 14 }}><T>Following real streets, the walking takes about {slower} min longer than we planned.</T><Button title="Update the times" onPress={() => { put(layOut(list, o, trip.stays), {}, true); setNote('Times now use real street distances.'); setPanel(null); }} /></Col>}
      <T>Travel times are estimates, and walks use real streets once you update them. Check opening hours on Google Maps before you go; many of ours are typical, not confirmed.</T>
    </>,
    delete: () => <><T>It can’t be undone.</T><Button icon={Trash2} title="Delete the plan" onPress={() => { setPanel(null); remove(trip.id); setTimeout(() => router.replace(trip.guide ? '/profile' : '/plan'), 0); }} /><Button kind="quiet" title="Keep it" onPress={() => setPanel(null)} /></>,
    far: () => far && <><T>{hood(far.hoodId).name} is off today’s route.</T><Button title="Build the day around it" onPress={() => around(far)} /><Button kind="quiet" title="Save for another trip" onPress={() => { save({ ...trip, later: [...trip.later, far.id] }); setPanel(null); setNote(`Saved ${far.name} for another trip.`); }} /></>,
    finds: () => <><Muted>Near the route, not in the plan. They’re the small pins on the map.</Muted>{finds.map((p) => <Press key={p.id} label={`Look at ${p.name}`} onPress={() => { setPanel(null); after(() => setPeek(p.id)); }}><Row gap={12} style={{ paddingVertical: 6 }}><KindDot category={p.category} kind={p.kind} size={38} /><View style={{ flex: 1 }}><T bold>{p.name}</T><Muted lines={1}>{wants.includes(p.id) ? 'On your Want to go list' : reasonFor(score, p)}</Muted></View></Row></Press>)}</>,
    suits: () => trip.party && <PartyFit places={list} party={trip.party} />,
    guide: () => <><Row wrap><Chip title="Private guide" on={trip.guide === 'private'} onPress={() => save({ ...trip, guide: 'private' })} /><Chip title="Public guide" on={trip.guide === 'public'} onPress={() => save({ ...trip, guide: 'public' })} /></Row><Muted>By {score.world.user('me')!.name}, {status.label} in {hood(trip.hoodIds[0]).name}</Muted></>,
    edit: () => <Edit trip={trip} onSave={(x, rebuild) => {
      setPanel(null);
      const opts = x.options, fresh = rebuild ? planDay({ ...input, options: opts, mustInclude: trip.must }) : null;
      if (fresh) { setNote('Here’s a new day with those details.'); put(fresh, { ...x, own: false, stays: {} }); return; }
      const neat = trip.own ? null : bestOrder(list, opts);
      if (rebuild) setNote('Nothing new fits those details, so we kept your stops.');
      if (neat) put(neat, x, true); else arrange(list, x);
    }} />,
    add: () => <AddStop trip={trip} taken={list} onPick={add} />,
  };
  const deep = !!panel && panel !== 'menu' && panel !== 'add', travel = BY[o.travel];
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: t.c.bg, paddingTop: inset.top }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: gutter, paddingVertical: 6 }}><Back label="Plans" /><Row><IconButton size={44} icon={Share2} label="Share this plan" onPress={() => setSharing(true)} /><IconButton size={44} icon={MoreHorizontal} label="More about this plan" onPress={() => setPanel('menu')} /></Row></Row>
        {/* Above the list, so it's seen however far down they are. */}
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: gutter }}>{!!note && <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: 14, paddingLeft: 14, marginBottom: 6 }}><Row style={{ justifyContent: 'space-between' }}><T v="small" bold style={{ flex: 1, paddingVertical: 8 }}>{note}</T><Press label="Dismiss" onPress={() => setNote('')} style={{ alignItems: 'center' }}><X size={16} color={t.c.ink} /></Press></Row></View>}</View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 20, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
          <T v="title" style={{ fontSize: 28 }}>{trip.title}</T>
          {voting && <VoteEntry trip={trip} />}
          <DayNow trip={trip} input={input} onStay={(i) => { stay(i, 15); setNote('15 more minutes. Times updated.'); }} onDry={(next, n) => { put(next, {}, true); setNote(`Swapped ${count(n, 'stop')} for somewhere dry. Times updated.`); }} />
          {!wide && (big ? <Button kind="quiet" icon={Maximize2} title="Open the map" onPress={() => setWhole(true)} style={{ minHeight: 44, marginTop: 10 }} /> : <DayMap streets plan={plan} height={Math.round(Math.max(120, Math.min(190, height * 0.19)))} onOpen={() => setWhole(true)} label="Open the map of this day" style={{ marginTop: 10 }} />)}
          <DayNums plan={plan} options={o} big={big} />
          {!!early && <Muted style={{ fontSize: 13, lineHeight: 17, paddingHorizontal: 4, paddingTop: 7 }}>{early}</Muted>}
          <View style={{ paddingHorizontal: 7, paddingTop: 5 }}>
            {stops.map((s, i) => {
              const next = stops[i + 1], free = wander(s, next);
              const hop = next ? (next.resume ? `Pause along the way${next.travelFromPrev ? `, ${next.travelFromPrev} min off the route` : ''}` : `${next.travelFromPrev} min ${travel}${free >= 15 ? `, then ${span(free)} to wander` : ''}`) : plan.travelToEnd > 0 ? `${plan.travelToEnd} min to ${trip.endName ?? 'your finish'}` : '';
              return <View key={s.placeId}><StopRow stop={s} i={i} last={!hop} options={o} big={big} note={mine(s.placeId)} check={once ? 'shows' : true} wrong={problem[i]} onPress={() => show(s.placeId)} />{!!hop && <View style={{ marginLeft: 14, borderLeftWidth: 2, borderColor: t.c.line, paddingLeft: 23, paddingVertical: 1 }}><Muted style={{ fontSize: 13, lineHeight: 18 }}>{s.resume && stops[i - 1] ? `Back to ${stops[i - 1].p.name} for ${span(s.resume.remaining)}. ` : ''}{hop}</Muted></View>}</View>;
            })}
          </View>
        </ScrollView>
        <Row gap={8} style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: Math.max(14, inset.bottom), width: '100%', maxWidth: 720, alignSelf: 'center' }}><Button kind="quiet" icon={Plus} title="Add a stop" onPress={() => setPanel('add')} style={{ flex: 1, paddingHorizontal: 12 }} />{draft && <Button title="Save plan" onPress={() => { keep(trip); setNote('Saved to your plans.'); }} style={{ flex: 1 }} />}</Row>
      </View>
      {wide && <View style={{ flex: 1, padding: 24, maxWidth: 760 }}><PlanMap plan={plan} height={height - 90 - inset.top} active={active} select={setActive} streets travel={o.travel} extras={extras} onExtra={setPeek} /></View>}
      <StopSheet plan={plan} options={o} index={at < 0 ? null : at} onIndex={(i) => show(stops[i].placeId)} onClose={() => show(null)} wrong={problem[at]} note={open ? mine(open) : undefined}
        why={at < 0 ? undefined : friend ? friendNote(list[at]) : whys?.[at]?.why}
        edit={at < 0 ? undefined : { minutes: minutes(at), stay: (by) => stay(at, by), move: (by) => move(at, by), remove: stops.length > 1 ? () => drop(at) : undefined, must: trip.must.includes(open!), near, swapping, setSwapping, swaps,
          swapNote: (x) => `${reasonFor(score, x.place)}. ${span(x.plan.travelTotal)} of travel in total`,
          swap: (x) => { setNote(`Swapped in ${x.place.name}.${x.plan.travelTotal !== plan.travelTotal ? ` Travel is now ${span(x.plan.travelTotal)}.` : ''}`); put(x.plan, {}, true); show(null); setActive(x.place.id); } }} />
      <Sheet open={!!panel} onClose={() => setPanel(null)} title={panel ? title[panel] : ''}>{panel && <>{deep && <View style={{ alignItems: 'flex-start', marginTop: -10 }}><Button kind="plain" icon={ChevronLeft} title="Back" onPress={() => setPanel('menu')} /></View>}{views[panel]()}</>}</Sheet>
      <FullMap open={whole} onClose={() => setWhole(false)} title={trip.title} plan={plan} options={o} extras={extras} active={active} select={setActive} onExtra={(id) => { setWhole(false); after(() => setPeek(id)); }} />
      <ShareSheet trip={trip} open={sharing} onClose={() => setSharing(false)} />
      <PlacePreview place={seen} open={!!seen} onClose={() => setPeek(null)} reason={seen && reasonFor(score, seen)} action={seen && { title: 'Add to this day', onPress: () => { setPeek(null); add(seen); } }} />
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
