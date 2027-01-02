import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { TAGS } from '@/config/tags';
import { categoryOf, hood, placesIn } from '@/data';
import { WHY_NOT } from '@/data/location';
import { wantTitle, type Want } from '@/logic/explore';
import { filterCount, NO_FILTERS, SORT_LABEL } from '@/logic/find';
import { miles } from '@/logic/geo';
import { bucketOf } from '@/logic/ranking';
import { viewScore } from '@/logic/ratings';
import { useStatus, useStore, useViewLabel, useWorld, visitedIn } from '@/store';
import type { Place } from '@/types';
import { Check, ChevronRight, ListOrdered, MapPin, SlidersHorizontal } from '@/ui/icons';
import { Bar, Button, Chip, Col, Muted, Press, Row, Score, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { Celebrate, type Win } from './celebrate';
import { FilterChoices, SortChoices, TagChip, type Finder } from './finder';
import { FriendGuides } from './friend-guides';
import { HoursPill } from './hours';
import { LocalTaste } from './local-taste';
import type { Nearby } from './nearby';
import { PlaceLook } from './place-preview';
import { Fold } from './places-panel';
import { RankSheet } from './rank';
import { kindLine, PlaceRow, SampleNote, SearchBox, StatusBadge, TooFew, ViewSwitcher } from './shared';
import { Tips } from './tips';

/** The best few places, with everything that changes the list behind one button and a row of kinds. */
export function ExplorePlaces({ finder: x, list, n, near, want, onWant, onPick, onMore, onAdjust, onSearch, onMap, about }: {
  finder: Finder; list: Place[]; /** How many to show. */ n: number; near?: Nearby; want: Want; onWant: (w: Want) => void; onPick: (id: string) => void; onMore: () => void; onAdjust: () => void; onSearch: () => void; onMap: () => void; about?: { title: string; go: () => void };
}) {
  const t = useTheme(), world = useWorld(), v = useStore((s) => s.view), who = useViewLabel(), far = useMemo(() => new Map(near?.list.map((q) => [q.p.id, q.d])), [near?.list]);
  if (near && !near.ready) {
    const no = near.state === 'refused' || near.state === 'failed';
    return <>
      <T>{no ? WHY_NOT[near.state as keyof typeof WHY_NOT] : 'See what’s good within a short walk. Your location stays on this device and isn’t saved.'}</T>
      <Row wrap><Button style={{ flexGrow: 1 }} icon={MapPin} disabled={near.state === 'asking' || !!near.at} title={near.state === 'asking' ? 'Finding you…' : near.at ? 'Looking around…' : no ? 'Try again' : 'Use my location'} onPress={() => void near.ask()} />
        {no && <><Button style={{ flexGrow: 1 }} kind="quiet" title="Search" onPress={onSearch} /><Button style={{ flexGrow: 1 }} kind="quiet" title="Pick on the map" onPress={onMap} /></>}</Row>
    </>;
  }
  if (near && !near.any) return <><T>{near.failed ? 'We couldn’t load the places around you. Check your connection.' : 'Nothing on our map within a mile and a half of you.'}</T><Button kind="quiet" title={near.failed ? 'Try again' : 'Search somewhere else'} onPress={near.failed ? near.retry : onSearch} /></>;
  const on = filterCount(x.filters) + Number(!!x.typed.trim()) + Number(x.sort !== 'best');
  const kinds = TAGS.filter((k) => x.found.counts[k] && !want.includes(k)); // what's chosen is on the chip by the title
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        <Press label={`Scores by ${who}, sort and filters${on ? `, ${on} on` : ''}`} onPress={onAdjust} style={{ paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: on ? t.c.accent : t.c.surface }}><Row gap={7}><SlidersHorizontal size={15} color={on ? t.c.onAccent : t.c.ink} strokeWidth={2.4} /><T v="small" bold color={on ? t.c.onAccent : t.c.ink}>{who}{on ? ` +${on}` : ''}</T></Row></Press>
        {kinds.map((k) => <TagChip key={k} tag={k} n={x.found.counts[k] ?? 0} on={false} onPress={() => onWant([k])} />)}
      </ScrollView>
      {list.length ? <View>{list.slice(0, n).map((p) => { const d = far.get(p.id), s = viewScore(world, p, v); return d === undefined
        ? <PlaceRow key={p.id} slim place={p} score={s} onPress={() => onPick(p.id)} />
        : <Col key={p.id} gap={0}><PlaceRow slim place={p} score={s} note={`${kindLine(p)}, ${d < 0.08 ? 'right by you' : `about ${miles(d)} away`}`} onPress={() => onPick(p.id)} /><View style={{ marginLeft: 58, marginBottom: 6 }}><HoursPill place={p} at={near!.now} /></View></Col>; })}</View>
        : near && near.hide && !near.list.length ? <Col style={{ alignItems: 'flex-start' }}><T>Everything we know of close by is likely closed right now.</T><Button kind="quiet" title="Show them anyway" onPress={() => near.setHide(false)} /></Col>
          : <Col style={{ alignItems: 'flex-start' }}><T>Nothing matches all of that.</T><Button kind="quiet" title="Start over" onPress={() => { x.setFilters(NO_FILTERS); x.setSort('best'); onWant([]); }} /></Col>}
      {list.length > n && <Button kind="quiet" title="Show more" label={`Show more of ${list.length.toLocaleString('en-US')} places`} onPress={onMore} />}
      {near && <Muted>Straight-line distances. Open and closed are our best guess from listed or typical hours, so check before you go.</Muted>}
      {about && <Press label={about.title} onPress={about.go} style={{ minHeight: 56, borderTopWidth: 1, borderColor: t.c.line }}><Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{about.title}</T><ChevronRight size={18} color={t.c.muted} /></Row></Press>}
    </>
  );
}

