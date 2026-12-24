import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { CITIES, city, cityData, hood, hoodsOf, inCity, loadCity, placesIn } from '@/data';
import { CityResults, CityRow, HoodPicker, SearchBox } from '@/features/shared';
import { Deck } from '@/features/deck';
import { Flight } from '@/features/flight';
import { defaultOptions, travelFor } from '@/features/guide';
import { buildDeck, clock, planDay, strongAreas, type DayOptions } from '@/logic/itinerary';
import { placeScore } from '@/logic/score';
import { useScoreInput, useStore, useViewLabel, type Trip } from '@/store';
import type { Mode, Place, Swipe } from '@/types';
import { Button, Chip, Col, Muted, Page, Press, Row, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { USMap } from '@/ui/us-map';

const MODES: { id: Mode; title: string; line: string }[] = [
  { id: 'mix', title: 'A mix', line: 'What you like, checked by people who live there.' },
  { id: 'taste', title: 'My taste', line: 'More of what you love at home.' },
  { id: 'local', title: 'Local picks', line: 'Forget me. What do locals rate highest?' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type Step = 'where' | 'fly' | 'how' | 'swipe' | 'stuck';

export default function Plan() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  const s = useStore(), t = useTheme(), { wide } = useLayout(), viewLabel = useViewLabel();
  const home = city(hood(s.homeHood).cityId);
  const [dest, setDest] = useState<string>(to ?? 'chicago-il'), [step, setStep] = useState<Step>(to ? 'fly' : 'where');
  const [mode, setMode] = useState<Mode>('mix'), [useView, setUseView] = useState(false), [areas, setAreas] = useState<string[] | null>(null), [more, setMore] = useState(false);
  const [o, setO] = useState<DayOptions>(() => defaultOptions(to)), [startId, setStartId] = useState<string | null>(null), [endId, setEndId] = useState<string | null>(null);
  const [swipes, setSwipes] = useState<Record<string, Swipe>>({}), [keep, setKeep] = useState(false);
  const [q, setQ] = useState(''), [state, setState] = useState('IL');
  const c = city(dest), hoods = hoodsOf(dest), starts = cityData(dest)?.starts ?? [];
  const chosen = useMemo(() => (areas?.length ? areas : hoods.map((h) => h.id)), [areas, hoods]);
  const score = useScoreInput(mode, swipes, useView ? s.view : undefined);
  const deck = useMemo(() => {
    // In a big city, only show cards from areas the day could really end up in.
    const known = new Map<string, number>(), rate = (p: Place) => { if (!known.has(p.id)) known.set(p.id, placeScore(score, p)); return known.get(p.id)!; };
    const best = strongAreas(placesIn(chosen), hoods.filter((h) => chosen.includes(h.id)), rate, 6).map((h) => h.id), places = placesIn(best);
    return buildDeck(places, rate, Math.min(12, places.length));
    // Dealt once when swiping starts, so cards don't reshuffle under your thumb.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step === 'swipe']);
  const fly = (id: string) => { setDest(id); setO((x) => ({ ...x, travel: travelFor(id) })); setAreas(null); setSwipes({}); setStartId(null); setEndId(null); setStep('fly'); };
  const load = useCallback(() => loadCity(dest), [dest]);
  const landed = useCallback(() => { const k = `${home.id}>${dest}`; const d = useStore.getState(); if (!d.flown.includes(k)) d.set({ flown: [...d.flown, k] }); setStep('how'); }, [dest, home.id]);
  const build = useCallback(() => setStep((x) => (x === 'swipe' ? 'stuck' : x)), []);

  // Building happens once the last swipe is in state.
  useEffect(() => {
    if (step !== 'stuck') return;
    const point = (id: string | null) => starts.find((p) => p.id === id);
    const options: DayOptions = { ...o, startPoint: point(startId), endPoint: point(endId) };
    const places = placesIn(chosen).filter((p) => swipes[p.id] !== 'dislike');
    const plan = planDay({ places, hoods: hoodsOf(dest).filter((h) => chosen.includes(h.id)), scoreOf: (p) => placeScore(score, p), options });
    if (!plan) return;
    if (keep) Object.entries(swipes).forEach(([id, x]) => s.swipe(id, x));
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: `${LONG[o.weekday]} ${inCity(c)}`, cityId: dest, hoodIds: chosen, mode, options, startName: point(startId)?.name, endName: point(endId)?.name, swipes, view: useView ? s.view : undefined, must: [], later: [], plan };
    s.saveTrip(trip);
    setStep('where');
    router.push({ pathname: '/trip/[id]', params: { id: trip.id, fresh: '1' } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step === 'fly') return <Flight from={home} to={c} short={s.flown.includes(`${home.id}>${dest}`)} load={load} onDone={landed} onCancel={() => setStep('where')} />;
  if (step === 'where') return (
    <Page max={wide ? 1080 : 720}>
      <Col gap={4}><T v="title">Where’s the day?</T><Muted>Leaving from {home.name}</Muted></Col>
      <SearchBox label="Search any city" placeholder="Search any city" value={q} onChange={setQ} />
      {q.trim() ? <CityResults q={q} onPick={(x) => { setQ(''); fly(x.id); }} /> : <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 44 : 20 }}>
        <View style={{ flex: wide ? 1.4 : undefined }}><USMap state={state} onState={setState} onCity={fly} cityLabel={(name) => `Plan a day in ${name}`} /></View>
        <View style={{ flex: wide ? 1 : undefined }}>
          {CITIES.filter((x) => x.state === state).slice(0, 4).map((x) => <CityRow key={x.id} c={x} onPress={() => fly(x.id)} />)}
          <CityRow c={home} note="Stay close to home" onPress={() => fly(home.id)} />
          <CityRow c={city('shanghai')} note="China. A long flight, with made-up places" onPress={() => fly('shanghai')} />
        </View>
      </View>}
      {s.trips.some((x) => !x.guide) && <Section title="Saved plans">{s.trips.filter((x) => !x.guide).slice(0, 5).map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops</Muted></Press>)}</Section>}
    </Page>
  );
  if (step === 'swipe') return <Page><Row style={{ justifyContent: 'space-between' }}><Button kind="plain" title="Back" onPress={() => setStep('how')} /><Button kind="plain" title="Skip to the plan" onPress={build} /></Row><Deck places={deck} onSwipe={(p, x) => setSwipes((m) => ({ ...m, [p.id]: x }))} onUndo={(p) => setSwipes((m) => { const n = { ...m }; delete n[p.id]; return n; })} onDone={build} /></Page>;
  if (step === 'stuck') return <Page><T v="title">That day doesn’t fit together</T><T>Nothing open, close enough and in budget lines up. A longer day or a bigger budget usually fixes it.</T><Button title="Change the details" onPress={() => { setMore(true); setStep('how'); }} /></Page>;

  const hours = (label: string, value: number, set: (n: number) => void, min: number, max: number) => (
    <Row style={{ justifyContent: 'space-between' }}><T v="item">{label}</T><Row gap={6}><Press label={`${label} earlier`} disabled={value - 30 < min} onPress={() => set(value - 30)} style={{ alignItems: 'center', backgroundColor: t.c.surface, borderRadius: t.pill }}><T v="heading">−</T></Press><T bold center style={{ width: 84 }}>{clock(value)}</T><Press label={`${label} later`} disabled={value + 30 > max} onPress={() => set(value + 30)} style={{ alignItems: 'center', backgroundColor: t.c.surface, borderRadius: t.pill }}><T v="heading">+</T></Press></Row></Row>
  );
  return (
    <Page footer={<Button title="Start swiping" onPress={() => { setSwipes({}); setStep('swipe'); }} />}>
      <Col gap={0}><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Back" onPress={() => setStep('where')} /></View><T v="title">A day {inCity(c)}</T></Col>
      <Col gap={0}>
        <T v="heading" style={{ marginBottom: 8 }}>Whose idea of fun?</T>
        {MODES.map((m) => <Press key={m.id} role="radio" selected={mode === m.id} label={m.title} onPress={() => setMode(m.id)} style={{ paddingVertical: 10 }}><Row gap={14}><View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: mode === m.id ? 7 : 2, borderColor: mode === m.id ? t.c.ink : t.c.muted, backgroundColor: mode === m.id ? t.c.accent : 'transparent' }} /><View style={{ flex: 1 }}><T v="item">{m.title}</T><Muted>{m.line}</Muted></View></Row></Press>)}
        <Row style={{ marginTop: 8 }}><Chip role="checkbox" title={`Rank by my current view: ${viewLabel}`} on={useView} onPress={() => setUseView(!useView)} /></Row>
      </Col>
      <Press label="Change day details" onPress={() => setMore(!more)} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 }}>
        <Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{DAYS[o.weekday]}, {clock(o.start)} to {clock(o.end)}</T><Muted>{areas?.length ? areas.map((a) => hood(a).name).join(' + ') : `All of ${c.name}`}, {{ low: 'about $60', medium: 'about $160', high: 'about $320' }[o.budget]}, {{ walk: 'on foot', transit: 'by transit', car: 'by car' }[o.travel]}</Muted></View><T bold>{more ? 'Done' : 'Change'}</T></Row>
      </Press>
      {more && <Col gap={20}>
        <Col gap={8}><T v="item">Day</T><Row gap={4}>{DAYS.map((d, i) => <Chip fit key={d} title={d} on={o.weekday === i} onPress={() => setO({ ...o, weekday: i })} />)}</Row></Col>
        {hours('Start', o.start, (start) => setO({ ...o, start }), 420, o.end - 240)}
        {hours('Finish', o.end, (end) => setO({ ...o, end }), o.start + 240, 1410)}
        <Col gap={8}><T v="item">Budget for the day</T><Row wrap>{([['low', 'About $60'], ['medium', 'About $160'], ['high', 'About $320']] as const).map(([id, x]) => <Chip key={id} title={x} on={o.budget === id} onPress={() => setO({ ...o, budget: id })} />)}</Row></Col>
        <Col gap={8}><T v="item">Getting around</T><Row wrap>{([['walk', 'Walk'], ['transit', 'Transit'], ['car', 'Car']] as const).map(([id, x]) => <Chip key={id} title={x} on={o.travel === id} onPress={() => setO({ ...o, travel: id })} />)}</Row></Col>
        <Col gap={8}><T v="item">Start from</T><Row wrap><Chip title="Wherever’s best" on={!startId} onPress={() => setStartId(null)} />{starts.map((p) => <Chip key={p.id} title={p.name} on={startId === p.id} onPress={() => setStartId(p.id)} />)}</Row></Col>
        <Col gap={8}><T v="item">End near</T><Row wrap><Chip title="Doesn’t matter" on={!endId} onPress={() => setEndId(null)} />{starts.map((p) => <Chip key={p.id} title={p.name} on={endId === p.id} onPress={() => setEndId(p.id)} />)}</Row></Col>
        <Col gap={8}><Row style={{ justifyContent: 'space-between' }}><T v="item">Choose areas</T><Row gap={16}><Button kind="plain"  title="Clear" onPress={() => setAreas(null)} /></Row></Row><HoodPicker hoods={hoods} role="checkbox" picked={areas ?? []} onPick={(id) => setAreas((a) => (a?.includes(id) ? a.filter((x) => x !== id) : [...(a ?? []), id]))} /><Muted>Leave this empty and we’ll use all of {c.name}.</Muted></Col>
        <Row><Chip role="checkbox" title="Save these swipes to my taste too" on={keep} onPress={() => setKeep(!keep)} /></Row>
      </Col>}
    </Page>
  );
}
