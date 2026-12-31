import { Booking } from '@/features/booking';
import { dateFor, fits, gameSlots, likedGame, priorityGames, schedule, todayInCity, zoneFor, type Game } from '@/logic/games';
import { FoodPicker } from '@/features/food-picker';
import { mixMeals } from '@/logic/cuisine';
import { GroupPicks } from '@/features/group-picks';
import { CityBanner } from '@/ui/city-banner';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { CITIES, city, cityData, hood, hoodsOf, inCity, isArea, loadCity, place, placesIn } from '@/data';
import { CityResults, CityRow, HoodPicker, SearchBox } from '@/features/shared';
import { isWalk, passingStop, walkingRoutes } from '@/logic/walks';
import { LIKED_BONUS } from '@/config/rules';
import { Deck } from '@/features/deck';
import { openDraft } from '@/features/draft';
import { BUDGET, CompanyPicker, DayDetails, DAYS, LONG, SCOPE } from '@/features/day-details';
import { ConfidenceTag } from '@/features/confidence-tag';
import { Flight } from '@/features/flight';
import { PartyPicker, useParty } from '@/features/party';
import { useStartHere } from '@/data/location';
import { dayConfidence } from '@/logic/confidence';
import { CityMap } from '@/ui/city-map';
import { FriendGuides } from '@/features/friend-guides';
import { PlanCard } from '@/features/plan-card';
import { defaultOptions, travelFor } from '@/features/guide';
import { km } from '@/logic/geo';
import { buildDeck, clock, isShow, strongAreas, type DayOptions, type Scope } from '@/logic/itinerary';
import { choiceMakers, defaultScope, type Choice } from '@/logic/options';
import { placeScore } from '@/logic/score';
import { useEvidence, useScoreInput, useStore, useViewLabel, type Trip } from '@/store';
import type { Hood, Mode, Place, Swipe } from '@/types';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { useTrickle } from '@/ui/trickle';
import { USMap } from '@/ui/us-map';

const MODES: { id: Mode; title: string; line: string }[] = [
  { id: 'mix', title: 'A mix', line: 'What you like, checked by people who live there.' },
  { id: 'taste', title: 'My taste', line: 'More of what you love at home.' },
  { id: 'local', title: 'Local picks', line: 'Forget me. What do locals rate highest?' },
];
type Step = 'where' | 'fly' | 'how' | 'swipe' | 'choose';
const NONE: string[] = [];

