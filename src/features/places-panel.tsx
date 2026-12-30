import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { city, hood } from '@/data';
import { rankedAs } from '@/logic/ranking';
import { citiesOf, countByCategory, sortVisits, type Visit } from '@/logic/visits';
import { useStore } from '@/store';
import { CATEGORY_LABEL, type Category, type Hood, type Place } from '@/types';
import { CityMap, type Pin } from '@/ui/city-map';
import { Bookmark, Check, ChevronDown, ChevronRight, type LucideIcon } from '@/ui/icons';
import { Button, Chip, Col, Muted, Press, Row, Score, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { kindLine, openPlace, PlaceRow } from './shared';

type Tab = 'been' | 'want';
/** Pins past this many only cover each other up. */
const MOST_PINS = 40, FIRST_ROWS = 8, FIRST_OF_EACH = 3, ROOM = 0.018; // degrees, a little over a mile
const NAMES = { back: 'Back to the pins' };

/**
 * Someone's places: Been and Want to go, then a map. Tapping one opens its list and narrows the map to match.
 * The You page and every friend's page use this, so both read the same way.
 */
export function PlacesPanel({ been, wants, who, homeCityId, fill, onRank }: {
  been: Visit[]; wants: Place[]; /** A friend's name. Left out on your own page. */ who?: string; homeCityId: string; fill?: (h: Hood) => string; /** Your own page only: finish ranking a place. */ onRank?: (id: string) => void;
}) {
  const t = useTheme(), { wide } = useLayout();
  const [tab, setTab] = useState<Tab | null>(null), [cat, setCat] = useState<Category | null>(null), [all, setAll] = useState(false), [picked, setPicked] = useState<string | null>(null);
  const ranked = useMemo(() => sortVisits(been), [been]);
  const cities = useMemo(() => { const ids = citiesOf([...been.map((v) => v.place), ...wants]); return ids.length ? ids : [homeCityId]; }, [been, wants, homeCityId]);
  const cityId = picked && cities.includes(picked) ? picked : cities.includes(homeCityId) ? homeCityId : cities[0];
  const listed = useMemo(() => (tab === 'been' ? ranked.map((v) => v.place) : tab === 'want' ? wants : []), [tab, ranked, wants]);
  const kinds = useMemo(() => countByCategory(listed), [listed]), kind = kinds.some((k) => k.c === cat) ? cat : null;
  const pins = useMemo(() => {
    const on = (p: Place) => p.cityId === cityId && (!kind || rankedAs(p) === kind), at = (p: Place) => ({ id: p.id, lat: p.lat, lng: p.lng });
    const went = tab === 'want' ? [] : ranked.filter((v) => on(v.place)).map((v): Pin => ({ ...at(v.place), name: `${v.place.name}, ${v.score === null ? 'been' : v.score.toFixed(1)}`, label: v.score === null ? '✓' : v.score.toFixed(1), tone: (v.score ?? 0) >= 8.5 ? 'hot' : 'soft' }));
    const next = tab === 'been' ? [] : wants.filter(on).map((p): Pin => ({ ...at(p), name: `${p.name}, want to go`, label: '★', tone: 'ink' }));
    return [...went, ...next].slice(0, MOST_PINS);
  }, [ranked, wants, tab, kind, cityId]);
  // Room around the pins, so one or two on their own still show which part of the city they're in.
  const fit = useMemo(() => pins.flatMap((p) => [{ lat: p.lat - ROOM, lng: p.lng - ROOM }, { lat: p.lat + ROOM, lng: p.lng + ROOM }]), [pins]);
  const open = (x: Tab) => { setTab(tab === x ? null : x); setCat(null); setAll(false); };
  const rows = listed.filter((p) => !kind || rankedAs(p) === kind), shown = all ? rows : rows.slice(0, FIRST_ROWS), split = tab === 'been' && !kind && kinds.length > 1, scores = useMemo(() => new Map(been.map((v) => [v.place.id, v.score])), [been]);
  const row = (p: Place, i: number) => {
    const score = scores.get(p.id) ?? null, unranked = tab === 'been' && score === null;
    return <PlaceRow key={p.id} place={p} n={tab === 'been' && !unranked ? i + 1 : undefined} note={`${kindLine(p)}, ${hood(p.hoodId).name}`} onPress={unranked && onRank ? () => onRank(p.id) : undefined}
      right={tab === 'want' ? <ChevronRight size={18} color={t.c.muted} /> : unranked && onRank ? <T v="small" bold>Rank it</T> : <Score score={score} />} />;
  };
  return (
    <Col gap={14}>
      <Row gap={12}>
        <Tile icon={Check} title="Been" n={been.length} on={tab === 'been'} onPress={() => open('been')} />
        <Tile icon={Bookmark} title="Want to go" n={wants.length} on={tab === 'want'} onPress={() => open('want')} />
      </Row>
      {tab && (listed.length ? <Col gap={10}>
        {kinds.length > 1 && <Row wrap><Chip title={`All ${listed.length}`} on={!kind} onPress={() => { setCat(null); setAll(false); }} />{kinds.map(({ c, n }) => <Chip key={c} title={`${CATEGORY_LABEL[c]} ${n}`} on={kind === c} onPress={() => { setCat(c); setAll(false); }} />)}</Row>}
        {/* Each category is its own ranking, so each has its own numbers. */}
        {split ? <Col gap={22} style={{ paddingTop: 8 }}>{kinds.map(({ c, n }) => (
          <Col key={c} gap={4}>
            <Row style={{ justifyContent: 'space-between' }}><T v="heading">{CATEGORY_LABEL[c]}</T>{n > FIRST_OF_EACH && <Button kind="plain" title={`See all ${n}`} onPress={() => { setCat(c); setAll(true); }} />}</Row>
            <View>{rows.filter((p) => rankedAs(p) === c).slice(0, FIRST_OF_EACH).map(row)}</View>
          </Col>))}</Col> : <View>{shown.map(row)}</View>}
        {!split && rows.length > shown.length && <Button kind="quiet" title={`Show all ${rows.length}`} onPress={() => setAll(true)} />}
      </Col> : <T>{who ? `Nothing on ${who}’s list yet.` : tab === 'been' ? 'Nowhere yet. Open a place you’ve been to and tap “Been here”.' : 'Nothing saved yet. Open any place and tap “Want to go”.'}</T>)}
      {cities.length > 1 && <Row wrap>{cities.map((c) => <Chip key={c} title={city(c).name} on={c === cityId} onPress={() => setPicked(c)} />)}</Row>}
      <CityMap key={cityId} cityId={cityId} height={wide ? 420 : 300} pins={pins} fit={fit} fill={fill} names={NAMES} onPin={openPlace} onHood={(id) => router.push({ pathname: '/hood/[id]', params: { id } })} />
      <Muted>Numbers are scores. Stars are places to go next.</Muted>
    </Col>
  );
}
function Tile({ icon: Icon, title, n, on, onPress }: { icon: LucideIcon; title: string; n: number; on: boolean; onPress: () => void }) {
  const t = useTheme(), fg = on ? t.c.onAccent : t.c.ink;
  return (
    <Press label={`${title}, ${n} ${n === 1 ? 'place' : 'places'}`} selected={on} onPress={onPress} style={{ flex: 1, borderRadius: t.radius, padding: 16, backgroundColor: on ? t.c.accent : t.c.surface }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="title" color={fg}>{n}</T><Icon size={20} color={fg} strokeWidth={2.4} /></Row>
      <T v="item" color={fg}>{title}</T>
    </Press>
  );
}
/** A line that opens to show more, so a long page starts short. */
export function Fold({ title, value, children }: { title: string; value?: string; children: ReactNode }) {
  const t = useTheme(), [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: 1, borderColor: t.c.line }}>
      <Press label={`${title}, ${open ? 'open' : 'closed'}`} onPress={() => setOpen(!open)} style={{ minHeight: 60 }}>
        <Row gap={12}><T v="item">{title}</T><View style={{ flex: 1 }}>{!!value && <Muted lines={1} style={{ textAlign: 'right' }}>{value}</Muted>}</View><View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={t.c.muted} /></View></Row>
      </Press>
      {open && <Col gap={14} style={{ paddingTop: 4, paddingBottom: 22 }}>{children}</Col>}
    </View>
  );
}
/** Saves a place for later. Gone once you've been, since it has moved to the other list. */
export function WantButton({ id }: { id: string }) {
  const on = useStore((s) => s.wants.includes(id)), been = useStore((s) => s.checkins.includes(id)), toggle = useStore((s) => s.toggleWant);
  if (been) return null;
  return <Button kind="quiet" icon={on ? Check : Bookmark} title={on ? 'On your Want to go list' : 'Want to go'} onPress={() => toggle(id)} />;
}
