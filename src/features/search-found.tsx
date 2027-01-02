import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { city, cityData, isArea, loadCity, loadedCities } from '@/data';
import { area as say } from '@/logic/describe';
import { isKindWord, plain, SMALL } from '@/logic/find';
import { findCities, startsCity } from '@/logic/find-city';
import { aroundHere, namesakes, placesInArea, readSearch } from '@/logic/search';
import type { Hood, Place } from '@/types';
import { Button, Chip, Col, Muted, Press, Section, T } from '@/ui/kit';
import { FinderBar, FinderResults, useFinder } from './finder';
import { CityResults, CityRow, openPlace, PlaceRow } from './shared';

const NONE: Place[] = [], NYC = 'new-york-ny';
const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island'];
const startsIn = (name: string, k: string) => ` ${plain(name)}`.includes(` ${k}`);
/**
 * Everything one search box finds, the same wherever the box is: the city or neighborhood that was named, then the places in it.
 * Otherwise places around `from` first, and ones in other open cities after. Show it only once something is typed.
 */
export function SearchFound({ q: typed, from, load, bar, failed, onCity, onHood, onPlace = (p) => openPlace(p.id), action }: {
  q: string; /** The city to look around. */ from: string; /** Goes up when a city the page asked for arrives. */ load: number; /** Show the filters and the choice of city. */ bar?: boolean; /** The city to look around couldn't be loaded. */ failed?: boolean;
  onCity: (id: string, borough?: string) => void; onHood: (id: string) => void; onPlace?: (p: Place) => void; action?: ReactNode;
}) {
  const q = useDeferredValue(typed), k = plain(q), here = useMemo(() => aroundHere(city(from)), [from]), [where, setWhere] = useState<string | null>(null), [came, arrive] = useState(0), [lost, setLost] = useState('');
  // Nearest first, and only the ones open when typing started or since asked for.
  const openKey = loadedCities().map((c) => c.city.id).sort((a, b) => Number(b === from) - Number(a === from) || Number(here.has(b)) - Number(here.has(a))).join();
  const pool = useMemo(() => openKey.split(',').flatMap((id) => cityData(id)?.places ?? []), [openKey]), chosen = where && cityData(where) ? where : null;
  // One letter matches nearly everything, and scoring tens of thousands of places for it would freeze a phone.
  const asked = k.length > 1, scope = useMemo(() => (asked ? readSearch(q, pool, here) : null), [asked, q, pool, here, load, came]); // eslint-disable-line react-hooks/exhaustive-deps -- a city that just arrived knows its neighborhoods
  const need = scope && !cityData(scope.area.cityId) ? scope.area.cityId : null;
  useEffect(() => {
    if (!need) return;
    let on = true;
    // A moment's pause, so passing through "Columbus" on the way to "Columbus Circle" fetches nothing.
    const id = setTimeout(() => loadCity(need).then(() => { if (on) arrive((n) => n + 1); }, () => { if (on) setLost(need); }), 350);
    return () => { on = false; clearTimeout(id); };
  }, [need]);
  const places = useMemo(() => (!asked ? NONE : scope ? placesInArea(scope.area) : chosen ? cityData(chosen)!.places : pool), [asked, scope, chosen, pool, came]); // eslint-disable-line react-hooks/exhaustive-deps
  const near = useMemo(() => (chosen && !scope ? undefined : here), [chosen, scope, here]), strict = useMemo(() => startsCity(q), [q]);
  const finder = useFinder(places, scope ? scope.rest : q, undefined, { here: near, lead: scope?.rest ? k : undefined, strict }), n = finder.found.list.length;
  const also = useMemo(() => (scope && !need ? namesakes(q, pool, scope.area, here) : NONE), [scope, need, q, pool, here]);
  // Asking for a kind of place: a city that happens to have the word in its name can wait.
  const kind = !!k && k.split(' ').every((w) => SMALL.has(w) || isKindWord(w)), area = scope?.area, named = !!area && !scope.rest;
  const hoods = useMemo(() => (!asked ? [] : scope?.rest ? (scope.area.borough ? [] : scope.area.hoods) : openKey.split(',').flatMap((id) => cityData(id)?.hoods ?? []).filter((h) => (named ? plain(h.name) === k : startsIn(h.name, k))).sort((a, b) => Number(here.has(b.cityId)) - Number(here.has(a.cityId)) || Number(plain(b.name) === k) - Number(plain(a.name) === k) || b.count - a.count).slice(0, 4)), [asked, scope, openKey, k, here, named]);
  const boroughs = area?.borough ? [area.borough] : k.length > 2 && !scope?.rest && cityData(NYC) ? BOROUGHS.filter((b) => startsIn(b, k)) : [];
  const cities = scope?.rest ? (area!.city ? [area!.city] : []) : findCities(q, { here, limit: kind ? 3 : 8 }).filter((c) => !named || c.id === area.city?.id || plain(c.name) === k || (isArea(c.id) && c.id === area.cityId)); // once it's clear which one, the near misses only get in the way
  const areas = <>
    {boroughs.map((b) => <CityRow key={b} c={{ ...city(NYC), name: b }} note="New York City" onPress={() => onCity(NYC, b)} />)}
    {cities.length > 0 && <CityResults q={q} list={cities} onPick={(c) => onCity(c.id)} />}
  </>;
  const hoodRows = hoods.length > 0 && <Section title={from === 'westchester-ny' || from === 'long-island-ny' ? 'Towns and neighborhoods' : 'Neighborhoods'}><View>{hoods.map((h: Hood) => <Press key={h.id} label={`${h.name}, ${city(h.cityId).name}`} onPress={() => onHood(h.id)} style={{ minHeight: 56 }}><T v="item">{h.name}</T><Muted>{h.borough ? `${h.borough}, ` : ''}{city(h.cityId).name}</Muted></Press>)}</View></Section>;
  const title = area ? `Places ${area.where}` : 'Places', filtered = finder.filters.tags.length > 0 || finder.filters.prices.length > 0 || finder.filters.moods.length > 0 || finder.filters.known || finder.filters.openNow || finder.filters.fresh;
  const open = loadedCities().filter((c) => here.has(c.city.id)), chips = bar && !scope && open.length > 1;
  const none = failed && !pool.length ? 'We couldn’t load places. Check your connection.' : scope?.rest ? `Nothing for “${scope.rest}” ${area!.where}.` : `Nothing around ${say(city(from).name)} matches “${q.trim()}”. For somewhere else, add the city, like “museums in Chicago”.`;
  const found = asked && (need || n || filtered || !(cities.length || hoods.length || boroughs.length)) && (
    <Section title={title} action={action}>
      {chips && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}><Chip title="Everywhere" on={!chosen} onPress={() => setWhere(null)} />{open.map((c) => <Chip key={c.city.id} title={c.city.name} on={chosen === c.city.id} onPress={() => setWhere(c.city.id)} />)}</ScrollView>}
      {need ? (lost === need ? <Muted>We couldn’t load {area!.name}. Check your connection.</Muted> : <Muted>Opening {area!.name}…</Muted>)
        : n || filtered ? <>{bar && <FinderBar finder={finder} search={false} />}<FinderResults finder={finder} withCity={!area} group={false} onPick={onPlace} /></> : <Muted>{none}</Muted>}
    </Section>
  );
  if (!k) return null;
  const first = <>{(cities.length > 0 || boroughs.length > 0) && <View>{areas}</View>}{hoodRows}</>;
  return (
    <Col gap={24}>
      {(!kind || named) && first}
      {found}
      {also.length > 0 && <Section title={`Elsewhere, with “${q.trim()}” in the name`}><View>{also.map((p) => <PlaceRow key={p.id} place={p} withCity onPress={() => onPlace(p)} />)}</View></Section>}
      {kind && !named && first}
    </Col>
  );
}
