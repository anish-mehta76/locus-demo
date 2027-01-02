import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COMPANY } from '@/config/company';
import { CITIES, city, hood, hoodsOf, inCity, isArea, place, placesIn, warmCity } from '@/data';
import { EVENTS } from '@/data/account';
import { LONG } from '@/features/day-details';
import { hidden, DayPager, type Way } from '@/features/day-pager';
import { useOwnScreen } from '@/features/day-view';
import { Booking } from '@/features/booking';
import { openDraft } from '@/features/draft';
import { FoodPicker } from '@/features/food-picker';
import { FriendGuides } from '@/features/friend-guides';
import { GroupPicks } from '@/features/group-picks';
import { defaultOptions, travelFor } from '@/features/guide';
import { PartyPicker } from '@/features/party';
import { PlanCards } from '@/features/plan-cards';
import { useCityLoad, useDays, type Answers, type Question } from '@/features/plan-day';
import { PlanMap, Shrinks, type Asking } from '@/features/plan-map';
import { BudgetPick, Choice, Marks, MODES, SAY, ScopePick, Sentence, TastePick, TravelPick, WhenBox } from '@/features/plan-parts';
import { useStages, type Stage } from '@/features/plan-stages';
import { WhereList, WhereStart } from '@/features/plan-where';
import { cityCuisines } from '@/logic/cuisine';
import { dayConfidence } from '@/logic/confidence';
import { todayIn, weekdayOf } from '@/logic/game-months';
import { answerGame, gameId, passedOn, zoneFor, type Game } from '@/logic/games';
import { km } from '@/logic/geo';
import { strongAreas, type DayOptions } from '@/logic/itinerary';
import { defaultScope, gameNotes, gamesAhead, type Choice as Suggested } from '@/logic/options';
import { defaultDay, hoursOn, lastTime, quickDays } from '@/logic/plan-start';
import { dayWord, sentence, spoken, type WordKey } from '@/logic/plan-words';
import { canSee } from '@/logic/ratings';
import { placeScore } from '@/logic/score';
import { useEvidence, useStore, useViewLabel, useWorld, type Trip } from '@/store';
import type { Company, Place } from '@/types';
import { Bike, CalendarDays, ChevronLeft, Heart, House, MapPin, Sparkles, Star, Ticket, Users, Utensils } from '@/ui/icons';
import { Button, Chip, Col, IconButton, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { TAB_SPACE, useLayout, useTheme } from '@/ui/theme';
import { useTyping } from '@/ui/use-typing';
import { USMap } from '@/ui/us-map';

const WEB = Platform.OS === 'web', NONE: string[] = [], FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
type Panel = 'when' | 'add' | 'budget' | 'travel' | 'scope' | 'taste' | 'guides';
const TITLE: Record<Panel, string> = { when: 'When', add: 'Add what?', budget: 'Budget per person', travel: 'Getting around', scope: 'How much to see', taste: 'Whose idea of fun?', guides: 'From your friends' };
const ASK: Record<Exclude<Question, 'done'>, string> = { when: 'When?', who: 'Who’s it for?', friends: 'Which friends?', food: 'What are you in the mood for?' };
const mix = (a: number, b: number, k: number) => { 'worklet'; return a + (b - a) * k; };
const part = (x: number, from: number, to: number) => { 'worklet'; return Math.max(0, Math.min(1, (x - from) / (to - from))); };
function OwnScreen() { useOwnScreen(); return null; }

/**
 * Planning a day, on one screen: where, then a sentence that grows as it's answered, then a map, then the days.
 * Links open it with a city already chosen: `hood` stays in one neighborhood, and `around` builds the day on one place.
 */
export default function Plan() {
  const { to: asked, hood: inHood, around } = useLocalSearchParams<{ to?: string; hood?: string; around?: string }>();
  const linked = CITIES.some((x) => x.id === asked) ? asked : undefined; // a mistyped link starts blank too
  const s = useStore(), t = useTheme(), { wide, gutter } = useLayout(), inset = useSafeAreaInsets(), still = useStill(), world = useWorld(), viewLabel = useViewLabel(), typing = useTyping(), evidence = useEvidence();
  const home = city(hood(s.homeHood).cityId), { stage, go, back } = useStages(linked ? 'say' : 'where');

  const fresh = (id: string, only?: string[], must: string[] = NONE): Answers => {
    const last = lastTime([...(s.draft ? [s.draft] : []), ...s.trips], (f) => world.friendIds.has(f) && canSee(world, f)), scope = only ? 'one' as const : defaultScope(km(home, city(id)), city(id).hoodCount);
    return {
      o: { ...defaultOptions(id), ...defaultDay(id), scope, ...(last && { company: last.company, budget: last.budget, ...(last.cuisines.length && { cuisines: last.cuisines }) }) },
      tone: last ? { ...((last.company || last.party.length) && { who: 'kept' }), ...(last.cuisines.length && { food: 'kept' }), ...(last.budget !== 'medium' && { budget: 'kept' }) } : {},
      q: 'when', ret: null, last, mode: 'mix', useView: false, areas: only?.length ? only : null, swipes: {}, party: last?.party ?? NONE, pickedBy: {}, must, bookings: {}, games: {}, added: [], from: null, to: null, seed: 0,
    };
  };
  const [dest, setDest] = useState(linked ?? '' /* none until they pick one */), [town, setTown] = useState<string>(), [a, setA] = useState<Answers>(() => fresh(linked ?? home.id, inHood ? [inHood] : undefined, around ? [around] : NONE));
  /** Any change starts again from the first of the days. */
  const put = (p: Partial<Answers>) => setA((x) => ({ ...x, seed: 0, ...p })), setO = (p: Partial<DayOptions>, tone: Answers['tone'] = {}) => setA((x) => ({ ...x, seed: 0, o: { ...x.o, ...p }, tone: { ...x.tone, ...tone } }));
  const { o, q } = a, c = city(dest || home.id), id = c.id, date = o.date!, today = todayIn(id);
  const [keep, setKeep] = useState(true), [panel, setPanel] = useState<Panel | null>(null), [asking, setAsking] = useState<Asking>('main');

  // ---- moving between the steps. The one being left stays drawn until the move is over.
  const [box, setBox] = useState({ w: 0, h: 0 }), [seen, setSeen] = useState<Stage>(stage), [ghost, setGhost] = useState<Stage | null>(null);
  if (seen !== stage) { setSeen(stage); setGhost(seen); if (panel) setPanel(null); }
  const showing = (...x: Stage[]) => x.includes(stage) || (!!ghost && x.includes(ghost)), resting = !ghost && seen === stage;
  const page = useSharedValue(linked ? 1 : 0), open = useSharedValue(0), top = useSharedValue(0), map = useSharedValue(0), day = useSharedValue(0), veil = useSharedValue(0), was = useRef<Stage>(stage);
  const [listing, setListing] = useState<{ state?: string; note?: string } | null>(null), listed = !!listing, high = listing?.state ? Math.round(box.h * 0.46) : Math.max(inset.top + 72, Math.round(box.h * 0.22));
  useEffect(() => {
    const from = was.current;
    was.current = stage;
    if (from === stage) return;
    const far = from === 'where' || stage === 'where', time = still ? MOTION.base : far ? MOTION.glide : MOTION.shift, over = (x: Stage) => x === 'day' || x === 'swipe', ease = { duration: time, easing: MOTION.inOut };
    // With less motion, each step fades in and nothing travels.
    if (still) { veil.value = 1; veil.value = withTiming(0, { duration: time, reduceMotion: ReduceMotion.Never }); }
    page.value = withTiming(stage === 'where' ? 0 : 1, ease);
    day.value = withTiming(over(stage) ? 1 : 0, ease);
    if (!over(stage)) { const m = stage === 'map' ? 1 : 0; map.value = over(from) ? m : withTiming(m, ease); }
    const end = setTimeout(() => { setGhost(null); if (stage !== 'where') { setListing(null); open.value = 0; } }, time + 40);
    return () => clearTimeout(end);
  }, [stage, still, page, day, map, veil, open]);
  useEffect(() => { if (stage !== 'where') return; if (listed) top.value = open.value ? withTiming(high, { duration: MOTION.slow, easing: MOTION.out }) : high; open.value = withTiming(listed ? 1 : 0, { duration: MOTION.slow, easing: MOTION.out }); }, [listed, high, stage, open, top]);

  // ---- the city. Reading one in can take a moment, so it waits for the move to finish.
  const { data, failed, retry } = useCityLoad(dest, stage !== 'where' && (resting || !WEB)), ready = !!data;
  useEffect(() => {
    if (!data) return;
    const all = hoodsOf(id), h = town && all.find((x) => x.name.toLowerCase() === town.toLowerCase()), have = new Set(cityCuisines(data.places));
    if (town) setTown(undefined);
    setA((x) => {
      const cuisines = x.o.cuisines?.filter((k) => have.has(k));
      // Searching for a town inside a bigger area means that town, not the whole area.
      return { ...x, ...(h && { areas: [h.id] }), must: x.must.filter((m) => place(m)), o: { ...x.o, cuisines: cuisines?.length ? cuisines : undefined, ...(town && !h && { scope: 'near' as const }) } };
    });
    // Once for each city that opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const choose = (next: string, inTown?: string) => {
    if (ghost || stage !== 'where') return;
    Keyboard.dismiss();
    if (WEB) warmCity(next);
    // The same city again keeps everything they said.
    if (next !== dest || inTown) { setDest(next); setTown(inTown); setA(fresh(next, inTown ? [] : undefined)); setAsking('main'); }
    go('say');
  };

  const d = useDays(id, ready, a, ready && (stage !== 'say' ? stage !== 'where' : q === 'done'), resting && (stage === 'map' || stage === 'day'));
  const { score, hoods, added, liked, choices, done, dealt } = d;
  // Light up the neighborhoods that suit this person. It takes a moment in a big city, so the map comes first.
  const [best, setBest] = useState<string[]>(NONE), planned = choices.length > 0;
  useEffect(() => {
    if (stage !== 'map' || !ready || !resting || planned) return;
    const wait = setTimeout(() => { const all = hoodsOf(id); setBest(strongAreas(placesIn(all.map((h) => h.id)), all, (p) => placeScore(score, p), Math.min(5, Math.ceil(all.length / 3))).map((h) => h.id)); }, 700);
    return () => clearTimeout(wait);
  }, [stage, ready, resting, planned, id, score]);

  // ---- answers
  const next = () => setA((x) => ({ ...x, q: x.ret ?? (x.last ? 'done' : ({ when: 'who', who: 'food', friends: 'food', food: 'done', done: 'done' } as const)[x.q]), ret: null, tone: { ...x.tone, day: x.tone.day ?? 'guess' } }));
  const hoursFor = (to: string) => (a.tone.hours === 'set' || a.added.some((g) => g.date === to) ? {} : hoursOn(id, to));
  const setDay = (to: string) => setO({ date: to, weekday: weekdayOf(to), ...hoursFor(to) }, { day: 'set' });
  const addGame = (g: Game, on: boolean) => setA((x) => { const rest = x.added.filter((y) => gameId(y) !== gameId(g) && !(y.venue === g.venue && y.date === g.date)); return { ...x, seed: 0, added: on ? [...rest, g] : rest, tone: { ...x.tone, day: 'set' } }; });
  const setWho = (company?: Company) => { setA((x) => ({ ...x, seed: 0, o: { ...x.o, company }, party: company === 'solo' ? NONE : x.party, tone: { ...x.tone, who: 'set' } })); };
  const setParty = (party: string[]) => setA((x) => ({ ...x, seed: 0, party, o: { ...x.o, company: party.length ? (x.o.company === 'solo' || !x.o.company ? (party.length > 1 ? 'group' : undefined) : x.o.company) : x.o.company === 'group' ? undefined : x.o.company }, tone: { ...x.tone, who: 'set' } }));
  const setAreas = (areas: string[] | null) => put({ areas: areas?.length ? areas : null });
  const pickHood = useCallback((h: string) => setA((x) => {
    const on = x.areas ?? [];
    if (on.includes(h)) return { ...x, seed: 0, areas: on.length > 1 ? on.filter((y) => y !== h) : null };
    return on.length && x.o.scope === 'near' ? { ...x, seed: 0, areas: [...on, h] } : { ...x, seed: 0, areas: [h], o: { ...x.o, scope: 'one' } };
  }), []);
  const setMust = (ids: string[], names: Record<string, string>) => setA((x) => {
    const at = new Set(ids.map((m) => place(m)!.hoodId));
    return {
      ...x, seed: 0, must: ids, pickedBy: names, bookings: Object.fromEntries(ids.map((m) => [m, x.bookings[m]])), swipes: Object.fromEntries(Object.entries(x.swipes).filter(([m]) => !ids.includes(m))),
      o: at.size > 1 && x.o.scope === 'one' ? { ...x.o, scope: hoods.length > 3 ? 'city' : 'near' } : x.o, areas: x.areas?.length && [...at].some((h) => !x.areas!.includes(h)) ? null : x.areas,
    };
  });
  const swipeNow = () => { put({ swipes: {}, games: Object.fromEntries(Object.entries(a.games).filter(([, x]) => x.swipe === 'dislike')) }); go('swipe'); };
  const toMap = (what: Asking) => { setAsking(what); setPanel(null); go('map'); };
  const word = (k: WordKey) => {
    if (k === 'day' || k === 'hours' || k === 'game') setPanel('when');
    else if (k === 'who' || k === 'food') setA((x) => ({ ...x, ret: x.q === 'done' ? 'done' : x.ret ?? x.q, q: k === 'food' ? 'food' : x.party.length ? 'friends' : 'who' }));
    else if (k === 'start' || k === 'end' || k === 'must') toMap(k);
    else setPanel(k);
  };
  const stepBack = () => {
    if (a.ret) { put({ q: a.ret, ret: null }); return; }
    if (q === 'when') back(); else put({ q: a.last ? 'when' : ({ who: 'when', friends: 'who', food: a.party.length ? 'friends' : 'who', done: 'food' } as const)[q] });
  };
  const goStage = (x: 'say' | 'map' | 'day') => { if (x === 'say') put({ q: 'done', ret: null, seed: a.seed, tone: { ...a.tone, day: a.tone.day ?? 'guess' } }); else if (!a.tone.day) setO({}, { day: 'guess' }); if (x === 'map') setAsking('main'); go(x); };

  // ---- words
  const bits = sentence({
    where: inCity(c), cityName: c.name, today, date, day: a.tone.day ?? (q === 'when' ? undefined : 'guess'), all: q === 'done' || stage === 'map' || stage === 'day', friends: a.party.flatMap((f) => world.user(f)?.name ?? []), company: o.company, who: a.tone.who, cuisines: o.cuisines ?? NONE, food: a.tone.food, games: added,
    hours: o, hoursTone: a.tone.hours, start: a.from, end: a.to, must: a.must.length, areas: (d.areas ?? NONE).map((h) => hood(h).name), budget: o.budget, budgetTone: a.tone.budget, travel: o.travel, usualTravel: travelFor(id), scope: o.scope, scopeTone: a.tone.scope, mode: a.mode,
  });
  const ahead = d.checking ? `Checking for games${EVENTS ? ' and shows' : ''} that day…` : gamesAhead(dealt, d.venues.length > 0 && !!zoneFor(id) && d.failed, EVENTS);

  // ---- the days
  const pick = (x: Suggested) => {
    if (keep) Object.entries(a.swipes).forEach(([p, w]) => s.swipe(p, w));
    const single = x.plan.areas.length === 1 && d.scope === 'one';
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: `${LONG[o.weekday]} ${single ? `in ${hood(x.plan.areas[0]).name}` : inCity(c)}`, cityId: id, hoodIds: single ? x.plan.areas : [...new Set([...d.chosen, ...x.plan.areas])], mode: a.mode, options: { ...d.options, ...(x.surprise && { surprise: true }) }, startName: a.from?.name, endName: a.to?.name, swipes: { ...a.swipes, ...passedOn(a.games) }, view: a.useView ? s.view : undefined, must: a.must, pickedBy: a.pickedBy, later: [], plan: x.plan, ...(a.party.length && { party: a.party }) };
    openDraft(trip);
  };
  const changeWhen = (w: { date: string; weekday: number; start: number; end: number }) => { const moved = w.start !== o.start || w.end !== o.end; setO({ date: w.date, weekday: w.weekday, start: w.start, end: w.end, ...(!moved && w.date !== date && hoursFor(w.date)) }, { day: 'set', ...(moved && { hours: 'set' as const }) }); };
  const whenBox = <WhenBox key={`when${id}`} cityId={id} o={o} date={date} added={added} onChange={changeWhen} onGame={addGame} />;
  const scopePick = <ScopePick cityId={id} name={c.name} scope={o.scope} areas={a.areas} fixed={a.must.length > 0} onAreas={setAreas} onScope={(scope) => setA((x) => ({ ...x, seed: 0, o: { ...x.o, scope }, tone: { ...x.tone, scope: 'set' }, areas: scope === 'city' ? null : x.areas }))} />;
  const tastePick = <TastePick mode={a.mode} setMode={(mode) => put({ mode })}><Chip role="checkbox" title={`Rank by my current view: ${viewLabel}`} on={a.useView} onPress={() => put({ useView: !a.useView })} /><Chip role="checkbox" title="Learn from my swipes" on={keep} onPress={() => setKeep(!keep)} /></TastePick>;
  const mustBody = <Col gap={16}>
    <GroupPicks key={id} ready cityId={id} ids={a.must} owners={a.pickedBy} change={setMust} day={o} hoodIds={d.areas ?? undefined} score={score} />
    {ready && a.must.map((m) => { const venue = place(m); return venue?.kind === 'stadium' && <Booking key={m + date} venue={venue} day={o} booking={d.planned[m]?.tour ? d.planned[m] : undefined} lost={!!a.bookings[m] && !d.planned[m]?.tour} change={(value) => setA((x) => ({ ...x, seed: 0, bookings: { ...x.bookings, [m]: value } }))} />; })}
  </Col>;
  const foodPick = (bare: boolean) => data && <FoodPicker key={`food${id}`} bare={bare} name={c.name} places={data.places} party={a.party} value={o.cuisines ?? NONE} change={(cuisines) => setO({ cuisines: cuisines.length ? cuisines : undefined }, { food: 'set' })} />;
  const details = <Col gap={28}>
    {whenBox}
    <Col gap={8}><T v="item">Budget per person</T><BudgetPick o={o} set={(p) => setO(p, { budget: 'set' })} /></Col>
    <Col gap={8}><T v="item">Getting around</T><TravelPick o={o} set={setO} /></Col>
    <Col gap={8}><T v="item">How much do you want to see?</T>{scopePick}</Col>
    {foodPick(false)}
    <Col gap={4}><T v="item">Whose idea of fun?</T>{tastePick}</Col>
  </Col>;
  const pickOne = d.scope === 'one' && d.areas?.length !== 1 && !liked.length, whole = pickOne && !d.areas?.length && !a.must.length;
  const ways: Way[] = [
    { icon: Heart, title: 'Swipe to tune', note: 'A dozen cards, and the days change to suit', go: swipeNow },
    { icon: Star, title: 'Change the must-sees', note: a.must.length ? `${a.must.length} so far` : undefined, body: mustBody },
    { icon: MapPin, title: 'Change where it starts or ends', go: () => toMap('main') },
    ...(!a.must.length ? [{ icon: Users, title: 'Friends’ days', body: <FriendGuides cityId={id} picked={d.areas ?? undefined} columns={wide ? 2 : 1} /> }] : []),
  ];
  const sure = useMemo(() => (choices.length ? dayConfidence(score, choices[0].plan.stops.flatMap((x) => place(x.placeId) ?? []), evidence) : null), [choices, score, evidence]);

  // ---- where things sit, and how the panel becomes the page
  const { w, h } = box, [low, setLow] = useState(126), margin = Math.max(gutter, (w - 720) / 2), headY = inset.top + 70, dock = Math.max(4, inset.bottom);
  const rest = h - (wide ? 24 : TAB_SPACE + Math.max(0, inset.bottom - 12)) - low, side = wide ? 24 : 14, slab = wide ? 440 : w - side * 2;
  const panelStyle = useAnimatedStyle(() => {
    const p = page.value, k = open.value, out = 1 - p, wideNow = wide ? slab : mix(slab, w, k);
    return { left: mix(side, wide ? side : 0, k) * out, width: mix(wideNow, w, p) + Math.max(wide ? 0 : k, p), top: mix(rest, top.value, k) * out, bottom: mix(h - rest - low, 0, k) * out, borderTopLeftRadius: 28 * out, borderTopRightRadius: 28 * out, borderBottomLeftRadius: 28 * (1 - k) * out, borderBottomRightRadius: 28 * (1 - k) * out, opacity: 1 - map.value };
  });
  // The panel's title and the first words of the sentence share one spot, and travel together from the panel to the page.
  const titleStyle = useAnimatedStyle(() => {
    const p = page.value, k = open.value;
    return { opacity: 1 - part(p, 0.12, 0.42), transform: [{ translateX: mix(mix(side, wide ? side : 0, k) + 20, margin, p) }, { translateY: mix(mix(rest, top.value, k) + 18, headY + 5, p) - 10 * part(p, 0.12, 0.42) }, { scale: mix(1, SAY.size / 24, p) }] };
  });
  const wordsStyle = useAnimatedStyle(() => {
    const p = page.value, k = open.value, m = map.value, out = 1 - p;
    return { opacity: part(p, 0.4, 0.72) * (1 - part(m, 0, 0.6)), transform: [{ translateX: (mix(side, wide ? side : 0, k) + 20 - margin) * out + m * 40 }, { translateY: (mix(rest, top.value, k) + 14 - headY) * out + 12 * (1 - part(p, 0.4, 0.72)) - m * 58 }, { scale: mix(24 / SAY.size, 1, p) * (1 - 0.48 * m) }] };
  });
  const askStyle = useAnimatedStyle(() => ({ opacity: part(page.value, 0.72, 1) * (1 - part(map.value, 0, 0.35)) }));
  // What's asked rides up under the sentence, so the two never cross.
  const followStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (mix(rest, top.value, open.value) + 14 - headY) * (1 - page.value) + 20 * (1 - part(page.value, 0.72, 1)) }] }));
  const shortStyle = useAnimatedStyle(() => ({ opacity: (1 - part(open.value, 0, 0.5)) * (1 - part(page.value, 0, 0.22)) })), listStyle = useAnimatedStyle(() => ({ opacity: part(open.value, 0.4, 1) * (1 - part(page.value, 0, 0.22)) }));
  const dayStyle = useAnimatedStyle(() => ({ opacity: part(day.value, 0.45, 1), transform: [{ translateY: 28 * (1 - part(day.value, 0.45, 1)) }] })), veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const glide = useMemo(() => ({ to: dest && dest !== 'shanghai' ? { lat: city(dest).lat, lng: city(dest).lng } : undefined, by: page }), [dest, page]);
  const mark = useMemo(() => (s.onboarded ? { lat: home.lat, lng: home.lng, label: 'Home', say: `Plan a day ${inCity(home)}, your home city`, onPress: () => chooseNow.current(home.id) } : undefined), [s.onboarded, home]);
  const chooseNow = useRef(choose);
  useEffect(() => { chooseNow.current = choose; });
  const onCity = useCallback((x: string) => chooseNow.current(x), []), onState = useCallback((state: string) => setListing({ state }), []);
  const where = stage === 'where', say = stage === 'say', cover = listing?.state ? h - high : Math.max(0, h - rest);

  const asked1 = (answered: boolean, body: React.ReactNode) => (
    <Animated.View key={q} entering={still || !resting ? undefined : FadeInDown.duration(MOTION.slow)} style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{ASK[q as keyof typeof ASK]}</T>
        <Press label={answered ? 'Next' : `Skip. ${ASK[q as keyof typeof ASK]}`} onPress={next} style={answered ? { backgroundColor: t.c.action, borderRadius: t.pill, paddingHorizontal: 18 } : { alignItems: 'flex-end' }}><T v="small" bold color={answered ? t.c.onAction : t.c.muted}>{answered ? 'Next' : 'Skip'}</T></Press></Row>
      {body}
    </Animated.View>
  );
  const quick = quickDays(id), question = q === 'when' ? asked1(a.tone.day === 'set', <Row wrap>{quick.map((x) => <Chip key={x} title={dayWord(x, today)} on={a.tone.day === 'set' && x === date} onPress={() => { setDay(x); next(); }} />)}<Chip role="button" title={a.tone.day === 'set' && !quick.includes(date) ? dayWord(date, today) : 'Pick a date'} on={a.tone.day === 'set' && !quick.includes(date)} onPress={() => setPanel('when')} /></Row>)
    : q === 'who' ? asked1(!!a.tone.who, <Row wrap>{(Object.keys(COMPANY) as Company[]).map((k) => <Chip key={k} title={COMPANY[k].title} on={o.company === k} onPress={() => { setWho(k); next(); }} />)}<Chip role="button" title="With friends" on={a.party.length > 0} onPress={() => put({ q: 'friends' })} /></Row>)
    : q === 'friends' ? asked1(a.party.length > 0, <PartyPicker bare cityId={id} value={a.party} onChange={setParty} />)
    : q === 'food' ? asked1(!!o.cuisines?.length, foodPick(true) || (failed ? null : <Muted>Finding what {c.name} has to eat…</Muted>))
    : <Col gap={4} style={{ alignItems: 'flex-start' }}><Button kind="plain" title="+ Add" label="Add budget, travel, areas and more" onPress={() => setPanel('add')} />{!!ahead && (dealt.length && !d.checking ? <Press label={ahead} onPress={swipeNow}><T v="small" bold>{ahead}</T></Press> : <Muted>{ahead}</Muted>)}</Col>;
  const panels: Record<Panel, () => React.ReactNode> = {
    when: () => <>{!ready && <Muted>{failed ? `We couldn’t load ${c.name}, so games won’t show.` : 'Games will show in a moment.'}</Muted>}<View key={ready ? 'games' : 'none'}>{whenBox}</View><Button title="Done" onPress={closePanel} /></>,
    add: () => <View>
      {!o.company && !a.party.length && <Choice first icon={Users} title="Who’s coming" onPress={() => { setPanel(null); put({ q: 'who', ret: 'done' }); }} />}
      {!o.cuisines?.length && <Choice icon={Utensils} title="Food" onPress={() => { setPanel(null); put({ q: 'food', ret: 'done' }); }} />}
      <Choice icon={Ticket} title="Budget" line={{ low: 'About $60 each', medium: 'About $160 each', high: 'About $320 each' }[o.budget]} onPress={() => setPanel('budget')} />
      <Choice icon={Bike} title="Getting around" line={{ walk: 'On foot', transit: 'By transit', car: 'By car' }[o.travel]} onPress={() => setPanel('travel')} />
      <Choice icon={MapPin} title="How much to see" line={d.areas?.length ? `Around ${d.areas.map((x) => hood(x).name).join(', ')}` : { one: 'One neighborhood', near: 'A few close together', city: 'The whole city' }[o.scope ?? 'near']} onPress={() => setPanel('scope')} />
      <Choice icon={Sparkles} title="Whose idea of fun" line={MODES.find((m) => m.id === a.mode)!.title} onPress={() => setPanel('taste')} />
      <Choice icon={Star} title="Must-sees, start and end" onPress={() => toMap('main')} />
      <Choice icon={Heart} title="Swipe to tune" line="A dozen cards, and the days change to suit" onPress={() => { setPanel(null); swipeNow(); }} />
      {!a.must.length && <Choice icon={CalendarDays} title="Friends’ days" onPress={() => setPanel('guides')} />}
      <Choice icon={House} title="A different city" onPress={() => { setPanel(null); go('where'); }} />
    </View>,
    budget: () => <BudgetPick o={o} set={(p) => setO(p, { budget: 'set' })} />, travel: () => <TravelPick o={o} set={setO} />, scope: () => (ready ? scopePick : <Muted>Opening {c.name}…</Muted>), taste: () => tastePick,
    guides: () => (ready ? <FriendGuides cityId={id} picked={d.areas ?? undefined} /> : <Muted>Opening {c.name}…</Muted>),
  };
  const closePanel = () => { setPanel(null); if (panel === 'when' && say && q === 'when' && a.tone.day === 'set') next(); };
  const marks = (at: 'say' | 'day') => <Marks at={at} go={goStage} />;

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: t.c.bg }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox((x) => (width && height && (x.w !== width || x.h !== height) ? { w: width, h: height } : x)); }}>
      {!where && <OwnScreen />}
      {w > 0 && <>
        {showing('where') && <View {...hidden(!where)} style={FILL}><USMap blank cover={{ top: inset.top, bottom: cover }} height={h} state={listing?.state} onState={onState} onCity={onCity} cityLabel={(name) => `Plan a day in ${name}`} mark={mark} glide={glide} /></View>}
        {showing('map') && <View {...hidden(stage !== 'map')} style={FILL}><Shrinks day={day} height={h}>
          <PlanMap cityId={id} ready={ready} failed={failed} retry={retry} height={h} asking={asking} ask={setAsking} plan={choices[0]?.plan} done={done} o={o} score={score} from={a.from} to={a.to} onPoint={(role, x) => put(role === 'start' ? { from: x } : { to: x })} endsAt={added.length ? place(added[added.length - 1].venue)?.name : undefined}
            areas={d.areas} best={best} onHood={pickHood} must={a.must} mustBody={mustBody} line={spoken(bits)} onSentence={() => goStage('say')} onDay={() => goStage('day')} onBack={back} />
        </Shrinks></View>}

        {/* One panel: a card over the country, then the whole page. */}
        <View {...hidden(!where && !say)} pointerEvents={where || say ? 'box-none' : 'none'} style={FILL}>
          <Animated.View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: t.c.bg }, showing('where') && t.shadow, panelStyle]}>
            {showing('where') && <View {...hidden(!where)} style={{ flex: 1 }}>
              {!listing && <Animated.View style={[{ position: 'absolute', left: 16, right: 16, top: 60 }, shortStyle]} onLayout={(e) => setLow(Math.round(e.nativeEvent.layout.height) + 76)}><WhereStart onPick={choose} onSearch={(note) => setListing({ note })} /></Animated.View>}
              {listing && <Animated.View style={[{ flex: 1, marginTop: 60 }, listStyle]}><ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: wide ? 24 : TAB_SPACE + inset.bottom + 12 }}><WhereList state={listing.state} note={listing.note} onPick={choose} onClose={() => setListing(null)} /></ScrollView></Animated.View>}
            </View>}
          </Animated.View>
          {showing('where') && <Animated.View {...hidden(!where)} style={[{ position: 'absolute', left: 0, top: 0, transformOrigin: 'left top', pointerEvents: 'none' }, titleStyle]}><T v="title" style={{ fontSize: 24, lineHeight: 30 }}>Where’s the day?</T></Animated.View>}
          {!!dest && (!where || ghost === 'say') && <KeyboardAvoidingView {...hidden(!say)} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents={say ? 'box-none' : 'none'} style={FILL}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: headY, paddingBottom: 20, paddingHorizontal: margin }}>
              <Animated.View style={[{ transformOrigin: 'left top' }, wordsStyle]}><Sentence bits={bits} onWord={word} /></Animated.View>
              <Animated.View style={[{ marginTop: 26, gap: 16 }, askStyle, followStyle]}>
                {question}
                {failed && <Row gap={14} wrap><T v="small" bold>We couldn’t load {c.name}. Check your connection.</T><Button kind="plain" title="Try again" onPress={retry} /></Row>}
              </Animated.View>
            </ScrollView>
            <Animated.View style={[{ position: 'absolute', left: 12, top: inset.top + 6 }, askStyle]}><IconButton icon={ChevronLeft} label="Back" fill="transparent" onPress={stepBack} /></Animated.View>
            {!typing && <Animated.View style={[{ width: '100%', maxWidth: 720 + gutter * 2, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 8, paddingBottom: dock }, askStyle]}>
              <Row>{q === 'done' && <Button kind="quiet" title="Make my day" onPress={() => goStage('day')} style={{ flex: 1, paddingHorizontal: 10 }} />}<Button title={q === 'done' ? 'See the map' : 'Make my day'} onPress={() => goStage(q === 'done' ? 'map' : 'day')} style={{ flex: 1.1, paddingHorizontal: 10 }} /></Row>
              {marks('say')}
            </Animated.View>}
          </KeyboardAvoidingView>}
        </View>

        {showing('day', 'swipe') && <Animated.View style={[FILL, { backgroundColor: t.c.bg, pointerEvents: stage === 'day' || stage === 'swipe' ? 'auto' : 'none' }, dayStyle]}>
          {stage === 'swipe' || (stage !== 'day' && ghost === 'swipe') ? (!ready ? <View style={{ flex: 1, justifyContent: 'center' }}><Muted center>Opening {c.name}…</Muted></View> : <PlanCards checking={d.checking} chosen={d.chosen} hoods={hoods} must={a.must} o={o} score={score} dealt={dealt} added={added} keep={keep} setKeep={setKeep} onSwipe={(p, x) => setA((y) => { const g = answerGame(y, d.games, p, x); if (g) return { ...y, ...g }; const { [p]: _, ...others } = y.swipes; return { ...y, swipes: x ? { ...others, [p]: x } : others }; })} onDone={() => goStage('day')} onBack={back} />)
            : failed ? <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14 }}><T center>We couldn’t load {c.name}. Check your connection.</T><Button title="Try again" onPress={retry} /><Button kind="plain" title="Back" onPress={back} /></View>
            : <DayPager days={choices} done={done} options={{ ...d.options }} score={score} sure={sure} label={`Suggested days ${d.areas?.length === 1 && d.scope === 'one' ? `in ${hood(d.areas[0]).name}` : inCity(c)}`}
              resetKey={JSON.stringify([o, a.mode, a.useView && s.view, a.party, a.areas, a.swipes, a.must, a.bookings, a.from, a.to, a.seed, a.added.map(gameId)])} noteFor={(p: Place) => (a.must.includes(p.id) ? `Must-see · ${a.pickedBy[p.id] || 'Me'}` : undefined)}
              onPick={pick} onBack={back} details={details} ways={ways} notes={gameNotes(liked, choices.map((x) => x.plan), done, { ...o, end: Infinity })} none={a.must.length ? 'We couldn’t fit every pick. Check opening hours, distance and budget, or take one out.' : `Not enough is open, close together and in budget. A longer day, a bigger budget or a wider ${isArea(id) ? 'part of the area' : 'area'} usually fixes it.`}
              onMore={whole ? () => put({ seed: a.seed ? 0 : 8 }) : undefined} foot={marks('day')} />}
        </Animated.View>}
        {still && <Animated.View style={[FILL, { backgroundColor: t.c.bg, pointerEvents: 'none' }, veilStyle]} />}
      </>}
      <Sheet open={!!panel} onClose={closePanel} title={panel ? TITLE[panel] : ''}>{panel ? panels[panel]() : null}</Sheet>
    </View>
  );
}
