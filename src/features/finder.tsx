import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MOOD_LABEL, MOODS, TAG, tagOf, TAGS, type Tag } from '@/config/tags';
import { hood, loadedCities } from '@/data';
import { filterCount, findPlaces, inSlices, newYorkNow, NO_FILTERS, readyToSearch, SORT_LABEL, SORTS, type FindContext, type Filters, type Sort } from '@/logic/find';
import { steady, viewScore } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import type { Place } from '@/types';
import { SlidersHorizontal } from '@/ui/icons';
import { Button, Chip, Col, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { PlaceRow, SearchBox, TAG_ICON } from './shared';

const DEEP = ['new-york-ny', 'westchester-ny', 'long-island-ny'], PRICES = ['Free', '$', '$$', '$$$', '$$$$'];
const toggle = <X,>(list: X[], x: X) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

const hoodName = (id: string) => { const h = hood(id); return `${h.name} ${h.borough ?? ''}`; };
/** The state behind a searchable list, kept apart from how it looks so a map can show the same results. */
export function useFinder(places: Place[], q?: string, /** Kinds chosen somewhere else on the page. */ tags?: Tag[], /** For a search across cities. Keep each value the same between draws. */ { here, lead, strict }: Pick<FindContext, 'here' | 'lead' | 'strict'> = {}) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS), [sort, setSort] = useState<Sort>('best');
  const world = useWorld(), v = useStore((s) => s.view), checkins = useStore((s) => s.checkins), homeHood = useStore((s) => s.homeHood);
  const f = useDeferredValue(useMemo(() => ({ ...filters, ...(q !== undefined && { q }), ...(tags && { tags }) }), [filters, q, tags])), home = hood(homeHood);
  const scores = useMemo(() => new Map<string, number>(), [world, v, places]); // eslint-disable-line react-hooks/exhaustive-deps -- scores change with the view
  // Scoring thousands of matches takes a second or more on a phone. Show them after a moment, score the rest in the background, then settle the order.
  const [settled, settle] = useState(0), scoreNow = (p: Place) => { const x = viewScore(world, p, v), s = x.score === null ? 6 : steady(x.score, x.count); scores.set(p.id, s); return s; };
  const { late, ...found } = useMemo(() => { const late: Place[] = []; let until = 0; return { late, ...findPlaces(places, f, sort, {
    scoreOf: (p) => { const s = scores.get(p.id); if (s !== undefined) return s; until ||= performance.now() + 40; if (performance.now() < until) return scoreNow(p); late.push(p); return 6; },
    hoodName, been: new Set(checkins), from: home.lat ? home : undefined, now: newYorkNow(), here, lead, strict,
  }) }; }, [places, f, sort, world, v, checkins, home, scores, settled, here, lead, strict]); // eslint-disable-line react-hooks/exhaustive-deps -- scoreNow follows world and view
  useEffect(() => (late.length ? inSlices(late, scoreNow, () => settle((n) => n + 1)) : undefined), [late]); // eslint-disable-line react-hooks/exhaustive-deps
  // A search box elsewhere on the page can reach every open city, so get those ready before the first word is typed.
  const outside = q !== undefined, open = loadedCities().length;
  useEffect(() => readyToSearch(outside ? loadedCities().flatMap((c) => c.places) : places, hoodName), [outside, open, places]);
  const canNear = !!home.lat && places.some((p) => p.cityId === home.cityId), canOpen = places.some((p) => DEEP.includes(p.cityId));
  const plain = !f.q.trim() && !f.tags.length && !filterCount(f) && sort === 'best';
  return { filters: f, typed: filters.q, setFilters, sort, setSort, found, canNear, canOpen, /** Nothing asked for yet. */ plain, homeName: home.name };
}
export type Finder = ReturnType<typeof useFinder>;

