import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityData, loadCity } from '@/data';
import { citiesNear, useHere, WHY_NOT } from '@/data/location';
import { km, miles } from '@/logic/geo';
import { deviceNow, openState } from '@/logic/hours';
import { placeScore } from '@/logic/score';
import { useScoreInput } from '@/store';
import { MapPin } from '@/ui/icons';
import { Button, Chip, Col, Muted, Row, Section, T } from '@/ui/kit';
import { HoursPill } from './hours';
import { kindLine, PlaceRow } from './shared';

const NONE = {}, REACH = 2.5; // km
/** What's close by right now. Asks for the location only when tapped, and says why first. */
export function Nearby() {
  const { at, state, ask, forget } = useHere(), input = useScoreInput('mix', NONE);
  const [loaded, setLoaded] = useState<{ at: typeof at; ids: string[]; failed: boolean } | null>(null), [hide, setHide] = useState(true), [n, setN] = useState(6), [again, retry] = useState(0);
  const [now, setNow] = useState(deviceNow);
  useEffect(() => { const id = setInterval(() => setNow(deviceNow()), 60000); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (!at) return;
    let on = true;
    const near = citiesNear(at);
    Promise.allSettled(near.map((c) => loadCity(c.id))).then((r) => { if (on) setLoaded({ at, ids: near.map((c) => c.id).filter((id) => cityData(id)), failed: r.some((x) => x.status === 'rejected') }); });
    return () => { on = false; };
  }, [at, again]);
  const ready = !!at && loaded?.at === at;
  const found = useMemo(() => (!at || loaded?.at !== at ? [] : loaded.ids.flatMap((id) => cityData(id)!.places).map((p) => ({ p, d: km(at, p) })).filter((x) => x.d <= REACH)
    // Close beats slightly better: a mile costs about 25 points.
    .map((x) => ({ ...x, v: placeScore(input, x.p) - x.d * 16 })).sort((a, b) => b.v - a.v)), [at, loaded, input]);
  const list = hide ? found.filter(({ p }) => openState(p, now) !== 'likely closed') : found;
  if (!ready) return (
    <Section title="Near you">
      <T>{state === 'refused' || state === 'failed' ? WHY_NOT[state] : 'See what’s good within a short walk. Your location stays on this device and isn’t saved.'}</T>
      <Row>{at && loaded === null ? <Muted>Looking around…</Muted> : <Button kind="quiet" icon={MapPin} disabled={state === 'asking' || !!at} title={state === 'asking' ? 'Finding you…' : at ? 'Looking around…' : state === 'idle' ? 'Use my location' : 'Try again'} onPress={ask} />}</Row>
    </Section>
  );
  return (
    <Section title="Near you" action={<Button kind="plain" title="Clear" onPress={() => { forget(); setLoaded(null); }} />}>
      {!!found.length && <Row wrap><Chip role="checkbox" title="Hide likely closed" on={hide} onPress={() => setHide(!hide)} /></Row>}
      {list.length ? <View>{list.slice(0, n).map(({ p, d }) => <Col key={p.id} gap={0}><PlaceRow place={p} note={`${kindLine(p)}, about ${miles(d)} away`} right={<View />} /><View style={{ marginLeft: 58, marginBottom: 8 }}><HoursPill place={p} at={now} /></View></Col>)}</View>
        : <T>{loaded.failed ? 'We couldn’t load the places around you. Check your connection.' : found.length ? 'Everything we know of close by is likely closed right now.' : 'Nothing on our map within a mile and a half of you. Try a city below.'}</T>}
      {loaded.failed && <Row><Button kind="quiet" title="Try again" onPress={() => { setLoaded(null); retry(again + 1); }} /></Row>}
      {list.length > n && <Button kind="quiet" title="Show more" onPress={() => setN(n + 8)} />}
      {!!list.length && <Muted>Straight-line distances. Open and closed are our best guess from listed or typical hours, so check before you go.</Muted>}
    </Section>
  );
}
