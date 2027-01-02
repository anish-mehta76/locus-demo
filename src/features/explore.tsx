import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useFontScale } from '@/ui/look';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAG, TAGS } from '@/config/tags';
import { useHere, whereabouts, WHY_NOT } from '@/data/location';
import { city, hood, hoodLine, inCity, place, placesIn, useCity, type CityData } from '@/data';
import { areasFor, heartOf, intoHood, mapStep, opening, tally, WANTS, wantTitle, type Step, type Want } from '@/logic/explore';
import { NO_FILTERS } from '@/logic/find';
import { useStore } from '@/store';
import type { Hood, LatLng, Place } from '@/types';
import { CityMap, type Pin } from '@/ui/city-map';
import { ChevronDown, ChevronLeft, MapPin, Search, X } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { LiftSheet } from '@/ui/lift-sheet';
import { TAB_SPACE, useLayout, useTheme } from '@/ui/theme';
import { ExploreAbout, ExploreAdjust, ExplorePlace, ExplorePlaces } from './explore-places';
import { ExploreCountry, ExploreSearch, ExploreWhere } from './explore-search';
import { useTrail } from './explore-trail';
import { useFinder } from './finder';
import { useNearby } from './nearby';
import { homeCity, TAG_ICON, useRatedPins } from './shared';

const NONE: Place[] = [], Backdrop = memo(CityMap), PANEL = 400, FEW = 3;
/** The part of a city shown at first: about what someone knows around their home. */
const AROUND = { lat: 0.017, lng: 0.019 };
const around = (at: LatLng) => [{ lat: at.lat - AROUND.lat, lng: at.lng - AROUND.lng }, { lat: at.lat + AROUND.lat, lng: at.lng + AROUND.lng }];

/** Once each time the app is opened. Someone who said no, or cleared it, isn't asked again by just coming back. */
let asked = false;

