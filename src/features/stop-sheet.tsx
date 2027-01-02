import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { hood, place } from '@/data';
import { usePhoto } from '@/data/photos';
import { directionsUrl, mapsUrl, openLink, routeUrl } from '@/app/place/[id]';
import { eventWord } from '@/logic/games';
import { km } from '@/logic/geo';
import { checkNote, hoursLine, sourceNote } from '@/logic/hours';
import { summary } from '@/logic/describe';
import { clock, type DayOptions, type Plan } from '@/logic/itinerary';
import { BY, lateNote, span, times } from '@/logic/day-pages';
import type { Place } from '@/types';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Lock, ExternalLink, MapPin, Repeat } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { HoursPill } from './hours';
import { Growing, PlacePhoto } from './photo';
import { WantButton } from './places-panel';
import { factLine, KindDot, openPlace, TagPill } from './shared';

/** Everything someone can do to a stop in a day that's theirs. Without it the sheet only explains. */
export type StopEdit = {
  /** Minutes spent there, and changing them. */ minutes: number; stay: (by: number) => void;
  move: (by: number) => void; /** Missing when it's the only stop. */ remove?: () => void;
  /** A must-see stays put until it's taken out. */ must?: boolean;
  /** Close by, to swap in with one tap. */ near: { place: Place; plan: Plan }[];
  swapping: boolean; setSwapping: (on: boolean) => void; swaps: { place: Place; plan: Plan }[]; swapNote: (x: { place: Place; plan: Plan }) => string; swap: (x: { place: Place; plan: Plan }) => void;
};
type Props = { plan: Plan; options: DayOptions; /** Which stop, or null when closed. */ index: number | null; onIndex: (i: number) => void; onClose: () => void; why?: ReactNode; /** "Must-see · Mei" */ note?: string; wrong?: string[]; edit?: StopEdit };

/** One stop at a time: what it is, why it's there and, once the day is theirs, everything that can be changed about it. */
export function StopSheet({ index, onClose, ...rest }: Props) {
  const n = rest.plan.stops.length, ok = index !== null && !!rest.plan.stops[index];
  return <Sheet open={ok} onClose={onClose} title={ok ? `Stop ${index + 1} of ${n}` : ''}>{ok && <Body key={rest.plan.stops[index].placeId} index={index} onClose={onClose} {...rest} />}</Sheet>;
}
const PRICE = ['Usually free', 'Around $15 a person', 'Around $30 a person', 'Around $65 a person', 'Around $120 a person'];
const Half = ({ children }: { children: ReactNode }) => <Row gap={8} style={{ alignItems: 'stretch' }}>{children}</Row>;
const small = { flex: 1, minHeight: 46, paddingHorizontal: 12 } as const;

