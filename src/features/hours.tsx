import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useLiveHours } from '@/data/live-hours';
import { DAY_NAMES, dayLine, hoursLine, hoursSource, nowAt, openState, SOURCE_LABEL, sourceNote, type LiveHours, type Moment } from '@/logic/hours';
import type { Place } from '@/types';
import { Button, Col, Muted, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const SAY = { open: 'Open', closed: 'Closed', 'likely open': 'Likely open', 'likely closed': 'Likely closed', unknown: 'Hours unknown' } as const;
/**
 * How sure we are about a place's hours, in a word or two. With `at` (the place's own time) it also says whether it's open then.
 * Only live hours get the solid look; everything else is outlined.
 */
export function HoursPill({ place, at, live }: { place: Place; at?: Moment; live?: LiveHours | null }) {
  const t = useTheme(), source = hoursSource(place, live), state = at && openState(place, at, live);
  const shut = state === 'closed' || state === 'likely closed', text = !state || state === 'unknown' ? SOURCE_LABEL[source] : `${SAY[state]}${source === 'live' ? '' : `, ${SOURCE_LABEL[source].toLowerCase()}`}`;
  const [bg, fg] = shut ? [t.c.fine, t.c.onFine] : source === 'live' ? [t.c.great, t.c.onGreat] : ['transparent', t.c.muted];
  return <View style={{ alignSelf: 'flex-start', backgroundColor: bg, borderWidth: 1, borderColor: bg === 'transparent' ? t.c.line : bg, borderRadius: t.pill, paddingHorizontal: 9, paddingVertical: 1 }}><T v="small" bold lines={1} color={fg} style={{ fontSize: 12, lineHeight: 17 }}>{text}</T></View>;
}
/** Everything we know about when a place is open, and where that came from. Asks for live hours where they're switched on. */
export function HoursPanel({ place: p }: { place: Place }) {
  const { live, state } = useLiveHours(p), [week, setWeek] = useState(false);
  const now = live && live.offset !== null ? nowAt(live.offset) : undefined;
  const days = p.closedDays.map((d) => `${DAY_NAMES[d]}s`).join(' and '), source = hoursSource(p, live);
  return (
    <Col gap={6}>
      <Row gap={8} wrap><T bold>{hoursLine(p, live, now?.weekday)}</T><HoursPill place={p} live={live} at={now} /></Row>
      {!live && !!days && (source === 'listed' || source === 'typical') && <Muted>{source === 'listed' ? 'Listed as closed' : 'Often closed'} {days}.</Muted>}
      <Muted>{p.path ? 'Check for closures before you set out.' : sourceNote(p, live)}{state === 'loading' ? ' Checking live hours…' : state === 'failed' ? ' We couldn’t get live hours just now.' : ''}</Muted>
      {live && !live.closedFor && !live.always && <><View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={week ? 'Hide the week' : 'See the whole week'} onPress={() => setWeek(!week)} /></View>
        {week && DAY_NAMES.map((d, i) => <Row key={d} gap={12} style={{ alignItems: 'flex-start' }}><T bold={i === now?.weekday} style={{ width: 104 }}>{d}</T><T bold={i === now?.weekday} style={{ flex: 1 }}>{dayLine(live, i)}</T></Row>)}</>}
      {live && !!live.url && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="See it on Google Maps" onPress={() => { Linking.openURL(live.url).catch(() => {}); }} /></View>}
    </Col>
  );
}