export default function Plan() {
  /** `hood` stays in one neighborhood; `around` builds the day on one place. */
  const { to: asked, hood: inHood, around } = useLocalSearchParams<{ to?: string; hood?: string; around?: string }>();
  const to = CITIES.some((x) => x.id === asked) ? asked : undefined; // a mistyped link starts blank too
  const s = useStore(), t = useTheme(), { wide } = useLayout(), viewLabel = useViewLabel();
  const home = city(hood(s.homeHood).cityId), scopeFor = (id: string): Scope => defaultScope(km(home, city(id)), city(id).hoodCount);
  const [dest, setDest] = useState<string>(to ?? '' /* none until they pick one */), [step, setStep] = useState<Step>(to ? 'fly' : 'where');
  const [mode, setMode] = useState<Mode>('mix'), [useView, setUseView] = useState(false), [areas, setAreas] = useState<string[] | null>(inHood ? [inHood] : null), [more, setMore] = useState(false);
  const [o, setO] = useState<DayOptions>(() => ({ ...defaultOptions(to), weekday: todayInCity(to ?? ''), scope: to ? (inHood ? 'one' : scopeFor(to)) : 'near' })), [startId, setStartId] = useState<string | null>(null), [endId, setEndId] = useState<string | null>(null);
  const [swipes, setSwipes] = useState<Record<string, Swipe>>({}), [keep, setKeep] = useState(true), [party, setParty] = useState<string[]>(NONE), [best, setBest] = useState<string[]>(NONE);
  const [pickedBy, setPickedBy] = useState<Record<string, string>>({});
  const [must, setMust] = useState<string[]>(around ? [around] : NONE), [town, setTown] = useState<string>(), [seed, setSeed] = useState(0), [q, setQ] = useState(''), [state, setState] = useState<string>();
  const c = city(dest), hoods = hoodsOf(dest), starts = cityData(dest)?.starts ?? [];
  const chosen = useMemo(() => (areas?.length ? areas : hoods.map((h) => h.id)), [areas, hoods]);
  const score = useScoreInput(mode, swipes, useView ? s.view : undefined, { cuisines: o.cuisines, company: o.company, party: useParty(party) }), evidence = useEvidence(), here = useStartHere(dest);
  const pointOf = (id: string | null) => (id === 'here' ? here.point ?? undefined : cityData(dest)?.starts.find((p) => p.id === id));
  const zone = zoneFor(dest), date = o.date ?? (zone ? dateFor(o.weekday, zone) : undefined);
  const [fixtures, setFixtures] = useState<Game[]>([]);
  const [checking, setChecking] = useState(false);
  const venues = useMemo(() => placesIn(chosen).filter(p => p.kind === 'stadium'), [chosen]);
  const planning = step === 'how' || step === 'swipe' || step === 'choose';
  useEffect(() => {
    if (!planning || !date || !venues.length) return;
    const controller = new AbortController();
    let live = true;
    setChecking(true);
    const timeout = setTimeout(() => controller.abort(), 7500);
    schedule(venues, c.state, date, controller.signal).then(rows => {
      if (live) { setFixtures(rows); setChecking(false); }
    });
    return () => { live = false; setChecking(false); clearTimeout(timeout); controller.abort(); };
  }, [date, venues, c.state, planning]);
  const [bookings, setBookings] = useState<Record<string,Game | undefined>>({});
  const games = useMemo(() => {
    const byVenue: Record<string,Game> = {};
    for (const game of fixtures) {
      if (!venues.some(v => v.id === game.venue) || !fits(game, { ...o, date }) || game.instant <= Date.now()) continue;
      if (!byVenue[game.venue] || game.start < byVenue[game.venue].start) byVenue[game.venue] = game;
    }
    return byVenue;
  }, [fixtures, venues, date, o]);
  const [swipedGames, setSwipedGames] = useState<Record<string, Game>>({});
  const planned: Record<string, Game> = {};
  for (const g of Object.values(swipedGames)) Object.assign(planned, likedGame(g, games, swipes));
  for (const id of must) {
    const booking = bookings[id];
    if (booking && booking.tour && fits(booking, { ...o, date }) && booking.instant > Date.now()) planned[id] = booking;
    else delete planned[id];
  }
  const deck = useMemo(() => {
    if (step !== 'swipe' || checking) return [];
    // In a big city, only show cards from areas the day could really end up in.
    const known = new Map<string, number>(), rate = (p: Place) => { if (!known.has(p.id)) known.set(p.id, placeScore(score, p)); return known.get(p.id)!; };
    const best = strongAreas(placesIn(chosen), hoods.filter((h) => chosen.includes(h.id)), rate, 6).map((h) => h.id), places = placesIn(best).filter(p => !must.includes(p.id) && p.kind !== 'stadium');
    const walks = placesIn(chosen).filter(p => isWalk(p) && !must.includes(p.id) && p.minutes <= o.end - o.start);
    const deck = buildDeck(places, rate, 12, walks, placesIn(chosen).filter(p => p.kind !== 'stadium' && !must.includes(p.id) &&
      !p.closedDays.includes(o.weekday) && Math.max(p.open, o.start) + p.minutes <= Math.min(p.close, o.end)));
    // Offer a nearby activity with the same left/right choice as the walk itself.
    for (const walk of walkingRoutes(walks, Infinity, false).slice(0, 2)) {
      const i = deck.indexOf(walk);
      if (i < 0 || !deck[i + 1] || isWalk(deck[i + 1]) || ['zoo', 'aquarium'].includes(deck[i + 1].kind)) continue;
      const onTheWay = placesIn(chosen).filter(p => !p.path && !isShow(p) && !must.includes(p.id) && !deck.includes(p) &&
        !walk.waypoints?.includes(p.id) && p.kind !== 'stadium' && !p.closedDays.includes(o.weekday) &&
        Math.abs(walk.lat - p.lat) * 111 <= (walk.km ?? 10) + .2 && passingStop(walk, p));
      if (onTheWay.length) deck[i + 1] = onTheWay.sort((a, b) => rate(b) - rate(a))[0];
    }
    const available = placesIn(chosen).filter(p => !must.includes(p.id) && !p.closedDays.includes(o.weekday) &&
      Math.max(p.open, o.start) + p.minutes <= Math.min(p.close, o.end));
    const cards = mixMeals(deck, available, mode === 'local' ? { cuisines: o.cuisines } : score, rate);
    const slots = gameSlots();
    priorityGames(games, must, s.swipes, score.kinds?.stadium).forEach((game, i) => {
      const stadium = place(game.venue)!;
      const about = stadium.name + ' · ' + game.date + ' · ' + clock(game.start) + ' local time. Check tickets separately.';
      cards.splice(slots[i], 0, { ...stadium, name: game.name, more: { about }, minutes: game.minutes });
    });
    return cards.slice(0, 12);
    // Dealt once when swiping starts, so cards don't reshuffle under your thumb.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step === 'swipe', checking]);
  const fly = (id: string, inTown?: string) => { setDest(id); setBookings({}); setTown(inTown); setMust(NONE); setPickedBy({}); setO((x) => ({ ...x, cuisines: undefined, ...(id !== dest && { weekday: todayInCity(id), date: undefined }), travel: travelFor(id), scope: inTown ? 'one' : scopeFor(id) })); setAreas(null); setSwipes({}); setStartId(null); setEndId(null); setStep('fly'); };
  const load = useCallback(() => loadCity(dest), [dest]);
  const landed = useCallback(() => { const k = `${home.id}>${dest}`; const d = useStore.getState(); if (!d.flown.includes(k)) d.set({ flown: [...d.flown, k] });
    // Searching for a town inside a bigger area means that town, not the whole area.
    const h = town && hoodsOf(dest).find((x) => x.name.toLowerCase() === town.toLowerCase());
    if (h) setAreas([h.id]); else if (town) setO((x) => ({ ...x, scope: 'near' }));
    setStep('how'); }, [dest, home.id, town]);
  const build = useCallback(() => { setSeed(0); setStep((x) => (x === 'swipe' || x === 'how' ? 'choose' : x)); }, []);

  // Different kinds of day, worked out one after another once the last swipe is in.
  const jobs = useMemo(() => {
    if (step !== 'choose') return null;
    const all = hoodsOf(dest), point = pointOf;
    // Staying in one neighborhood still needs that neighborhood, even when it's the one a must-see is in.
    const only = must.length && o.scope === 'one' ? [place(must[0])!.hoodId] : chosen, inside = new Set([...only, ...must.map((m) => place(m)!.hoodId)]);
    return choiceMakers({ places: placesIn([...inside]).filter((p) => swipes[p.id] !== 'dislike'), hoods: all.filter((h) => inside.has(h.id)), scoreOf: (p) => placeScore(score, p) + (swipes[p.id] === 'like' ? LIKED_BONUS : 0), options: { ...o, date, games: planned, startPoint: point(startId), endPoint: point(endId) }, picked: areas ?? NONE, must }, seed);
  }, [step, dest, chosen, areas, swipes, score, o, date, games, swipedGames, bookings, startId, endId, must, seed, here.point?.lat]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once we've landed, light up the neighborhoods that suit this person. It takes a moment in a big city, so the map comes first.
  useEffect(() => {
    if (step !== 'how') return;
    const id = setTimeout(() => { const all = hoodsOf(dest); setBest(strongAreas(placesIn(all.map((h) => h.id)), all, (p) => placeScore(score, p), Math.min(5, Math.ceil(all.length / 3))).map((h) => h.id)); }, 700);
    return () => clearTimeout(id);
  }, [step, dest, score]);
  const paintHood = useCallback((h: Hood) => (areas?.includes(h.id) ? t.c.accent : !areas?.length && best.includes(h.id) ? t.c.levels[1] : t.c.land), [areas, best, t]);
  const pickHood = (id: string) => { setSeed(0); if (areas?.includes(id)) { setAreas(areas.length > 1 ? areas.filter((x) => x !== id) : null); return; } if (!areas?.length || o.scope !== 'near') { setAreas([id]); setO({ ...o, scope: 'one' }); } else setAreas([...areas, id]); };
  const { out: choices, done } = useTrickle<Choice>(jobs);
  const choose = (x: Choice) => {
    const point = pointOf;
    if (keep) Object.entries(swipes).forEach(([id, w]) => s.swipe(id, w));
    const single = x.plan.areas.length === 1 && o.scope === 'one';
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: `${LONG[o.weekday]} ${single ? `in ${hood(x.plan.areas[0]).name}` : inCity(c)}`, cityId: dest, hoodIds: single ? x.plan.areas : [...new Set([...chosen, ...x.plan.areas])], mode, options: { ...o, date, games: planned, startPoint: point(startId), endPoint: point(endId), ...(x.surprise && { surprise: true }) }, startName: point(startId)?.name, endName: point(endId)?.name, swipes, view: useView ? s.view : undefined, must, pickedBy, later: [], plan: x.plan, ...(party.length && { party }) };
    openDraft(trip);
  };
  const scopes = <Col gap={8}>{(Object.keys(SCOPE) as Scope[]).filter((k) => k !== 'city' || hoods.length > 3).map((k) => { const on = (o.scope ?? 'near') === k; return (
    <Press key={k} role="radio" selected={on} label={isArea(dest) ? SCOPE[k].town : SCOPE[k].title} onPress={() => { setSeed(0); setO({ ...o, scope: k }); if (k === 'city') setAreas(null); }} style={{ borderRadius: t.radius, paddingHorizontal: 18, paddingVertical: 13, backgroundColor: on ? t.c.accent : t.c.surface }}>
      <T v="item" color={on ? t.c.onAccent : t.c.ink}>{isArea(dest) ? SCOPE[k].town : SCOPE[k].title}</T><T v="small" color={on ? t.c.onAccent : t.c.muted}>{SCOPE[k].line}</T>
    </Press>); })}</Col>;
  const areaPicker = <Col gap={8}><Row style={{ justifyContent: 'space-between' }}><T v="item">{o.scope === 'one' ? `Which ${isArea(dest) ? 'town' : 'neighborhood'}?` : 'Only these areas'}</T>{!!areas?.length && <Button kind="plain" title="Clear" onPress={() => setAreas(null)} />}</Row>
    <HoodPicker hoods={hoods} role={o.scope === 'one' ? 'radio' : 'checkbox'} picked={areas ?? []} onPick={(id) => { setSeed(0); setAreas((a) => (a?.includes(id) ? a.filter((x) => x !== id) : o.scope === 'one' ? [id] : [...(a ?? []), id])); }} />
    <Muted>{o.scope === 'one' ? 'Not sure? Leave it empty and we’ll suggest a few, each with its own day.' : `Leave this empty and we’ll use all of ${c.name}.`}</Muted></Col>;
  const details = <DayDetails company={false} o={o} onChange={(x) => { setSeed(0); setO(x); }}>
    {date && <Row wrap><Button kind="plain" title="Previous week" disabled={date <= dateFor(o.weekday, zone)} onPress={() => setO({ ...o, date: new Date(Date.parse(date) - 604800000).toISOString().slice(0, 10) })} /><T bold>{date}</T><Button kind="plain" title="Next week" onPress={() => setO({ ...o, date: new Date(Date.parse(date) + 604800000).toISOString().slice(0, 10) })} /></Row>}
    <Col gap={8}><T v="item">Start from</T><Row wrap><Chip title="Wherever’s best" on={!startId || (startId === 'here' && !here.point)} onPress={() => setStartId(null)} /><Chip title={here.asking ? 'Finding you…' : 'Where I am'} on={startId === 'here' && !!here.point} onPress={() => { setSeed(0); here.ask().then((x) => setStartId(x ? 'here' : null)); }} />{starts.map((p) => <Chip key={p.id} title={p.name} on={startId === p.id} onPress={() => setStartId(p.id)} />)}</Row>{!!here.note && <Muted>{here.note}</Muted>}<Muted>Your location stays on this device. The plan keeps the closest place on our map instead.</Muted></Col>
    <Col gap={8}><T v="item">End near</T><Row wrap><Chip title="Doesn’t matter" on={!endId} onPress={() => setEndId(null)} />{starts.map((p) => <Chip key={p.id} title={p.name} on={endId === p.id} onPress={() => setEndId(p.id)} />)}</Row></Col>
  </DayDetails>;
  const dayLine = <View style={{ flex: 1 }}><T v="item">{DAYS[o.weekday]} {date}, {clock(o.start)} to {clock(o.end)}</T><Muted>{BUDGET[o.budget]} each, {{ walk: 'on foot', transit: 'by transit', car: 'by car' }[o.travel]}</Muted></View>;
  const mustLine = <><GroupPicks key={dest} cityId={dest} ids={must} owners={pickedBy} change={(ids, names) => {
    setBookings(prev => Object.fromEntries(ids.map(id => [id, prev[id]])));
    setMust(ids); setPickedBy(names); setSeed(0);
    setSwipes(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id))));
    const neighborhoods = new Set(ids.map(id => place(id)!.hoodId));
    if (neighborhoods.size > 1 && o.scope === 'one') setO({ ...o, scope: hoods.length > 3 ? 'city' : 'near' });
    if (areas?.length && [...neighborhoods].some(id => !areas.includes(id))) setAreas(null);
  }} />
  {date && must.map(id => {
    const venue = place(id);
    if (bookings[id] && !planned[id] && !checking) return <Muted key={id}>Your tour at {venue?.name} is unavailable for these settings. Only the venue is pinned.</Muted>;
    return venue?.kind === 'stadium' && <Booking key={id + date} venue={venue} day={{ ...o, date }} booking={planned[id]}
      change={value => { setBookings(prev => ({ ...prev, [id]: value })); setSeed(0); }} />;
  })}
  </>;
  const pickNote = (p: Place) => must.includes(p.id) ? 'Must-see · ' + (pickedBy[p.id] || 'Me') : undefined;

  if (step === 'fly') return <Flight from={home} spot={hood(s.homeHood)} to={c} short={s.flown.includes(`${home.id}>${dest}`)} load={load} onDone={landed} onCancel={() => setStep('where')} />;
  if (step === 'where' || !dest) return (
    <Page max={wide ? 1080 : 720}>
      <Col gap={4}><T v="title">Where’s the day?</T><Muted>Pick a city to start planning. Search for one, or tap a state to see its cities.</Muted></Col>
      {s.draft && <Col gap={6} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 }}><T v="item">{s.draft.title}</T><Muted>You didn’t save this one. Pick it back up, or let it go.</Muted><Row gap={20}><Button kind="plain" title="Open the draft" onPress={() => router.push({ pathname: '/trip/[id]', params: { id: s.draft!.id } })} /><Button kind="plain" title="Don’t save" onPress={() => s.set({ draft: null })} /></Row></Col>}
      <SearchBox label="Search any city" placeholder="Any city or town" value={q} onChange={setQ} />
      {q.trim() ? <CityResults q={q} onPick={(x, inTown) => { setQ(''); fly(x.id, inTown); }} /> : <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 44 : 20 }}>
        <View style={{ flex: wide ? 1.4 : undefined }}><USMap state={state} onState={setState} onCity={fly} cityLabel={(name) => `Plan a day in ${name}`} /></View>
        <View style={{ flex: wide ? 1 : undefined }}>
          {CITIES.filter((x) => x.state === state).slice(0, 4).map((x) => <CityRow key={x.id} c={x} onPress={() => fly(x.id)} />)}
          {s.onboarded && <CityRow c={home} note="Your home city" onPress={() => fly(home.id)} />}
          <CityRow c={city('shanghai')} note="China. A long flight, with made-up places" onPress={() => fly('shanghai')} />
        </View>
      </View>}
      {s.trips.some((x) => !x.guide) && <Section title="Saved plans">{s.trips.filter((x) => !x.guide).slice(0, 5).map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops</Muted></Press>)}</Section>}
    </Page>
  );
  if (step === 'swipe') return <Page><Row style={{ justifyContent: 'space-between' }}><Button kind="plain" title="Back" onPress={() => setStep('how')} /><Button kind="plain" title="Skip to the plans" onPress={build} /></Row>{checking ? <Muted>Loading cards…</Muted> : <Deck ask="interest" places={deck} onSwipe={(p, x) => {
    if (games[p.id]) setSwipedGames(prev => ({ ...prev, [p.id]: games[p.id] }));
    setSwipes((m) => ({ ...m, [p.id]: x }));
  }} onUndo={(p) => setSwipes((m) => { const n = { ...m }; delete n[p.id]; return n; })} onDone={build} />}</Page>;
  if (step === 'choose') {
    const sure = choices.length ? dayConfidence(score, choices[0].plan.stops.flatMap((x) => place(x.placeId) ?? []), evidence) : null;
    const pickOne = o.scope === 'one' && areas?.length !== 1;
    return (
      <Page max={wide ? 1080 : 760}>
        <Col gap={4}><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Back" onPress={() => setStep('how')} /></View><T v="title">Pick your day {areas?.length === 1 && o.scope === 'one' ? `in ${hood(areas[0]).name}` : inCity(c)}</T><Muted>{pickOne && !must.length ? 'Each of these stays in a different neighborhood.' : 'Same place, different days. You can change anything after you choose.'}</Muted></Col>
        <CityBanner id={c.id} />
        {mustLine}
        <Row wrap>{(Object.keys(SCOPE) as Scope[]).filter((k) => k !== 'city' || hoods.length > 3).map((k) => <Chip key={k} title={isArea(dest) ? SCOPE[k].town : SCOPE[k].title} on={(o.scope ?? 'near') === k} onPress={() => { setSeed(0); setO({ ...o, scope: k }); if (k === 'city') setAreas(null); }} />)}</Row>
        <Press label="Change the details" onPress={() => setMore(!more)} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 }}><Row>{dayLine}<T bold>{more ? 'Done' : 'Change'}</T></Row></Press>
        {more && <Col gap={24}>{details}{o.scope !== 'city' && areaPicker}</Col>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{choices.map((x) => <View key={x.id} style={{ width: wide ? '48.9%' : '100%' }}><PlanCard options={x.surprise ? { ...o, surprise: true } : o} score={score} noteFor={pickNote} title={x.title} line={x.line} plan={x.plan} action="Choose this day" onPress={() => choose(x)} /></View>)}</View>
        {sure && <Row gap={12} style={{ alignItems: 'flex-start' }}><ConfidenceTag c={sure} /><Muted style={{ flex: 1 }}>{sure.why}</Muted></Row>}
        {!done && <Muted>{choices.length ? 'Working on another…' : 'Putting a few days together…'}</Muted>}
        {done && !choices.length && <Col gap={12} style={{ alignItems: 'flex-start' }}><T v="heading">Nothing fits those details</T><T>{must.length ? 'We couldn’t fit every pick. Check opening hours, distance and budget, or remove a pick above.' : 'Not enough is open, close together and in budget.'} A longer day, a bigger budget or a wider area usually fixes it.</T><Button title="Change the details" onPress={() => setMore(true)} /></Col>}
        {done && choices.length > 0 && pickOne && !areas?.length && !must.length && <Row><Button kind="quiet" title={seed ? 'Back to the first ones' : 'Show other neighborhoods'} onPress={() => setSeed(seed ? 0 : 8)} /></Row>}
        {!must.length && <FriendGuides cityId={dest} picked={areas?.length ? areas : undefined} columns={wide ? 2 : 1} />}
      </Page>
    );
  }

  return (
    <Page footer={<Row><Button kind="quiet" title={must.length ? 'Build our day' : 'Skip to plans'} onPress={() => { setSwipes({}); build(); }} style={{ flex: 1 }} /><Button title="Start swiping" onPress={() => { setSwipes({}); setSwipedGames({}); setStep('swipe'); }} style={{ flex: 1.4 }} /></Row>}>
      <Col gap={0}><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Back" onPress={() => setStep('where')} /></View><T v="title">A day {areas?.length === 1 && o.scope === 'one' ? `in ${hood(areas[0]).name}` : inCity(c)}</T></Col>
      <CityBanner id={c.id} />
      <Col gap={8}><CityMap key={dest} arrive cityId={dest} height={wide ? 380 : 280} fill={paintHood} picked={areas?.length === 1 ? areas[0] : undefined} onHood={pickHood} names={{ back: `Back to ${c.name}` }} />
        <Muted>{areas?.length ? `Staying around ${areas.map((x) => hood(x).name).join(', ')}. Tap again to clear.` : best.length ? `Colored ${isArea(dest) ? 'towns' : 'neighborhoods'} have the most for you. Tap one to stay there, or leave it to us.` : 'Finding the parts of town that suit you…'}</Muted></Col>
      <Col gap={20}><CompanyPicker value={o.company} onChange={(company) => { setSeed(0); setO({ ...o, company }); }} /><PartyPicker cityId={dest} value={party} onChange={(ids) => { setSeed(0); setParty(ids); if (ids.length > 1 && !o.company) setO({ ...o, company: 'group' }); }} /></Col>
      {mustLine}
      <FoodPicker places={cityData(dest)?.places ?? []} value={o.cuisines ?? NONE} change={cuisines => setO({ ...o, cuisines })} />
      <Section title="How much do you want to see?">{scopes}{o.scope === 'one' && !must.length && areaPicker}</Section>
      <Col gap={0}>
        <T v="heading" style={{ marginBottom: 8 }}>Whose idea of fun?</T>
        {MODES.map((m) => <Press key={m.id} role="radio" selected={mode === m.id} label={m.title} onPress={() => setMode(m.id)} style={{ paddingVertical: 10 }}><Row gap={14}><View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: mode === m.id ? 7 : 2, borderColor: mode === m.id ? t.c.ink : t.c.muted, backgroundColor: mode === m.id ? t.c.accent : 'transparent' }} /><View style={{ flex: 1 }}><T v="item">{m.title}</T><Muted>{m.line}</Muted></View></Row></Press>)}
        <Row style={{ marginTop: 8 }}><Chip role="checkbox" title={`Rank by my current view: ${viewLabel}`} on={useView} onPress={() => setUseView(!useView)} /></Row>
      </Col>
      <Press label="Change day details" onPress={() => setMore(!more)} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 }}><Row>{dayLine}<T bold>{more ? 'Done' : 'Change'}</T></Row></Press>
      {more && <Col gap={20}>{details}{o.scope === 'near' && areaPicker}</Col>}
      <Row><Chip role="checkbox" title="Learn from these swipes"  on={keep} onPress={() => setKeep(!keep)} /></Row>
      {!must.length && <FriendGuides cityId={dest} picked={areas?.length ? areas : undefined} />}
    </Page>
  );
}