/** Explore: a map that fills the screen, and one sheet that says a little more with each tap. City and neighborhood links open it part of the way in. */
export function Explore({ start, pushed = false, locate = false }: { start: Step; /** Begin where the person is, when they allow it. Home otherwise. */ locate?: boolean; /** Opened from another screen, so there's a way back. */ pushed?: boolean }) {
  const t = useTheme(), inset = useSafeAreaInsets(), win = useWindowDimensions(), { wide } = useLayout();
  const { trail, step, go, swap, back, behind } = useTrail(start, pushed), on = mapStep(trail), c = city(on.cityId), { data, failed, retry } = useCity(c.id);
  const [height, setHeight] = useState(win.height), [rest, setRest] = useState(0), covered = wide ? 0 : Math.min(rest, Math.round(height * 0.62));
  const picking = on.at === 'places' || on.at === 'place', near = useNearby(picking && !!on.near), hoodId = 'hoodId' in on ? on.hoodId : undefined, isNear = picking && !!on.near;

  const nearPlaces = useMemo(() => near.list.map((x) => x.p), [near.list]);
  const boroughIds = useMemo(() => (on.borough && data ? data.hoods.filter((h) => h.borough === on.borough).map((h) => h.id) : undefined), [data, on.borough]);
  const pool = useMemo(() => (!picking || !data ? NONE : isNear ? nearPlaces : hoodId ? placesIn([hoodId]) : boroughIds ? placesIn(boroughIds) : data.places), [picking, data, isNear, nearPlaces, hoodId, boroughIds]);
  const finder = useFinder(pool, undefined, on.want), { setFilters, setSort, found, sort } = finder;
  // Close by, the nearest good ones come first until another order is asked for.
  const list = useMemo(() => { if (!isNear || sort !== 'best') return found.list; const ok = new Set(found.list); return nearPlaces.filter((p) => ok.has(p)); }, [isNear, sort, found.list, nearPlaces]);
  // Filters belong to the list they were set on. A new search starts without them.
  useEffect(() => { if (!picking) { setFilters(NO_FILTERS); setSort('best'); } }, [picking, setFilters, setSort]);
  const spot = `${c.id}|${hoodId ?? on.borough ?? ''}|${isNear}|${on.want}`, [more, setMore] = useState({ spot, n: FEW, times: 0 }), n = more.spot === spot ? more.n : FEW;

  // Start where they are. If they've already gone somewhere by the time we know, leave them there.
  const { at, state: finding, ask } = useHere(), [mine, setMine] = useState<{ at: LatLng; cityId: string; hoodId: string } | null>(null), me = mine && mine.at === at ? mine : null;
  const untouched = useRef(true), [away, setAway] = useState(false);
  useEffect(() => { if (trail.i || trail.steps.length > 1) untouched.current = false; }, [trail]);
  useEffect(() => { if (locate && !asked) { asked = true; if (!useHere.getState().at) void ask(); } }, [locate, ask]);
  useEffect(() => {
    if (!at) return;
    let live = true;
    void whereabouts(at).then((p) => {
      if (!live) return;
      setAway(!p);
      if (!p) return;
      setMine({ at, cityId: p.cityId, hoodId: p.hoodId });
      if (locate && untouched.current) swap(opening(p.cityId));
    });
    return () => { live = false; };
  }, [at, locate, swap]);
  const goHere = async () => {
    const now = me?.at ?? await ask(), p = now && (me ? { cityId: me.cityId } : await whereabouts(now));
    if (p) go(opening(p.cityId)); else setAway(!!now);
  };
  // Someone near a different city moves the map there.
  const nearCity = near.ready ? near.list[0]?.p.cityId : undefined;
  useEffect(() => { if (step.at === 'places' && step.near && nearCity && nearCity !== step.cityId) swap({ ...step, cityId: nearCity, borough: undefined }); }, [step, nearCity, swap]);

  const areas = useMemo(() => (data && on.at === 'areas' ? areasFor(boroughIds ? data.hoods.filter((h) => h.borough === on.borough) : data.hoods, data.places, on.want) : []), [data, on, boroughIds]);
  const one = on.at === 'place' ? place(on.placeId) : undefined;
  const top = useMemo(() => list.slice(0, Math.min(n, 14)), [list, n]), shown = useMemo(() => (one && !top.includes(one) ? [one, ...top] : top), [one, top]);
  const rated = useRatedPins(shown, 15);
  const pins = useMemo((): Pin[] => {
    const all = picking ? shown.map((p) => rated.find((x) => x.id === p.id) ?? { id: p.id, lat: p.lat, lng: p.lng, name: p.name, label: '–', tone: 'soft' as const }) : [];
    return [...all.map((p) => (p.id === one?.id ? { ...p, tone: 'ink' as const } : p)), ...((isNear || (on.at === 'open' && me?.cityId === c.id)) && near.at ? [{ ...near.at, id: 'me', name: 'You are here', label: 'You', tone: 'hot' as const }] : [])];
  }, [picking, shown, rated, one, isNear, near.at, on.at, me, c.id]);

  const homeHood = useStore((s) => s.homeHood), settled = useStore((s) => s.onboarded);
  const fit = useFit((): LatLng[] | undefined => {
    if (!data) return undefined;
    if (one) return one.path ?? [one];
    if (on.at === 'areas') return areas.filter((x) => x.n).slice(0, 4).map((x) => x.h);
    if (isNear) return near.at ? [near.at, ...top.slice(0, FEW)] : undefined;
    if (on.at === 'places' && !hoodId && !on.borough && top.length) return top;
    if (on.at !== 'open' || on.borough) return undefined;
    if (me?.cityId === c.id) return around(me.at);
    // Home if it's here. In any other city, the middle of what it's known for, close enough to read and tap the neighborhoods.
    const h = hood(homeHood);
    return around(settled && h.lat && homeCity(homeHood).id === c.id ? h : heartOf(data.hoods, data.places));
  });
  const focus = useMemo(() => (hoodId ? [hoodId] : boroughIds), [hoodId, boroughIds]);
  const fill = useMemo(() => {
    if (areas.length) { const of = new Map(areas.map((x) => [x.h.id, x.heat])), colors = [t.c.surface, t.c.levels[1], t.c.levels[2], t.c.levels[3]]; return (h: Hood) => colors[of.get(h.id) ?? 0]; }
    return hoodId ? (h: Hood) => (h.id === hoodId ? t.c.accentSoft : t.c.land) : undefined;
  }, [areas, hoodId, t]);

  const here = useRef(on);
  useEffect(() => { here.current = on; });
  const pickHood = useCallback((id: string) => { const s = here.current; if (!('hoodId' in s && s.hoodId === id && s.at !== 'place') || ('near' in s && s.near)) go(intoHood(s, id)); }, [go]);
  const pickPlace = useCallback((id: string) => {
    const s = here.current, p = place(id);
    if (!p || (s.at === 'place' && s.placeId === id)) return;
    const same = s.at === 'places' || s.at === 'place';
    go({ at: 'place', placeId: id, cityId: p.cityId, want: s.want, borough: p.cityId === s.cityId ? s.borough : undefined, hoodId: same ? s.hoodId : p.hoodId, near: same ? s.near : undefined });
  }, [go]);
  const ctx = { cityId: c.id, borough: on.borough, want: on.want };
  const setWant = (want: Want) => swap({ ...step, want });
  const goNear = () => go({ ...ctx, at: 'places', near: true });
  const goCity = (id: string, borough?: string) => go(opening(id, borough));
  const name = on.borough ?? c.name, spotName = on.at === 'open' && !on.borough && me?.cityId === c.id ? hood(me.hoodId).name : name;
  const hereNote = finding === 'refused' || finding === 'failed' ? WHY_NOT[finding] : at && away ? 'You’re not close to anywhere on our map yet.' : '';

  const chip = step.want.length > 0 && step.at !== 'open' && <Press label={`Remove ${wantTitle(step.want)}`} onPress={() => (step.at === 'areas' ? back() : setWant([]))} style={{ minHeight: 44, justifyContent: 'center' }}>
    <Row gap={6} style={{ height: 36, borderRadius: 18, paddingLeft: 14, paddingRight: 10, backgroundColor: t.c.accent }}><T v="small" bold color={t.c.onAccent}>{wantTitle(step.want)}</T><X size={15} color={t.c.onAccent} strokeWidth={2.6} /></Row>
  </Press>;
  const waiting = <Waiting name={c.name} failed={failed} retry={retry} />;
  const lost = 'hoodId' in step && !!step.hoodId && !!data && !data.hoods.some((h) => h.id === step.hoodId);

  const sheet = ((): { id: string; title?: string; label?: string; aside?: boolean; tall?: boolean; ownFocus?: boolean; onLift?: () => void; liftLabel?: string; body: React.ReactNode } => {
    if (lost) return { id: 'lost', title: 'We don’t know that one', body: <Button title={`See ${c.name}`} onPress={() => goCity(c.id)} /> };
    switch (step.at) {
      case 'open': return { id: `open:${step.cityId}:${step.borough ?? ''}`, label: `Explore ${name}`, onLift: () => go({ ...ctx, at: 'search' }), liftLabel: 'Open search', body: <Opening onSearch={() => go({ ...ctx, at: 'search' })} onWant={(want) => go({ ...ctx, at: 'areas', want })} onElse={() => go({ ...ctx, at: 'kinds' })} /> };
      case 'kinds': return { id: 'kinds', title: 'Something else', body: <Kinds data={data} onPick={(want) => go({ ...ctx, at: 'areas', want })} /> };
      case 'areas': return { id: `areas:${step.want}`, title: 'Where?', aside: true, body: !data ? waiting : areas.some((x) => x.n) ? <>
        <Muted>Greener has more. Tap one on the map, or here.</Muted>
        <Row wrap>{areas.filter((x) => x.n).slice(0, 4).map(({ h, n: k }) => <Press key={h.id} label={`${h.name}, ${k.toLocaleString('en-US')}`} onPress={() => pickHood(h.id)} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: t.c.surface }}><T v="small" bold>{h.name} <T v="small" color={t.c.muted}>{k.toLocaleString('en-US')}</T></T></Press>)}</Row>
        <Row><Button style={{ flex: 1 }} icon={MapPin} title="Near me" onPress={goNear} /><Button style={{ flex: 1, paddingHorizontal: 12 }} kind="quiet" title="Anywhere" label={`Anywhere in ${name}`} onPress={() => go({ ...ctx, at: 'places' })} /></Row>
      </> : <T>None {inCity(c)} that we know of. Try something else.</T> };
      case 'hood': {
        const h = hood(step.hoodId), see = () => go({ ...ctx, at: 'places', hoodId: step.hoodId });
        return { id: `hood:${step.hoodId}`, title: h.name, onLift: data ? see : undefined, liftLabel: 'See the places', body: !data ? waiting : <>
          <T>{hoodLine(h.id) ?? [h.borough, c.name].filter(Boolean).join(', ')}</T>
          <Row wrap><Button style={{ flexGrow: 1 }} title={`See ${h.count.toLocaleString('en-US')} places`} onPress={see} /><Button style={{ flexGrow: 1 }} kind="quiet" title="Plan a day here" onPress={() => router.replace({ pathname: '/plan', params: { to: c.id, hood: h.id } })} /></Row>
        </> };
      }
      case 'places': return { id: `places:${spot}`, title: isNear ? 'Near you' : hoodId ? hood(hoodId).name : name, aside: true, body: !data && !isNear ? waiting
        : <ExplorePlaces finder={finder} list={list} n={n} near={isNear ? near : undefined} want={step.want} onWant={setWant} onPick={pickPlace} onMore={() => setMore({ spot, n: n + 10, times: more.times + 1 })}
          onAdjust={() => go({ ...ctx, at: 'adjust', hoodId, near: step.near })} onSearch={() => go({ ...ctx, at: 'search' })} onMap={back} about={hoodId && !isNear ? { title: `More about ${hood(hoodId).name}`, go: () => go({ ...ctx, at: 'about', hoodId }) } : undefined} /> };
      case 'adjust': return { id: 'adjust', title: 'Scores and filters', body: <ExploreAdjust finder={finder} cityId={c.id} count={list.length} want={step.want} onWant={setWant} near={step.near ? near : undefined} onDone={back} /> };
      case 'place': return { id: `place:${step.placeId}`, title: one?.name ?? (data ? 'That place isn’t here' : 'One moment'), body: !data ? waiting : one ? <ExplorePlace p={one} /> : <T>It may have closed. Try searching for it.</T> };
      case 'about': return { id: `about:${step.hoodId}`, title: hood(step.hoodId).name, body: data ? <ExploreAbout hoodId={step.hoodId} /> : waiting };
      case 'where': return { id: `where:${name}`, title: name, body: <ExploreWhere here={{ go: goHere, asking: finding === 'asking', note: hereNote }} onSearch={() => go({ ...ctx, at: 'search' })} cityId={c.id} borough={on.borough} data={data} waiting={waiting} onCity={goCity} onHood={(id) => go(intoHood({ ...on, want: [] }, id))} onAll={() => go({ ...ctx, want: [], at: 'places' })} onCountry={() => go({ ...ctx, at: 'country' })} /> };
      case 'country': return { id: 'country', title: 'Other cities', tall: true, body: <ExploreCountry from={c} onSearch={() => go({ ...ctx, at: 'search' })} onCity={goCity} onHood={(id) => go(intoHood(opening(id.split(':')[0]), id))} /> };
      case 'search': return { id: 'search', title: 'Where to?', tall: true, ownFocus: true, body: <ExploreSearch cityId={c.id} onCity={goCity} onHood={(id) => go(intoHood({ ...on, want: [], borough: undefined }, id))} onPlace={(p) => go({ at: 'place', placeId: p.id, cityId: p.cityId, want: [], hoodId: p.hoodId })} /> };
    }
  })();
  // Search and the country cover the map, so it stays as it was behind them. Under anything shorter its credits and buttons sit above the sheet.
  const panelled = <LiftSheet {...sheet} aside={sheet.aside ? chip : undefined} panel={wide} screen={height} raise={more.times} onBack={step.at === 'open' ? undefined : back}
    room={TAB_SPACE - 8 + Math.max(0, inset.bottom - 12)} onRest={(h) => { if (!sheet.tall) setRest(h); }}>{sheet.body}</LiftSheet>;
  const names = useMemo(() => ({ back: hoodId ? `Back to ${hood(hoodId).name}` : 'Back to the start' }), [hoodId]);
  const map = (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: t.c.water }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {(wide || rest > 0) && <Backdrop key={c.id} cityId={c.id} streets={c.id !== 'shanghai'} height={height} cover={{ top: wide ? 0 : inset.top, bottom: covered }} fit={fit} focus={focus} picked={hoodId} pins={pins} active={one?.id} leaves paths={one?.path ? [one.path] : undefined} fill={fill} onHood={pickHood} onPin={pickPlace} names={names} />}
      {!data && <View style={{ position: 'absolute', left: 0, right: 0, top: Math.max(120, (height - covered) / 2 - 20), alignItems: 'center', pointerEvents: 'box-none' }}>
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.card, borderRadius: 22, paddingHorizontal: 18, paddingVertical: failed ? 4 : 10 }}>{failed ? <Row gap={14}><T v="small" bold>The map didn’t load</T><Button kind="plain" title="Try again" onPress={retry} /></Row> : <T v="small" bold>Opening {c.name}…</T>}</View>
      </View>}
      {(on.at === 'open' || on.at === 'areas') && <>
        <Row gap={8} style={{ position: 'absolute', top: (wide ? 0 : inset.top) + 12, left: 12, right: 12, pointerEvents: 'box-none' }}>
          {on.at === 'open' && behind(on) && <View style={[{ borderRadius: 24 }, t.shadow]}><IconButton icon={ChevronLeft} label="Back" fill={t.c.card} onPress={back} /></View>}
          <Press label={`${spotName}. Change where`} onPress={() => go({ ...ctx, at: 'where' })} style={[{ minHeight: 48, borderRadius: 24, paddingLeft: 18, paddingRight: 14, backgroundColor: t.c.card, flexShrink: 1 }, t.shadow, t.edge]}><Row gap={6}><T bold lines={1} style={{ flexShrink: 1 }}>{spotName}</T><ChevronDown size={18} color={t.c.ink} strokeWidth={2.4} /></Row></Press>
        </Row>
        {/* Above the zoom buttons, in the same column. */}
        <View style={[{ position: 'absolute', right: 10, bottom: covered + 128, borderRadius: 24 }, t.shadow]}><IconButton icon={MapPin} label="See what’s near me" fill={t.c.card} onPress={goNear} /></View>
      </>}
    </View>
  );
  if (wide) return <View style={{ flex: 1, flexDirection: 'row', backgroundColor: t.c.bg }}><View style={{ width: PANEL, borderRightWidth: 1, borderColor: t.c.line }}>{panelled}</View>{map}</View>;
  return <View style={{ flex: 1, backgroundColor: t.c.water }}>{map}{panelled}</View>;
}