function Body({ plan, options: o, index: i, onIndex, onClose, why, note, wrong, edit }: Props & { index: number }) {
  const t = useTheme(), [tall, setTall] = useState(false), [more, setMore] = useState(false), s = plan.stops[i], p = place(s.placeId), photo = usePhoto(p!);
  if (!p) return null;
  const before = i ? place(plan.stops[i - 1].placeId) : undefined, next = plan.stops[i + 1], event = s.game, game = event && !event.tour;
  const getting = i ? (s.resume ? `Along ${before!.name}` : `${s.travelFromPrev} min ${BY[o.travel]} from ${plan.stops[i - 1].game && !plan.stops[i - 1].game!.tour ? `the ${eventWord(plan.stops[i - 1].game!)}` : before!.name}`) : s.travelFromPrev ? `${s.travelFromPrev} min ${BY[o.travel]} from your start` : '';
  const go = () => openLink(p.path ? routeUrl(p) : directionsUrl(p)), page = () => { onClose(); setTimeout(() => openPlace(p.id), 0); };
  const check = event ? undefined : checkNote(p), m = p.more, picture = <Growing height={tall ? 340 : 130}><PlacePhoto place={p} height="100%" radius={t.radius} /></Growing>;
  const directions = <Button kind="quiet" icon={MapPin} title="Directions" onPress={go} style={small} />, fullPage = <Button kind="quiet" title="Full page" onPress={page} style={small} />;
  const takeOut = edit && <Button kind="quiet" title={game ? 'Take it out' : 'Remove'} label={game ? `Take it out: ${event.name}` : `Remove ${event ? event.name : p.name}`} disabled={!edit.remove} onPress={edit.remove} style={small} />;
  const swapRow = (x: { place: Place; plan: Plan }, under: string) => <Press key={x.place.id} label={`Swap in ${x.place.name}. ${under}`} onPress={() => edit!.swap(x)}><Row gap={12} style={{ paddingVertical: 6 }}><KindDot category={x.place.category} kind={x.place.kind} size={38} /><View style={{ flex: 1 }}><T bold>{o.games?.[x.place.id] ? `${o.games[x.place.id].name}, ${x.place.name}` : x.place.name}</T><Muted>{under}</Muted></View><View style={{ backgroundColor: t.c.surface, borderRadius: t.pill, paddingHorizontal: 15, paddingVertical: 10 }}><T v="small" bold>Swap</T></View></Row></Press>;
  if (edit?.swapping && !event && !edit.must) return (
    <>
      <T v="heading">Instead of {p.name}</T>
      {!edit.swaps.length && <T>Nothing else fits that slot without breaking the rest of the day.</T>}
      {edit.swaps.map((x) => swapRow(x, edit.swapNote(x)))}
      <Button kind="quiet" title={`Keep ${p.name}`} onPress={() => edit.setSwapping(false)} />
    </>
  );
  return (
    <>
      <Row gap={4} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }} accessibilityLiveRegion="polite"><T v="heading" style={{ fontSize: 23, lineHeight: 27 }}>{event ? event.name : p.name}</T><Muted>{event ? `${p.name}, ` : ''}{times(s)}{s.meal ? `, ${s.meal}` : ''}.{getting ? ` ${getting}.` : ''}</Muted></View>
        <IconButton size={44} icon={ChevronLeft} label="Previous stop" disabled={!i} onPress={() => onIndex(i - 1)} /><IconButton size={44} icon={ChevronRight} label="Next stop" disabled={!next} onPress={() => onIndex(i + 1)} />
      </Row>
      {wrong?.map((x) => <View key={x} style={{ backgroundColor: t.c.fine, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 }}><T v="small" bold color={t.c.onFine}>{x}</T></View>)}
      {photo ? <Press label={tall ? 'Make the photo smaller' : 'Make the photo bigger'} onPress={() => setTall(!tall)}>{picture}</Press> : picture}
      <Row wrap><TagPill place={p} /><Muted>{factLine(p)}</Muted>{event ? <Row gap={4} style={{ borderWidth: 1, borderColor: t.c.line, borderRadius: t.pill, paddingHorizontal: 9, paddingVertical: 1 }}><Lock size={12} color={t.c.ink} strokeWidth={2.4} /><T v="small" bold style={{ fontSize: 12, lineHeight: 17 }}>Fixed time</T></Row> : !check && <HoursPill place={p} at={{ weekday: o.weekday, minutes: s.arrive }} />}</Row>
      {!!check && <Row gap={12} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1, minWidth: 0 }}><T v="small" bold>{hoursLine(p, undefined, o.weekday)}</T><Muted>{sourceNote(p)}</Muted></View><Button kind="quiet" icon={ExternalLink} title={check} label={`${check} for ${p.name} on Google Maps`} onPress={() => openLink(mapsUrl(p))} style={{ minHeight: 44, paddingHorizontal: 14 }} /></Row>}
      {(!!why || !!note || game) && <View style={{ backgroundColor: t.c.accentSoft, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 11, gap: 2 }}><T v="small" bold>{note ?? 'Why it’s here'}</T>{game ? <T>You said yes to this {eventWord(event)}, so the day is built to get you there by {clock(s.arrive)}.</T> : typeof why === 'string' ? <T>{why}</T> : why}</View>}
      {event && <T>{lateNote(s, o) ? `${lateNote(s, o)}. ` : ''}{game ? 'The start time can’t move, so the rest of the day fits around it. Tickets aren’t included. Check them separately.' : 'This is the time you entered from your ticket, so it stays put.'}</T>}
      {!!event?.url && <Button kind="quiet" title="Tickets on Ticketmaster" onPress={() => openLink(event.url!)} />}
      {s.resume && before && <T bold>Resume {before.name} after this stop. Finish around {clock(s.leave + s.resume.back + s.resume.remaining)}.</T>}
      {next?.resume && <T bold>Pause along the way for {place(next.placeId)!.name}{next.travelFromPrev ? `, about ${next.travelFromPrev} min off the route` : ''}.</T>}
      {edit && <>
        {!event && <Row style={{ justifyContent: 'space-between', borderTopWidth: 1, borderColor: t.c.line, paddingTop: 10 }}><T bold style={{ flexShrink: 1 }}>Time here</T>
          <Row gap={0} style={{ backgroundColor: t.c.surface, borderRadius: t.pill }}><Press label={`Less time at ${p.name}`} disabled={edit.minutes <= 15} onPress={() => edit.stay(-15)} style={{ alignItems: 'center' }}><T bold>−</T></Press><T v="small" bold center style={{ minWidth: 92 }}>{span(edit.minutes)}</T><Press label={`More time at ${p.name}`} onPress={() => edit.stay(15)} style={{ alignItems: 'center' }}><T bold>+</T></Press></Row></Row>}
        {!event && plan.stops.length > 1 && <Half><Button kind="quiet" icon={ArrowUp} title="Earlier" label={`Move ${p.name} earlier`} disabled={!i} onPress={() => edit.move(-1)} style={small} /><Button kind="quiet" icon={ArrowDown} title="Later" label={`Move ${p.name} later`} disabled={!next} onPress={() => edit.move(1)} style={small} /></Half>}
      </>}
      {!!edit?.near.length && <Col gap={0} style={{ borderTopWidth: 1, borderColor: t.c.line, paddingTop: 10 }}><T bold>Or go here instead</T>{edit.near.map((x) => swapRow(x, `${span(Math.max(1, Math.round(km(p, x.place) * 13)))} walk from here. ${edit.swapNote(x).split('. ')[0]}`))}</Col>}
      {edit && !event ? <><Half><Button kind="quiet" icon={Repeat} title={edit.near.length ? 'More swaps' : 'Swap'} disabled={edit.must} onPress={() => edit.setSwapping(true)} style={small} />{directions}</Half>
        {edit.must && <Muted>It’s a must-see, so it can’t be swapped. You can still remove it.</Muted>}
        <Half>{takeOut}{fullPage}</Half></> : <><Half>{directions}{takeOut ?? fullPage}</Half>{takeOut && fullPage}</>}
      <Press label={`More about ${p.name}`} selected={more} onPress={() => setMore(!more)}><Row style={{ justifyContent: 'space-between' }}><T bold style={{ flexShrink: 1 }}>More about {p.name}</T><View style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={t.c.muted} strokeWidth={2.4} /></View></Row></Press>
      {more && <Col gap={12}>
        {!!summary(p, hood(p.hoodId)) && <T>{summary(p, hood(p.hoodId))}</T>}
        {!!m?.highlights?.length && <Col gap={6}><T v="item">Don’t miss</T>{m.highlights.slice(0, 3).map((x) => <Row key={x} gap={10} style={{ alignItems: 'flex-start' }}><View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 8, backgroundColor: t.c.levels[3] }} /><T style={{ flex: 1 }}>{x}</T></Row>)}</Col>}
        <Muted>{[p.path || event ? '' : !p.price && p.category === 'shopping' ? 'Free to browse' : PRICE[p.price], event ? '' : `Most people stay about ${p.minutes} min`, m?.reserve ? 'Book ahead' : ''].filter(Boolean).map((x) => `${x}. `).join('')}{p.path || event ? '' : 'Prices and visit lengths are typical, not confirmed.'}{p.demo ? ' Made-up demo place.' : ''}</Muted>
        {!!p.address && <Muted>{p.address}</Muted>}
        <WantButton id={p.id} />
      </Col>}
    </>
  );
}
