import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { TAG, tagOf, TAGS, type Tag } from '@/config/tags';
import { city } from '@/data';
import { defaultOptions } from '@/features/guide';
import { Loading } from '@/features/shared';
import { AddPlaces } from '@/features/shared-lists-add';
import { PeopleSheet, SettingsSheet } from '@/features/shared-lists-manage';
import { Faces, usePlaces } from '@/features/shared-lists-parts';
import { DaySheet, ItemRow, NotesSheet } from '@/features/shared-lists-place';
import { canSee } from '@/logic/ratings';
import { addDays, byVotes, dayName, dayToPlan, inDays, numbered, step, undoOf, weekdayOf, whenLine, type Op, type SharedItem, type SharedList } from '@/logic/shared-lists';
import { useStore, useWorld, type Trip } from '@/store';
import { change, refreshList, useMe, useSharedList } from '@/store/shared-lists';
import { CityMap, type Pin } from '@/ui/city-map';
import { MoreHorizontal, Plus, Route, Users, X } from '@/ui/icons';
import { Button, Chip, Col, IconButton, Muted, Page, Press, Row, Segments, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const EVERY = 15000;
export default function SharedListPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), me = useMe(), { list, failed } = useSharedList(id);
  // Other people change this too. Look again on opening, on coming back, and now and then while it's on screen.
  useFocusEffect(useCallback(() => {
    const look = () => { if (!['background', 'inactive'].includes(AppState.currentState ?? '')) void refreshList(id); };
    look();
    const timer = me === 'me' ? undefined : setInterval(look, EVERY), back = AppState.addEventListener('change', look);
    return () => { clearInterval(timer); back.remove(); };
  }, [id, me]));
  if (list === undefined) return <Page back><Loading name="your list" failed={failed} retry={() => void refreshList(id)} /></Page>;
  if (!list) return <Page back><Col gap={6}><T v="title">This list isn’t here</T><T>It may have been deleted, or you’re not on it any more.</T></Col><Button title="See your lists" onPress={() => router.replace('/friends')} /></Page>;
  return <Open key={list.id} list={list} me={me} />;
}