/** The same points give the same list, so the map only moves when there's somewhere new to go. */
function useFit(work: () => LatLng[] | undefined) {
  const pts = work(), key = pts?.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says all there is about the points
  return useMemo(() => (pts?.length ? pts.map(({ lat, lng }) => ({ lat, lng })) : undefined), [key]);
}
function Opening({ onSearch, onWant, onElse }: { onSearch: () => void; onWant: (w: Want) => void; onElse: () => void }) {
  const t = useTheme(), fontScale = useFontScale(), big = fontScale > 1.3;
  return (
    <>
      <Press label="Search a city, neighborhood or place" onPress={onSearch} style={[{ minHeight: 54, borderRadius: 18, backgroundColor: t.c.surface, paddingHorizontal: 18 }, t.edge]}><Row gap={12}><Search size={19} color={t.c.muted} strokeWidth={2.4} /><T color={t.c.muted}>Where to?</T></Row></Press>
      <View style={{ flexDirection: 'row', flexWrap: big ? 'wrap' : 'nowrap', justifyContent: 'space-between', rowGap: 10 }}>
        {WANTS.map(({ title, icon, tags }) => { const Icon = TAG_ICON[icon], [bg, fg] = TAG[icon][t.dark ? 'dark' : 'light']; return (
          <Press key={title} label={title} onPress={() => onWant(tags)} style={{ alignItems: 'center', gap: 6, ...(big ? { width: '32%' } : { flex: 1 }) }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon size={22} color={fg} strokeWidth={2.1} /></View><T v="small" bold center lines={1}>{title}</T>
          </Press>); })}
      </View>
      <Button kind="plain" title="Something else" onPress={onElse} style={{ marginBottom: -10 }} />
    </>
  );
}
/** All 13 kinds, with how many there are here. Any mix of them can light up the map. */
function Kinds({ data, onPick }: { data?: CityData; onPick: (w: Want) => void }) {
  const t = useTheme(), [on, setOn] = useState<Want>([]), n = useMemo(() => { const out: Partial<Record<string, number>> = {}; if (data) for (const x of tally(data.places).values()) for (const k of TAGS) out[k] = (out[k] ?? 0) + (x[k] ?? 0); return out; }, [data]);
  return <>
    <Muted>Pick one or more, and we’ll light up where to find them.</Muted>
    <Row wrap>{TAGS.filter((k) => !data || n[k]).map((k) => { const Icon = TAG_ICON[k], [bg, fg] = TAG[k][t.dark ? 'dark' : 'light'], yes = on.includes(k); return <Press key={k} role="checkbox" selected={yes} label={`${TAG[k].many}${data ? `, ${n[k]}` : ''}`} onPress={() => setOn(yes ? on.filter((x) => x !== k) : [...on, k])} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: yes ? t.c.accent : bg }}><Row gap={7}><Icon size={16} color={yes ? t.c.onAccent : fg} strokeWidth={2.4} /><T v="small" bold color={yes ? t.c.onAccent : fg}>{TAG[k].many}{data ? ` ${n[k]!.toLocaleString('en-US')}` : ''}</T></Row></Press>; })}</Row>
    <Button title="Light up the map" disabled={!on.length} onPress={() => onPick(on)} />
  </>;
}
function Waiting({ name, failed, retry }: { name: string; failed: boolean; retry: () => void }) {
  const t = useTheme();
  if (failed) return <Col style={{ alignItems: 'flex-start' }}><T>We couldn’t load {name}. Check your connection.</T><Button title="Try again" onPress={retry} /></Col>;
  return <Col gap={10}><Muted>Getting the places in {name}…</Muted>{[0, 1, 2].map((i) => <View key={i} style={{ height: 46, borderRadius: 16, backgroundColor: t.c.surface }} />)}</Col>;
}
