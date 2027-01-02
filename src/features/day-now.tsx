import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { useFontScale } from '@/ui/look';
import { directionsUrl, openLink, routeUrl } from '@/app/place/[id]';
import { categoryOf, city, place } from '@/data';
import { useRain } from '@/data/weather';
import { sayHow } from '@/logic/after-day';
import { BY, span } from '@/logic/day-pages';
import { todayIn } from '@/logic/game-months';
import { clock, type Plan } from '@/logic/itinerary';
import { dayNameOf, minuteOf, momentOf, phaseOf, rightNow, toReview } from '@/logic/live-day';
import { dryDay, wetStops } from '@/logic/rain';
import { bucketOf, BUCKETS } from '@/logic/ranking';
import { useStore, type Trip } from '@/store';
import type { Place } from '@/types';
import { Check, ChevronRight, MapPin, Umbrella } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { KindDot } from './shared';

/** The time, checked twice a minute and again when the app comes back to the front. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const look = () => setNow(Date.now()), id = setInterval(look, 30000), on = AppState.addEventListener('change', (s) => { if (s === 'active') look(); }); return () => { clearInterval(id); on.remove(); }; }, []);
  return now;
}
const nameOf = (plan: Plan, i: number) => plan.stops[i].game?.name ?? place(plan.stops[i].placeId)?.name ?? 'your stop';

/** What a saved day has to say for itself today: where to be and when to go, rain on the way, or how it went. */
export function DayNow({ trip, input, onStay, onDry }: { trip: Trip; input: { places: Place[]; scoreOf: (p: Place) => number }; /** Fifteen more minutes at a stop. */ onStay: (i: number) => void; onDry: (plan: Plan, swapped: number) => void }) {
  const now = useNow(), phase = phaseOf(trip, now);
  if (trip.guide || !phase) return null;
  return <>{phase === 'today' && <Live trip={trip} minute={minuteOf(trip, now)!} onStay={onStay} />}{phase === 'over' ? <HowWasIt trip={trip} /> : <Rain trip={trip} now={now} input={input} onDry={onDry} />}</>;
}

function Live({ trip, minute, onStay }: { trip: Trip; minute: number; onStay: (i: number) => void }) {
  const t = useTheme(), { plan } = trip, { at, next, leave } = rightNow(plan, minute), n = next === undefined ? undefined : plan.stops[next], to = n && place(n.placeId);
  const left = leave === undefined ? undefined : leave - minute;
  const go = left === undefined ? '' : left <= 0 ? 'Time to go' : left < 60 ? `Leave in ${span(left)}` : `Leave at ${clock(leave!)}`;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.accent, borderRadius: t.radius, padding: 16, gap: 10, marginTop: 10 }}>
      {at !== undefined && <T v="small" bold color={t.c.onAccent}>Now: {nameOf(plan, at)}, until {clock(plan.stops[at].leave)}</T>}
      {n && to ? <Col gap={2}>
        <T v="heading" color={t.c.onAccent}>{go || `Starts at ${clock(n.arrive)}`}</T>
        <T color={t.c.onAccent}>Next is {nameOf(plan, next!)} at {clock(n.arrive)}{n.travelFromPrev ? `, ${span(n.travelFromPrev)} ${BY[trip.options.travel]}` : ''}.</T>
      </Col> : <T v="heading" color={t.c.onAccent}>Last stop. Enjoy it.</T>}
      {(!!to || (at !== undefined && !plan.stops[at].game)) && <Row gap={8} wrap>
        {to && <Press label={`Directions to ${to.name}`} onPress={() => openLink(to.path ? routeUrl(to) : directionsUrl(to))} style={{ flexGrow: 1, minHeight: 46, borderRadius: t.pill, paddingHorizontal: 16, alignItems: 'center', backgroundColor: t.c.onAccent }}><Row gap={8}><MapPin size={19} color={t.c.accent} strokeWidth={2.4} /><T bold color={t.c.accent}>Directions</T></Row></Press>}
        {at !== undefined && !plan.stops[at].game && <Press label={`Stay 15 min longer at ${nameOf(plan, at)}`} onPress={() => onStay(at)} style={{ flexGrow: 1, minHeight: 46, borderRadius: t.pill, borderWidth: 1.5, borderColor: t.c.onAccent, paddingHorizontal: 16, alignItems: 'center' }}><T bold color={t.c.onAccent}>Stay 15 min longer</T></Press>}
      </Row>}
    </View>
  );
}