/** Whose scores, the order and the filters. */
export function ExploreAdjust({ finder: x, cityId, count, want, onWant, near, onDone }: { finder: Finder; cityId: string; count: number; want: Want; onWant: (w: Want) => void; near?: Nearby; onDone: () => void }) {
  const n = filterCount(x.filters), who = useViewLabel();
  return (
    <>
      <View>
        <Fold title="Whose scores" value={who}><ViewSwitcher cityId={cityId} /></Fold>
        <Fold title="Kinds" value={want.length ? wantTitle(want) : 'All'}><Row wrap>{TAGS.filter((k) => x.found.counts[k] || want.includes(k)).map((k) => <TagChip key={k} tag={k} n={x.found.counts[k] ?? 0} on={want.includes(k)} onPress={() => onWant(want.includes(k) ? want.filter((y) => y !== k) : [...want, k])} />)}</Row></Fold>
        <Fold title="Sort by" value={SORT_LABEL[x.sort]}><Col gap={0}><SortChoices finder={x} /></Col></Fold>
        <Fold title="Filters" value={n ? `${n} on` : 'None'}><FilterChoices finder={x} />{near && <Row><Chip role="checkbox" title="Hide likely closed" on={near.hide} onPress={() => near.setHide(!near.hide)} /></Row>}{n > 0 && <Button kind="plain" title="Clear filters" onPress={() => x.setFilters((f) => ({ ...NO_FILTERS, q: f.q }))} />}</Fold>
        <Fold title="Search these places" value={x.typed}><SearchBox label="Search these places" placeholder="Try “ramen”, “jazz” or “date night”" value={x.typed} onChange={(q) => x.setFilters((f) => ({ ...f, q }))} /></Fold>
      </View>
      <Button title={`Show ${count.toLocaleString('en-US')} ${count === 1 ? 'place' : 'places'}`} onPress={onDone} />
      {near && <Button kind="plain" title="Forget where I am" onPress={() => { near.clear(); onDone(); }} />}
      <SampleNote />
    </>
  );
}

/** A photo, a few lines, and the two things people do with a place. The rest is on its own page. */
export function ExplorePlace({ p }: { p: Place }) {
  const world = useWorld(), v = useStore((s) => s.view), who = useViewLabel(), checkins = useStore((s) => s.checkins), pile = useStore((s) => bucketOf(s.ranking, p.id)), checkIn = useStore((s) => s.checkIn);
  const [win, setWin] = useState<Win | null>(null), [ranking, setRanking] = useState(false), been = checkins.includes(p.id), s = viewScore(world, p, v);
  const here = () => {
    if (been) return setRanking(true);
    const before = visitedIn(checkins, p.hoodId);
    const wanted = useStore.getState().wants.includes(p.id);
    checkIn(p.id); cheer();
    setWin({ place: p, hood: hood(p.hoodId), before, after: visitedIn(useStore.getState().checkins, p.hoodId), wanted });
  };
  return (
    <>
      <PlaceLook key={p.id} p={p} head={<Row gap={12}><Score score={s.score} /><View style={{ flex: 1 }}><T bold>{who}</T><Muted>{s.count} {s.count === 1 ? 'rating' : 'ratings'}</Muted></View></Row>} action={{ title: !been ? 'Been here' : pile ? 'Rank it again' : 'Rank it', icon: been ? ListOrdered : Check, onPress: here }} more="Everything about this place" />
      <TooFew s={s} />
      <Celebrate win={win} onClose={(rank) => { setWin(null); if (rank) setRanking(true); }} />
      <RankSheet placeId={p.id} open={ranking} onClose={() => setRanking(false)} />
    </>
  );
}

/** What used to sit under the list: each opens on its own, and nothing is worked out before then. */
export function ExploreAbout({ hoodId }: { hoodId: string }) {
  const s = useStatus(hoodId), h = hood(hoodId), places = useMemo(() => placesIn([hoodId]), [hoodId]), picked = useMemo(() => [hoodId], [hoodId]);
  return (
    <>
      <View>
        <Fold title="Your progress" value={s.label}><Row gap={14}><StatusBadge level={s.level} size={64} /><Col gap={5} style={{ flex: 1 }}><T v="item">{s.visited} of {s.total} places</T><Bar value={s.share} /><Muted>{s.next ? `${s.need} more to reach ${s.next}` : 'Top of the ladder.'}</Muted></Col></Row></Fold>
        <Fold title="What locals go for"><LocalTaste hoodId={hoodId} /><Muted>Shows once enough people from {h.name} and elsewhere have rated the same places.</Muted></Fold>
        <Fold title="Friends’ days here"><FriendGuides cityId={h.cityId} picked={picked} /></Fold>
        <Fold title="Tips"><Tips places={places} limit={4} showPlace /></Fold>
      </View>
      <SampleNote />
    </>
  );
}
