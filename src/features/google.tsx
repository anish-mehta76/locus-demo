import { Platform, Text, View } from 'react-native';
import { LONG } from '@/features/day-details';
import type { Answer } from '@/data/live';
import { onDay } from '@/logic/google';
import { viewScore } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import type { Place, View as RatingView } from '@/types';
import { Col, Muted, Row, Score, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Whose opinion is whose: locals, friends and everyone on Locus, each with how many ratings are behind it. */
export function Voices({ p }: { p: Place }) {
  const w = useWorld(), view = useStore((s) => s.view), friends = useStore((s) => s.friends), person = view.personId ?? friends[0];
  const all: { v: RatingView; name: string }[] = [{ v: 'locals', name: 'Locals' }, { v: 'friends', name: 'Friends' }, { v: 'everyone', name: 'Everyone' }, ...(person ? [{ v: 'person' as const, name: w.user(person)?.name ?? 'Person' }] : [])];
  return <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>{all.map(({ v, name }) => { const x = viewScore(w, p, { ...view, view: v, personId: person }); return <View key={v} style={{ alignItems: 'center', flex: 1 }}><Score score={x.score} count={x.count} size={44} /><Muted lines={1}>{name}</Muted></View>; })}</Row>;
}
export const whyNot = (s: 'missing' | 'limit' | 'off') => s === 'limit' ? 'We’ve used up today’s look-ups. They start again tomorrow, or you can open Google Maps now.' : s === 'off' ? 'Live details aren’t set up yet.' : 'We couldn’t match this one for certain, so we’d rather not guess.';
/** What Google says, boxed off and credited. Give it a weekday to show only that day. It must never share a screen with our own map, or be mixed into our scores. */
export function GoogleCard({ live, weekday }: { live: Extract<Answer, { status: 'ok' }>; weekday?: number }) {
  const t = useTheme(), short = weekday !== undefined, line = short ? onDay(live.week, weekday) : live.today, hours = (line ?? '').replace(/^[^:]+: /, '');
  const open = short ? undefined : live.openNow, day = short ? LONG[weekday] : 'today';
  const head = live.closed ? `Closed ${live.closed}` : open !== undefined ? (open ? 'Open now' : 'Closed right now') : !hours ? 'No hours listed' : hours === 'Closed' ? `Closed ${short ? 'on ' : ''}${day}` : short ? `${day}, ${hours}` : hours;
  return (
    <View style={{ borderWidth: 1, borderColor: t.c.line, borderRadius: t.radius, padding: short ? 16 : 20, gap: short ? 10 : 18 }}>
      {live.sample && <View style={{ backgroundColor: t.c.fine, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 }}><T v="small" bold color={t.c.onFine}>Made-up details for testing. These didn’t come from Google.</T></View>}
      <Col gap={4}><T v={short ? 'item' : 'heading'}>{head}</T>{!live.closed && open !== undefined && !!hours && <T>{hours === 'Closed' ? 'Closed all day today' : `Today, ${hours}`}</T>}</Col>
      {live.rating !== undefined && <Col gap={2}><T v="item">{live.rating.toFixed(1)} out of 5</T><Muted>{(live.ratings ?? 0).toLocaleString('en-US')} {live.ratings === 1 ? 'rating' : 'ratings'}</Muted></Col>}
      {!short && !!live.week.length && !live.closed && <Col gap={8}>{live.week.map((d) => { const [day, ...rest] = d.split(': '), on = d === live.today; return <Row key={day} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><T bold={on}>{day}</T><T bold={on} style={{ flexShrink: 1, textAlign: 'right' }}>{rest.join(': ')}</T></Row>; })}</Col>}
      {!live.sample && <GoogleMaps dark={t.dark} />}
    </View>
  );
}
/** Google's credit, to its rules: this wording and case, never translated or wrapped, in a plain font and one of its colors. */
function GoogleMaps({ dark }: { dark: boolean }) {
  return <Text ref={(x) => { if (Platform.OS === 'web') (x as unknown as HTMLElement | null)?.setAttribute('translate', 'no'); }} numberOfLines={1} style={{ fontFamily: Platform.OS === 'web' ? 'Roboto, sans-serif' : undefined, fontSize: 14, fontWeight: '400', color: dark ? '#FFFFFF' : '#5E5E5E' }}>Google Maps</Text>;
}