function Rain({ trip, now, input, onDry }: { trip: Trip; now: number; input: { places: Place[]; scoreOf: (p: Place) => number }; onDry: (plan: Plan, swapped: number) => void }) {
  const t = useTheme(), { plan, options: o } = trip, chances = useRain(trip.cityId, o.date, todayIn(trip.cityId, now)), [open, setOpen] = useState(false), minute = minuteOf(trip, now)!;
  const wet = useMemo(() => (chances ? wetStops(plan, place, chances) : []), [chances, plan]).filter((w) => plan.stops[w.at].arrive > minute);
  const key = wet.map((w) => w.at).join(), stops = plan.stops.map((s) => place(s.placeId)!);
  const dry = useMemo(() => (open ? dryDay(stops, wet.map((w) => w.at), { ...input, options: o, stays: trip.stays, must: trip.must }) : null), [open, key, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!wet.length) return null;
  const worst = Math.max(...wet.map((w) => w.chance)), says = wet.length === 1 ? `Rain is likely at ${stops[wet[0].at].name}` : `Rain is likely at ${wet.length} of your stops`;
  return (
    <>
      <Press label={`${says}, ${worst} percent. See what to do instead`} onPress={() => setOpen(true)} style={{ backgroundColor: t.c.water, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, marginTop: 10 }}>
        <Row gap={12}><Umbrella size={20} color={t.c.ink} strokeWidth={2.3} /><View style={{ flex: 1 }}><T bold>{says}</T><Muted>{worst}% chance. See what’s dry close by.</Muted></View><ChevronRight size={18} color={t.c.ink} /></Row>
      </Press>
      <Sheet open={open} onClose={() => setOpen(false)} title="If it rains">{dry && <>
        {dry.swaps.map((x) => <Row key={x.from.id} gap={12} style={{ paddingVertical: 4 }}><KindDot category={x.to.category} kind={x.to.kind} size={38} /><View style={{ flex: 1 }}><T bold>{x.to.name}</T><Muted>Instead of {x.from.name}</Muted></View></Row>)}
        {dry.kept.map((p) => <Muted key={p.id}>{trip.must.includes(p.id) ? `${p.name} is a must-see, so it stays.` : `Nothing dry near ${p.name} fits, so it stays.`}</Muted>)}
        {dry.plan && <Button title={dry.swaps.length === 1 ? 'Swap it' : `Swap all ${dry.swaps.length}`} onPress={() => { setOpen(false); onDry(dry.plan!, dry.swaps.length); }} />}
        <Button kind="quiet" title="Keep the day as it is" onPress={() => setOpen(false)} />
        <Muted>Forecast for {city(trip.cityId).name} from the National Weather Service.</Muted>
      </>}</Sheet>
    </>
  );
}

const SHORT = { great: 'Loved it', fine: 'Alright', no: 'Not again' } as const;
/** One tap for each stop once the day is done. */
function HowWasIt({ trip }: { trip: Trip }) {
  const t = useTheme(), fontScale = useFontScale(), ranking = useStore((s) => s.ranking), edit = useStore((s) => s.editTrip), saved = useStore((s) => s.trips.some((x) => x.id === trip.id));
  if (!saved || trip.reviewed) return null;
  const stops = trip.plan.stops.flatMap((s) => { const p = place(s.placeId); return p ? [{ s, p }] : []; }), left = stops.filter(({ p }) => !trip.after?.[p.id]).length;
  const say = (p: Place, arrive: number, how: (typeof BUCKETS)[number]['id'] | 'missed') => { const d = useStore.getState(); d.set(sayHow(d, trip, p.id, how, momentOf(trip.cityId, trip.options.date!, arrive) ?? Date.now(), categoryOf)); if (how !== 'missed') cheer(); };
  const tone = { great: [t.c.great, t.c.onGreat], fine: [t.c.fine, t.c.onFine], no: [t.c.no, t.c.onNo] };
  return (
    <View style={{ borderWidth: 1, borderColor: t.c.line, borderRadius: t.radius, padding: 16, gap: 14, marginTop: 10 }}>
      <Col gap={2}><T v="heading">{left ? 'How was it?' : 'Thanks. That helps.'}</T><Muted>{left ? 'One tap each. Your next day gets better.' : 'Your next day will lean on what you said here.'}</Muted></Col>
      {stops.map(({ s, p }) => {
        const said = trip.after?.[p.id], pile = said === 'went' ? bucketOf(ranking, p.id) : undefined;
        return (
          <Col key={p.id} gap={6}>
            <Row style={{ justifyContent: 'space-between' }}><T bold style={{ flex: 1 }}>{s.game?.name ?? p.name}</T>{said !== 'went' && <Press label={said ? `You didn’t go to ${p.name}` : `Didn’t go to ${p.name}`} disabled={!!said} onPress={() => say(p, s.arrive, 'missed')}><Muted>{said ? 'Skipped' : 'Didn’t go'}</Muted></Press>}</Row>
            {said !== 'missed' && <View accessibilityRole="radiogroup" accessibilityLabel={p.name} style={{ flexDirection: 'row', flexWrap: fontScale > 1.2 ? 'wrap' : 'nowrap', gap: 6 }}>{BUCKETS.map((b) => { const on = pile === b.id, [bg, fg] = tone[b.id]; return <Press key={b.id} role="radio" selected={on} label={`${b.label}, ${p.name}`} onPress={() => say(p, s.arrive, b.id)} style={{ flexGrow: 1, flexBasis: fontScale > 1.2 ? undefined : 0, borderRadius: t.pill, paddingHorizontal: 8, alignItems: 'center', backgroundColor: bg, opacity: pile && !on ? 0.45 : 1 }}><Row gap={4}>{on && <Check size={14} color={fg} strokeWidth={3} />}<T v="small" bold color={fg}>{SHORT[b.id]}</T></Row></Press>; })}</View>}
          </Col>
        );
      })}
      <Button kind="plain" title={left ? 'Not now' : 'Done'} onPress={() => edit({ ...trip, reviewed: true })} />
    </View>
  );
}

/** On the feed: the day that's on now, or the last one nobody has said anything about. */
export function TodayCard() {
  const t = useTheme(), now = useNow(), trips = useStore((s) => s.trips), on = trips.find((x) => !x.guide && phaseOf(x, now) === 'today'), past = on ? undefined : toReview(trips, now), trip = on ?? past;
  if (!trip) return null;
  const { next, at } = rightNow(trip.plan, minuteOf(trip, now)!), i = next ?? at, where = city(trip.cityId).name;
  const title = on ? (i === undefined ? trip.title : `${next === undefined ? 'Now' : 'Next'}: ${nameOf(trip.plan, i)}`) : `How was ${dayNameOf(trip.options.date!, todayIn(trip.cityId, now))} in ${where}?`, line = on ? (next === undefined ? trip.title : `${clock(trip.plan.stops[next].arrive)}. ${trip.title}`) : 'One tap for each stop. Your next day gets better.';
  return <Press role="link" label={`${title}. ${line}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })} style={{ backgroundColor: on ? t.c.accent : t.c.accentSoft, borderRadius: t.radius, paddingHorizontal: 16, paddingVertical: 12 }}><Row gap={12}><View style={{ flex: 1 }}><T v="item" color={on ? t.c.onAccent : undefined}>{title}</T><T v="small" color={on ? t.c.onAccent : t.c.muted}>{line}</T></View><ChevronRight size={20} color={on ? t.c.onAccent : t.c.ink} /></Row></Press>;
}