export function FinderBar({ finder: x, placeholder, search = true }: { finder: Finder; placeholder?: string; search?: boolean }) {
  const [open, setOpen] = useState<'sort' | 'filters' | null>(null), t = useTheme(), n = filterCount(x.filters);
  const set = (p: Partial<Filters>) => x.setFilters((f) => ({ ...f, ...p })), has = TAGS.filter((k) => x.found.counts[k] || x.filters.tags.includes(k));
  return (
    <Col gap={12}>
      {search && <SearchBox label="Search these places" placeholder={placeholder ?? 'Try “ramen”, “jazz” or “date night”'} value={x.typed} onChange={(q) => set({ q })} />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        <Chip title="All" on={!x.filters.tags.length} onPress={() => set({ tags: [] })} />
        {has.map((k) => <TagChip key={k} tag={k} n={x.found.counts[k] ?? 0} on={x.filters.tags.includes(k)} onPress={() => x.setFilters((f) => ({ ...f, tags: toggle(f.tags, k) }))} />)}
      </ScrollView>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Muted>{x.found.list.length.toLocaleString('en-US')} {x.found.list.length === 1 ? 'place' : 'places'}</Muted>
        <Row>
          <Press label={`Sort by. Now ${SORT_LABEL[x.sort]}`} onPress={() => setOpen('sort')} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: t.c.surface }}><T v="small" bold>Sort: {SORT_LABEL[x.sort]}</T></Press>
          <Press label={n ? `Filters, ${n} on` : 'Filters'} onPress={() => setOpen('filters')} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: n ? t.c.accent : t.c.surface }}><Row gap={6}><SlidersHorizontal size={15} color={n ? t.c.onAccent : t.c.ink} strokeWidth={2.4} /><T v="small" bold color={n ? t.c.onAccent : t.c.ink}>{n ? `Filters (${n})` : 'Filters'}</T></Row></Press>
        </Row>
      </Row>
      <Sheet open={open === 'sort'} onClose={() => setOpen(null)} title="Sort by">
        <SortChoices finder={x} onPick={() => setOpen(null)} />
      </Sheet>
      <Sheet open={open === 'filters'} onClose={() => setOpen(null)} title="Filters">
        <FilterChoices finder={x} />
        <Button title={`Show ${x.found.list.length.toLocaleString('en-US')} ${x.found.list.length === 1 ? 'place' : 'places'}`} onPress={() => setOpen(null)} />
        {n > 0 && <Button kind="quiet" title="Clear filters" onPress={() => x.setFilters((f) => ({ ...NO_FILTERS, q: f.q, tags: f.tags }))} />}
      </Sheet>
    </Col>
  );
}
export function SortChoices({ finder: x, onPick }: { finder: Finder; onPick?: () => void }) {
  const t = useTheme();
  return <>{SORTS.filter((k) => k !== 'near' || x.canNear).map((k) => <Press key={k} role="radio" selected={x.sort === k} label={SORT_LABEL[k]} onPress={() => { x.setSort(k); onPick?.(); }}><Row gap={14}><View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: x.sort === k ? 7 : 2, borderColor: x.sort === k ? t.c.ink : t.c.muted }} /><T v="item">{k === 'near' ? `Nearest to ${x.homeName}` : SORT_LABEL[k]}</T></Row></Press>)}</>;
}
export function FilterChoices({ finder: x }: { finder: Finder }) {
  const set = (p: Partial<Filters>) => x.setFilters((f) => ({ ...f, ...p }));
  return <>
    <Col gap={8}><T v="item">Good for</T><Row wrap>{MOODS.filter((m) => m !== 'free' && (m !== 'outside' || x.canOpen)).map((m) => <Chip key={m} role="checkbox" title={MOOD_LABEL[m]} on={x.filters.moods.includes(m)} onPress={() => set({ moods: toggle(x.filters.moods, m) })} />)}</Row></Col>
    <Col gap={8}><T v="item">Price</T><Row wrap>{PRICES.map((p, i) => <Chip key={p} role="checkbox" title={p} on={x.filters.prices.includes(i)} onPress={() => set({ prices: toggle(x.filters.prices, i) })} />)}</Row></Col>
    <Col gap={8}><T v="item">Only show</T><Row wrap>
      {x.canOpen && <Chip role="checkbox" title="Open now" on={x.filters.openNow} onPress={() => set({ openNow: !x.filters.openNow })} />}
      <Chip role="checkbox" title="Well known" on={x.filters.known} onPress={() => set({ known: !x.filters.known })} />
      <Chip role="checkbox" title="Places I haven’t been" on={x.filters.fresh} onPress={() => set({ fresh: !x.filters.fresh })} />
    </Row>{x.filters.openNow && <Muted>Open now only counts places whose hours we have confirmed, so some open ones will be missing.</Muted>}</Col>
  </>;
}
export function TagChip({ tag, n, on, onPress }: { tag: Tag; n: number; on: boolean; onPress: () => void }) {
  const t = useTheme(), Icon = TAG_ICON[tag], [bg, fg] = TAG[tag][t.dark ? 'dark' : 'light'];
  return <Press role="checkbox" selected={on} label={`${TAG[tag].many}, ${n}`} onPress={onPress} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: on ? fg : bg }}><Row gap={7}><Icon size={15} color={on ? bg : fg} strokeWidth={2.4} /><T v="small" bold color={on ? bg : fg}>{TAG[tag].many} {n.toLocaleString('en-US')}</T></Row></Press>;
}
/** Grouped by type until someone asks for something, then one sorted list. */
export function FinderResults({ finder: x, withCity, group = true, onPick }: { finder: Finder; withCity?: boolean; group?: boolean; onPick?: (p: Place) => void }) {
  const [n, setN] = useState(12), world = useWorld(), v = useStore((s) => s.view), key = JSON.stringify([x.filters, x.sort]), [was, setWas] = useState(key);
  if (was !== key) { setWas(key); setN(12); }
  const row = (p: Place, full = true) => <PlaceRow key={p.id} place={p} full={full} withCity={withCity} score={viewScore(world, p, v)} onPress={onPick && (() => onPick(p))} />;
  if (!x.found.list.length) return <Col gap={10} style={{ alignItems: 'flex-start' }}><T>Nothing matches all of that.</T><Button kind="quiet" title="Start over" onPress={() => { x.setFilters(NO_FILTERS); x.setSort('best'); }} /></Col>;
  if (group && x.plain) return (
    <Col gap={30}>{TAGS.map((k) => ({ k, list: x.found.list.filter((p) => tagOf(p) === k) })).filter((g) => g.list.length).map(({ k, list }) => (
      <Col key={k} gap={6}>
        <Row style={{ justifyContent: 'space-between' }}><T v="heading">{TAG[k].many}</T>{list.length > 3 && <Button kind="plain" title={`See all ${list.length.toLocaleString('en-US')}`} onPress={() => x.setFilters((f) => ({ ...f, tags: [k] }))} />}</Row>
        <View>{list.slice(0, 3).map((p) => row(p))}</View>
      </Col>))}</Col>
  );
  return <Col gap={12}><View>{x.found.list.slice(0, n).map((p) => row(p))}</View>{x.found.list.length > n && <Button kind="quiet" title="Show more" onPress={() => setN(n + 20)} />}</Col>;
}