type View_ = 'all' | 'days' | 'map';
function Open({ list, me }: { list: SharedList; me: string }) {
  const t = useTheme(), w = useWorld(), saveTrip = useStore((s) => s.saveTrip), [view, setView] = useState<View_>('all'), [tag, setTag] = useState<Tag | null>(null);
  const [sheet, setSheet] = useState<'add' | 'people' | 'settings' | { notes: string } | { day: string } | null>(null), [problem, setProblem] = useState(''), [undo, setUndo] = useState<{ name: string; op: Op } | null>(null), [noPlan, setNoPlan] = useState<{ day: number; line: string } | null>(null);
  const ids = useMemo(() => list.items.map((x) => x.placeId), [list.items]), { find, failed, retry } = usePlaces(ids), placeOf = (id: string) => { const x = find(id); return x.state === 'here' ? x.place : undefined; };
  const act = (asked: Op) => {
    // Putting back something just taken off brings its votes and notes with it.
    const again = asked.do === 'add' && undo?.op.do === 'restore' && undo.op.item.placeId === asked.place, op = again ? undo.op : asked;
    setProblem(''); setNoPlan(null); if (again || op.do === 'restore') setUndo(null);
    return change(list.id, op).then((line) => { setProblem(line); return line; });
  };
  const remove = (it: SharedItem) => {
    const back = undoOf(list, it.placeId);
    setUndo(back && { name: placeOf(it.placeId)?.name ?? 'that place', op: back });
    void act({ do: 'remove', place: it.placeId }).then((bad) => { if (bad) setUndo(null); });
  };
  const show = (s: typeof sheet) => { setProblem(''); setSheet(s); };
  const counts = new Map<Tag, number>(); ids.forEach((id) => { const p = placeOf(id); if (p) counts.set(tagOf(p), (counts.get(tagOf(p)) ?? 0) + 1); });
  const only = tag && counts.has(tag) ? tag : null, fits = (it: SharedItem) => { const p = placeOf(it.placeId); return !only || (!!p && tagOf(p) === only); };
  const cities = [...new Set(ids.flatMap((id) => placeOf(id)?.cityId ?? []))], many = cities.length > 1 || (!!cities[0] && cities[0] !== list.cityId);
  const target = sheet && typeof sheet === 'object' ? ('notes' in sheet ? sheet.notes : sheet.day) : null, picked = list.items.find((x) => x.placeId === target), pickedName = (target && placeOf(target)?.name) || 'this place';
  const row = (it: SharedItem, n?: number, shown?: SharedItem[]) => {
    const x = find(it.placeId), up = shown && step(shown, it.placeId, -1), down = shown && step(shown, it.placeId, 1);
    return <ItemRow key={it.placeId} list={list} item={it} me={me} n={n} withCity={many} place={x.state === 'here' ? x.place : undefined} missing={x.state === 'gone' ? 'This place isn’t on our map any more.' : x.state === 'failed' ? 'We couldn’t load this place.' : undefined}
      act={act} remove={() => remove(it)} onNotes={() => show({ notes: it.placeId })} onDay={() => show({ day: it.placeId })} {...(shown && { earlier: up ? () => void act(up) : null, later: down ? () => void act(down) : null })} />;
  };
  const makePlan = (day: number) => {
    const on = list.items.filter((x) => x.day === day), here = on.map((x) => placeOf(x.placeId)), first = here.find((p) => !!p);
    if (on.some((x) => ['loading', 'failed'].includes(find(x.placeId).state))) return setNoPlan({ day, line: 'Some of these places haven’t loaded yet. Try again in a moment.' });
    const got = dayToPlan(here, { ...defaultOptions(first?.cityId), ...(list.starts && { weekday: weekdayOf(addDays(list.starts, day - 1)) }) }, (id) => city(id).name);
    if ('problem' in got) return setNoPlan({ day, line: got.problem });
    // Friends whose tastes you can see come along on the plan too.
    const party = list.people.map((p) => p.id).filter((id) => w.friendIds.has(id) && canSee(w, id));
    const trip: Trip = { id: `t${Date.now().toString(36)}`, title: `${list.title}${list.days > 1 ? `, day ${day}` : ''}`, cityId: first!.cityId, hoodIds: got.plan.areas, mode: 'mix', options: got.options, swipes: {}, must: [], later: [], plan: got.plan, own: true, ...(party.length && { party }) };
    saveTrip(trip);
    router.push({ pathname: '/trip/[id]', params: { id: trip.id } });
  };
  const shownAll = byVotes(list.items.filter(fits)), sub = [list.cityId && city(list.cityId).name, whenLine(list), `${list.items.length} ${list.items.length === 1 ? 'place' : 'places'}`].filter(Boolean).join('. ');
  const open = sheet !== null;
  return (
    <Page back max={760} footer={!open && (undo || problem) ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, paddingLeft: 16 }}><Row gap={4}><T style={{ flex: 1, paddingVertical: 8 }}>{problem || `Took off ${undo!.name}.`}</T>
      {!problem && undo && <Button kind="plain" title="Undo" onPress={() => { void act(undo.op); }} style={{ paddingHorizontal: 12 }} />}<IconButton icon={X} label="Dismiss" fill="transparent" size={44} onPress={() => { setProblem(''); setUndo(null); }} /></Row></View> : undefined}>
      <Col gap={12}>
        <Row style={{ alignItems: 'flex-start' }}><Col gap={4} style={{ flex: 1 }}><T v="title">{list.title}</T><Muted>{sub}</Muted></Col><IconButton icon={MoreHorizontal} label="List settings" size={44} onPress={() => show('settings')} /></Row>
        <Row wrap style={{ justifyContent: 'space-between' }}><Press label={`People, ${list.people.length}`} onPress={() => show('people')}><Faces people={list.people} /></Press><Row wrap><Button kind="quiet" icon={Users} title="Invite" onPress={() => show('people')} /><Button icon={Plus} title="Add places" onPress={() => show('add')} /></Row></Row>
        {me === 'me' && <Muted>The friends on this list are samples, and so are their picks and votes. It stays on this device.</Muted>}
      </Col>
      {!list.items.length ? <Col gap={6}><T v="heading">Nothing on it yet</T><T>Add a few places you’d like to go. Everyone here can do the same, then vote for the best ones.</T></Col> : <>
        <Col gap={12}>
          <Segments label="View" value={view} onChange={setView} options={[{ id: 'all', title: 'All' }, { id: 'days', title: 'Days' }, { id: 'map', title: 'Map' }]} />
          {counts.size > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="Every kind" on={!only} onPress={() => setTag(null)} />{TAGS.filter((k) => counts.has(k)).map((k) => <Chip key={k} title={`${TAG[k].many} ${counts.get(k)}`} on={only === k} onPress={() => setTag(only === k ? null : k)} />)}</ScrollView>}
        </Col>
        {!!failed.length && <Col gap={8} style={{ alignItems: 'flex-start' }}><T>We couldn’t load the places in {failed.map((c) => city(c).name).join(' and ')}.</T><Button kind="quiet" title="Try again" onPress={retry} /></Col>}
        {view === 'all' && <Col gap={8}>{shownAll.map((it) => row(it))}</Col>}
        {view === 'days' && inDays(list).map(({ day, items }) => {
          const shown = items.filter(fits);
          return (
            <Col key={day ?? 0} gap={6}>
              <Row style={{ justifyContent: 'space-between' }}><T v="heading" style={{ flexShrink: 1 }}>{dayName(list, day)}</T><Muted>{shown.length} {shown.length === 1 ? 'place' : 'places'}</Muted></Row>
              {!shown.length && <Muted>{items.length ? 'Nothing of that kind.' : day ? 'Nothing yet. Use “Pick a day” on a place to put it here.' : 'Everything has a day.'}</Muted>}
              {shown.map((it) => row(it, day ? items.indexOf(it) + 1 : undefined, day ? shown : undefined))}
              {!!day && !!items.length && <Col gap={4} style={{ alignItems: 'flex-start' }}><Button kind="quiet" icon={Route} title={`Turn Day ${day} into a plan`} onPress={() => makePlan(day)} />{noPlan?.day === day && <T>{noPlan.line}</T>}</Col>}
            </Col>);
        })}
        {view === 'map' && <OnMap list={list} cities={cities} tag={only} find={find} />}
      </>}
      <AddPlaces list={list} me={me} open={sheet === 'add'} onClose={() => setSheet(null)} act={(op) => void act(op)} remove={remove} problem={problem} />
      <PeopleSheet list={list} me={me} open={sheet === 'people'} onClose={() => setSheet(null)} act={(op) => void act(op)} problem={problem} />
      <SettingsSheet list={list} me={me} open={sheet === 'settings'} onClose={() => setSheet(null)} act={(op) => void act(op)} problem={problem} />
      <DaySheet list={list} item={sheet && typeof sheet === 'object' && 'day' in sheet ? picked : undefined} name={pickedName} me={me} onClose={() => setSheet(null)} act={(op) => void act(op)} />
      <NotesSheet list={list} item={sheet && typeof sheet === 'object' && 'notes' in sheet ? picked : undefined} name={pickedName} me={me} onClose={() => setSheet(null)} act={act} problem={problem} />
    </Page>
  );
}

