import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { city, hood } from '@/data';
import { arrivalUrl } from '@/data/arrivals';
import { hasPopup, send, whole } from '@/data/send';
import { dayLabel, gaveLine, OUTING, SOMEONE, type Decision, type Person, type Summary } from '@/logic/decide';
import { Check } from '@/ui/icons';
import { Button, Col, Muted, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { Avatar } from './shared';

export const OFFLINE = 'That didn’t go through. Check your connection and try again.';
/** "Friday night", or "Coffee in Chicago" when nobody named it. */
export const decisionName = (d: Pick<Summary, 'title' | 'outing' | 'cityId'>) => d.title || `${d.outing === 'any' ? 'Something to do' : OUTING[d.outing].title} in ${city(d.cityId).name}`;
export const decisionFacts = (d: Pick<Summary, 'title' | 'outing' | 'cityId' | 'day'>) => [d.title && OUTING[d.outing].title, d.title && city(d.cityId).name, d.day && dayLabel(d.day)].filter(Boolean).join(', ');

/** A letter in a circle. People from a link may be nobody you know, so it goes by name and not by profile. */
export function Face({ id, name, size = 44 }: { id?: string | null; name: string | null; size?: number }) {
  const t = useTheme();
  if (id?.startsWith('u-')) return <Avatar id={id} size={size} />; // a sample friend looks the same everywhere
  const fills = [t.art.hot, t.art.mid, t.art.sun, t.art.near, t.art.far], n = [...(id ?? name ?? '?')].reduce((s, c) => s + c.charCodeAt(0), 0) % 5;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: name ? fills[n] : t.c.surface, alignItems: 'center', justifyContent: 'center' }}><T color={!name ? t.c.muted : n === 2 || n === 4 ? t.art.dark : t.art.light} style={{ fontFamily: t.font.head, fontSize: size * 0.46, lineHeight: size * 0.6 }}>{([...(name ?? '?')][0] ?? '?').toUpperCase()}</T></View>;
}
/** Who's here and how far along they are. Never what they said. */
export function PeopleList({ d }: { d: Decision }) {
  const t = useTheme(), said = (p: Person) => {
    if (p.state === 'out') return 'Not joining';
    if (p.state === 'invited') return 'Invited';
    if (d.stage === 'asking') return p.answered ? 'Answered' : 'Still to answer';
    if (d.stage === 'swiping') return p.finished ? 'Finished swiping' : 'Still swiping';
    return p.picked ? 'Picked a favorite' : 'Still to pick';
  };
  const done = (p: Person) => p.state === 'in' && (d.stage === 'asking' ? p.answered : d.stage === 'swiping' ? p.finished : p.picked);
  return (
    <View>
      {d.people.map((p, i) => (
        <Row key={p.id ?? `x${i}`} gap={12} style={{ minHeight: 56, opacity: p.state === 'out' ? 0.6 : 1 }}>
          <Face id={p.id} name={p.name} />
          <View style={{ flex: 1 }}><T v="item" lines={1}>{p.me ? 'You' : p.name ?? SOMEONE}</T><Muted lines={1}>{[said(p), !p.me && p.username && `@${p.username}`].filter(Boolean).join('. ')}</Muted></View>
          {done(p) && <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.c.great, alignItems: 'center', justifyContent: 'center' }}><Check size={16} color={t.c.onGreat} strokeWidth={2.8} /></View>}
        </Row>
      ))}
    </View>
  );
}
/** What had to give to find enough places. Null when everything fit. */
export const useGave = (d: Decision) => useMemo(() => gaveLine(d.relaxed, d.outing, d.limits, (id) => hood(id).name), [d.relaxed, d.outing, d.limits]);
/** Sends something through the phone's popup, or copies it and says so. */
export function SendButton({ title, copy, text, url, kind = 'quiet', done }: { title: string; /** The label where it copies instead. */ copy: string; text: string; url: string; kind?: 'main' | 'quiet'; done: string }) {
  const [said, setSaid] = useState(''), [show, setShow] = useState(false), message = { text, url };
  const go = async () => { const how = await send(message); setSaid({ popup: '', copied: done, failed: 'Copy it from here:' }[how]); setShow(how === 'failed'); };
  return <Col gap={8}><Button kind={kind} title={hasPopup() ? title : copy} onPress={() => void go()} />{!!said && <T v="small" bold>{said}</T>}{show && <T style={{ userSelect: 'text' }}>{whole(message)}</T>}</Col>;
}
export function ShareLink({ d, kind }: { d: Decision; kind?: 'main' | 'quiet' }) {
  if (!d.code) return null;
  const about = d.outing === 'any' ? 'where to go' : { food: 'where to eat', coffee: 'where to get coffee', drinks: 'where to get a drink', culture: 'what to go and see', outdoors: 'where to get outside', shows: 'what to go and see', shopping: 'where to go shopping' }[d.outing];
  return <SendButton kind={kind} title="Send the link" copy="Copy the link" done="Link copied. Paste it to the group." text={`Help decide ${about}${d.day ? ` (${dayLabel(d.day)})` : ''} on ${BRAND.name}. Say what you’re after, swipe a few places, and see where we agree.`} url={arrivalUrl({ to: 'decide', code: d.code })} />;
}
