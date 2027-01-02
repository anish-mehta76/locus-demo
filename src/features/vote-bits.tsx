import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { city, placesIn } from '@/data';
import { sitePage } from '@/data/opened';
import { clock } from '@/logic/itinerary';
import { when } from '@/logic/day-pages';
import { joined } from '@/logic/decide';
import { nameOf, type DayVote, type SentStop, type Tally, type Voter } from '@/logic/vote';
import type { Place } from '@/types';
import { Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { KindDot, kindLine, openPlace } from './shared';
import { Face, SendButton } from './decide-bits';

/** "Fri, Jan 8. New York" */
export const dayFacts = (v: Pick<DayVote, 'options' | 'cityId'>) => { const w = when(v.options); return `${w.day}, ${w.hours}. ${city(v.cityId).name}`; };
/** Everything in the day's areas, with its own stops even when the map no longer lists them there. */
export const around = (stops: Place[], areas = [...new Set(stops.map((p) => p.hoodId))]) => [...new Set([...placesIn(areas), ...stops])];

/** One stop: what it is and when. `children` sit under it. */
export function VoteStop({ s, i, place: p, missing, flag, children }: { s: SentStop; i: number; place?: Place; /** What to say when the map doesn't have it. */ missing?: string; flag?: string; children?: ReactNode }) {
  const t = useTheme(), name = s.event ?? p?.name ?? missing ?? 'Loading…', under = [clock(s.arrive), s.event ? p?.name : p && kindLine(p)].filter(Boolean).join('. ');
  return (
    <View style={{ borderTopWidth: i ? 1 : 0, borderColor: t.c.line, paddingVertical: 12, gap: 8 }}>
      <Press label={`Stop ${i + 1}, ${name}, ${under}${flag ? `. ${flag}` : ''}`} disabled={!p} onPress={() => p && openPlace(p.id)}>
        <Row gap={12}><KindDot kind={p?.kind} size={42} /><View style={{ flex: 1 }}><T v="item">{name}</T><Muted>{under}</Muted></View>
          {!!flag && <View style={{ backgroundColor: t.c.no, borderRadius: t.pill, paddingHorizontal: 10, paddingVertical: 4 }}><T v="small" bold color={t.c.onNo}>{flag}</T></View>}</Row>
      </Press>
      {children}
    </View>
  );
}
/** How many said what, and who. */
export function TallyLines({ t: x, nameFor }: { t: Tally; nameFor: (id: string) => string | undefined }) {
  const t = useTheme(), names = (who: Voter[]) => joined([...who].sort((a, b) => Number(b.me) - Number(a.me)).map(nameOf));
  const say = (n: number, word: string, who: Voter[], bg: string, fg: string) => <Row gap={8} style={{ alignItems: 'flex-start' }}><View style={{ backgroundColor: bg, borderRadius: t.pill, paddingHorizontal: 10, paddingVertical: 2 }}><T v="small" bold color={fg}>{n} {word}</T></View><Muted style={{ flex: 1, paddingVertical: 2 }}>{names(who)}</Muted></Row>;
  if (!x.yes.length && !x.no.length) return <Muted>No votes yet</Muted>;
  return (
    <View style={{ gap: 6 }}>
      {!!x.yes.length && say(x.yes.length, 'yes', x.yes, t.c.great, t.c.onGreat)}
      {!!x.no.length && say(x.no.length, 'no', x.no, t.c.no, t.c.onNo)}
      {x.ideas.map((d) => { const name = nameFor(d.placeId); return name ? <Press key={d.placeId} role="link" label={`${names(d.by)} suggested ${name}`} onPress={() => openPlace(d.placeId)}><T v="small">{names(d.by)} suggested <T v="small" bold>{name}</T></T></Press> : null; })}
    </View>
  );
}
export function VoterRow({ p, line, children }: { p: Voter; line: string; children?: ReactNode }) {
  return <Row gap={12} style={{ minHeight: 54 }}><Face id={p.id} name={p.name} size={38} /><View style={{ flex: 1 }}><T v="item" lines={1}>{nameOf(p)}</T><Muted lines={1}>{[line, !p.me && p.username && `@${p.username}`].filter(Boolean).join('. ')}</Muted></View>{children}</Row>;
}
/** The page's own address. The website keeps every page behind one address, so there it rides after the #. It only opens for people who were asked. */
const voteUrl = (id: string) => { const site = sitePage(); return `${site}${site === BRAND.site ? '#/' : ''}vote/${id}`; };
export const VoteLink = ({ v }: { v: DayVote }) => <SendButton title="Send them the link" copy="Copy the link" done="Link copied. It only opens for the friends you picked." text={`Have a look at ${v.title} on ${BRAND.name} and vote on the stops.`} url={voteUrl(v.id)} />;
export const Ways = ({ options }: { options: { title: string; label: string; on: boolean; go: () => void; disabled?: boolean }[] }) => {
  const t = useTheme();
  return <Row wrap>{options.map((o) => <Press key={o.title} role="radio" selected={o.on} label={o.label} disabled={o.disabled} onPress={o.go} style={{ paddingHorizontal: 18, alignItems: 'center', borderRadius: t.pill, backgroundColor: o.on ? t.c.accent : t.c.surface }}><T v="small" bold color={o.on ? t.c.onAccent : t.c.ink}>{o.title}</T></Press>)}</Row>;
};