/** Everything in one city at a time, numbered in the order the days go. */
function OnMap({ list, cities, tag, find }: { list: SharedList; cities: string[]; tag: Tag | null; find: ReturnType<typeof usePlaces>['find'] }) {
  const { wide } = useLayout(), [at, setAt] = useState<string>(), [day, setDay] = useState<number | null | undefined>(undefined), [active, setActive] = useState<string>();
  const cityId = at && cities.includes(at) ? at : list.cityId && cities.includes(list.cityId) ? list.cityId : cities[0], only = typeof day === 'number' && day > list.days ? undefined : day;
  // Kept the same between renders, so the map doesn't start its route again.
  const rows = useMemo(() => numbered(list, only).flatMap(({ item, n }) => { const x = find(item.placeId); return x.state === 'here' && x.place.cityId === cityId && (!tag || tagOf(x.place) === tag) ? [{ item, n, p: x.place }] : []; }), [list, only, cityId, tag, find]);
  const route = useMemo(() => (typeof only === 'number' ? rows.map(({ p }) => p) : undefined), [rows, only]), pins = useMemo(() => rows.map(({ item, n, p }): Pin => ({ id: item.placeId, lat: p.lat, lng: p.lng, label: n ? String(n) : '•', name: `${p.name}, ${dayName(list, item.day)}`, tone: n ? 'hot' : 'soft' })), [rows, list]);
  const on = rows.find((r) => r.item.placeId === active), used = new Set(list.items.map((x) => x.day));
  if (!cityId) return <Muted>Loading the map…</Muted>;
  return (
    <Col gap={12}>
      {cities.length > 1 && <Row wrap>{cities.map((c) => <Chip key={c} title={city(c).name} on={c === cityId} onPress={() => { setAt(c); setActive(undefined); }} />)}</Row>}
      {used.size > 1 && <Row wrap><Chip title="Every day" on={only === undefined} onPress={() => setDay(undefined)} />{Array.from({ length: list.days }, (_, i) => i + 1).filter((d) => used.has(d)).map((d) => <Chip key={d} title={`Day ${d}`} on={only === d} onPress={() => setDay(d)} />)}{used.has(null) && <Chip title="Not planned yet" on={only === null} onPress={() => setDay(null)} />}</Row>}
      {pins.length ? <CityMap key={`${cityId}|${only}`} cityId={cityId} fit={pins} pins={pins} active={active} onPin={setActive} height={wide ? 520 : 360} streets route={route} /> : <Muted>Nothing here to show on the map.</Muted>}
      <View>{rows.map(({ item, n, p }) => <Press key={item.placeId} role="radio" selected={on?.item === item} label={`${n ? `${n}. ` : ''}${p.name}, ${dayName(list, item.day)}`} onPress={() => setActive(item.placeId)}><Row gap={12}><T v="item" style={{ width: 28 }}>{n ?? '•'}</T><View style={{ flex: 1 }}><T bold={on?.item === item} lines={1}>{p.name}</T></View><Muted>{item.day ? `Day ${item.day}` : 'Not planned'}</Muted></Row></Press>)}</View>
    </Col>
  );
}
