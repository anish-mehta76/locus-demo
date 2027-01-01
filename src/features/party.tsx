import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { canSee, type World } from '@/logic/ratings';
import { dayFit, hasTaste, partyOf, type Member } from '@/logic/overlap';
import { useStore, useTaste, useWorld } from '@/store';
import type { Place } from '@/types';
import { Bar, Button, Chip, Col, Muted, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { Avatar } from './shared';

/** What ScoreInput.party wants, from the friend ids saved on a trip. Memoized, so it is safe as a hook dependency. */
export function useParty(ids?: string[]): Member[] | undefined {
  const w = useWorld(), key = ids?.join() ?? '';
  return useMemo(() => { const p = partyOf(w, key ? key.split(',') : []); return p.length ? p : undefined; }, [w, key]);
}
const names = (w: World, ids: string[]) => ids.map((id) => w.user(id)!.name).join(' and ');
/** Which friends are coming. The plan then weighs their tastes along with yours. */
export function PartyPicker({ cityId, value, onChange, bare }: { /** The page has already asked who's coming. */ bare?: boolean; cityId: string; value: string[]; onChange: (ids: string[]) => void }) {
  const w = useWorld(), friends = [...w.friendIds].filter((id) => w.user(id)).sort((a, b) => Number(w.user(b)!.cityId === cityId) - Number(w.user(a)!.cityId === cityId));
  const open = friends.filter((id) => canSee(w, id)), hidden = friends.filter((id) => !canSee(w, id));
  if (!friends.length) return <Col gap={8} style={{ alignItems: 'flex-start' }}>{!bare && <T v="item">Who’s coming?</T>}<Muted>Follow a friend and a plan can weigh their taste along with yours.</Muted><Button kind="plain" title="Find friends" onPress={() => router.replace('/friends')} /></Col>;
  return (
    <Col gap={8}>
      {!bare && <T v="item">Who’s coming?</T>}
      <Row wrap>{!bare && <Chip title="Just me" on={!value.length} onPress={() => onChange([])} />}{open.map((id) => <Chip key={id} role="checkbox" title={`${w.user(id)!.name}${w.user(id)!.cityId === cityId ? ', lives here' : ''}`} on={value.includes(id)} onPress={() => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])} />)}</Row>
      <Muted>{value.length ? 'We’ll balance everyone’s taste. Nobody sees the plan until you share it.' : 'Pick friends to balance their tastes with yours.'}{hidden.length ? ` ${names(w, hidden)} ${hidden.length === 1 ? 'keeps' : 'keep'} their taste private, so we can’t plan for them. Add their picks as must-sees instead.` : ''}</Muted>
    </Col>
  );
}
/** How a finished day suits each person coming. Draws nothing for a day on your own. */
export function PartyFit({ places, party }: { places: Place[]; party: string[] }) {
  const w = useWorld(), t = useTheme(), taste = useTaste(), name = useStore((s) => s.name), with_ = useParty(party);
  const rows = useMemo(() => (with_ ? dayFit(places, [{ id: 'me', name: 'You', taste }, ...with_]) : []), [with_, places, taste]);
  if (!rows.length) return null;
  const low = [...rows].sort((a, b) => a.percent - b.percent)[0], gap = Math.max(...rows.map((r) => r.percent)) - low.percent, left = party.filter((id) => w.user(id) && !with_!.some((m) => m.id === id));
  return (
    <Section title="How it suits everyone">
      {rows.map(({ who, percent, best }) => (
        <Row key={who.id} gap={12}>
          {who.id === 'me' ? <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.c.ink, alignItems: 'center', justifyContent: 'center' }}><T color={t.c.bg} style={{ fontFamily: t.font.head, fontSize: 20, lineHeight: 26 }}>{(name || 'You')[0]}</T></View> : <Avatar id={who.id} />}
          <Col gap={4} style={{ flex: 1 }}><Row style={{ justifyContent: 'space-between' }}><T v="item">{who.name}</T><T v="small" bold>{percent}%</T></Row><Bar value={percent / 100} /><Muted>{best ? `${best.name} is the stop for ${who.id === 'me' ? 'you' : who.name}.` : who.id === 'me' && !hasTaste(taste) ? 'We don’t know your taste yet.' : 'Nothing here is a favorite.'}</Muted></Col>
        </Row>))}
      <Muted>{gap >= 15 ? `${low.who.id === 'me' ? 'You get' : `${low.who.name} gets`} the least out of this one. Swapping a stop could even it up.` : 'A fair split.'} Based on taste by category.{party.some((id) => w.user(id)?.demo) ? ' These friends are samples.' : ''}{left.length ? ` ${names(w, left)} ${left.length === 1 ? 'isn’t' : 'aren’t'} counted, since their taste is private.` : ''}</Muted>
    </Section>
  );
}
