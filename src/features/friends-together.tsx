import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { city, place } from '@/data';
import { dayLabel, joined, SOMEONE, turnLine } from '@/logic/decide';
import { voteLine } from '@/logic/vote';
import { useStore } from '@/store';
import { loadDecisions, onDevice, useLive, useOpenDecisions } from '@/store/decisions';
import { refreshLists, useMe, useMyLists } from '@/store/shared-lists';
import { loadVotes, useOpenVotes } from '@/store/votes';
import { ChevronRight } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { decisionName } from './decide-bits';
import { WayArt, WAYS, type WayId } from './friends-art';
import { namesLine } from './shared-lists-parts';

/** Three things to do with friends, each in its own color and told apart by what comes out of it. */
export function Ways({ onPick }: { onPick: (id: WayId) => void }) {
  const t = useTheme(), dark = t.art.dark;
  return (
    <Section title="Do something together">
      <Col gap={12}>{(Object.keys(WAYS) as WayId[]).map((id) => { const w = WAYS[id]; return (
        <Press key={id} label={`${w.title}. ${w.when}. ${w.line}`} onPress={() => onPick(id)} style={[{ backgroundColor: w.bg, borderRadius: t.radius, paddingLeft: 18, paddingRight: 12, paddingVertical: 14 }, t.sharp && { borderWidth: 1.5, borderColor: t.c.ink }]}>
          <Row gap={10}><View style={{ flex: 1, gap: 2 }}><T v="small" bold color={dark} style={{ opacity: t.sharp ? 1 : 0.8 }}>{w.when}</T><T v="heading" color={dark}>{w.title}</T><T v="small" color={dark}>{w.line}</T></View><WayArt id={id} /></Row>
        </Press>); })}</Col>
    </Section>
  );
}

type Going = { key: string; way: WayId; title: string; line: string; mine: boolean; at: number; over: boolean; open: () => void };
/** Everything open with friends, whichever of the three it is. What needs them comes first. */
export function useGoing() {
  const who = useStore((s) => s.account?.owner), me = useMe(), picks = useOpenDecisions(), lost = useLive((s) => s.failed) && !!who, days = useOpenVotes(), lists = useMyLists();
  useFocusEffect(useCallback(() => { if (who) void loadDecisions(); void refreshLists(); }, [who])); // the votes look after themselves
  const rows: Going[] = [
    ...picks.map((d): Going => {
      const asked = d.myState === 'invited', turn = turnLine(d.stage, d.people, d.starting), pass = d.id.startsWith('pass-'), over = d.stage === 'settled', spot = over && d.place ? place(d.place)?.name : '';
      const others = d.people.filter((p) => !p.me && p.state !== 'out').map((p) => p.name ?? SOMEONE), withWho = others.length ? `With ${others.length > 3 ? `${others.slice(0, 2).join(', ')} and ${others.length - 2} more` : joined(others)}` : 'Nobody else yet';
      // Two about food in New York look the same without a date, so the day it's for, or the day it was started, is always there.
      const when = d.day ? `for ${small(dayLabel(d.day))}` : `started ${small(new Date(d.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}`;
      const line = asked ? `${d.by ?? 'A friend'} wants your help` : over ? (spot ? `Going to ${spot}` : 'Decided') : pass ? (d.stage === 'picking' ? 'Ready for you all to choose' : 'On this phone, waiting for the next person') : turn.line;
      return { key: d.id, way: 'pick', title: `${decisionName(d)}, ${when}`, line: `${line}. ${pass ? 'Passing the phone' : withWho}${onDevice(d.id) && !pass ? '. Sample friends' : ''}`, mine: asked || (!over && turn.mine), at: +new Date(d.at), over, open: () => router.push({ pathname: '/decide/[id]', params: { id: d.id } }) };
    }),
    ...days.votes.map((v): Going => {
      const { mine, line } = voteLine(v);
      return { key: v.id, way: 'vote', title: v.day ? `${v.title}, ${small(dayLabel(v.day))}` : v.title, line: `${line}${!v.starting && !mine ? `. From ${v.by}` : ''}${v.id.startsWith('sample-') ? '. Sample friends' : ''}`, mine, at: +new Date(v.at), over: v.stage === 'settled', open: () => router.push({ pathname: '/vote/[id]', params: { id: v.id } }) };
    }),
    ...(lists.lists ?? []).map((l): Going => ({ key: l.id, way: 'list', title: l.title, line: [l.cityId && city(l.cityId).name, `${l.places.length} ${l.places.length === 1 ? 'place' : 'places'}`, namesLine(l.people, me)].filter(Boolean).join('. '), mine: false, at: 0, over: false, open: () => router.push({ pathname: '/shared-list/[id]', params: { id: l.id } }) })),
  ].sort((a, b) => Number(b.mine) - Number(a.mine) || Number(a.over) - Number(b.over) || b.at - a.at);
  return { rows, failed: lost || days.failed || lists.failed, retry: () => { void loadDecisions(); void loadVotes(); void refreshLists(); } };
}
const small = (x: string) => (x === 'Today' || x === 'Tomorrow' ? x.toLowerCase() : x);
const FEW = 4;
export function GoingOn(): React.ReactNode {
  const t = useTheme(), { rows, failed, retry } = useGoing(), [all, setAll] = useState(false), turns = rows.filter((r) => r.mine).length, shown = all ? rows : rows.slice(0, Math.max(FEW, turns));
  if (!rows.length && !failed) return null;
  return (
    <Section title={turns && turns === shown.length ? 'Waiting for you' : 'Going on now'}>
      {!!rows.length && <View>{shown.map((r) => (
        <Press key={r.key} label={`${r.mine ? 'Your turn. ' : ''}${WAYS[r.way].title}. ${r.title}. ${r.line}`} onPress={r.open} style={{ paddingVertical: 9 }}>
          <Row gap={14}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: WAYS[r.way].bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: r.over ? 0.6 : 1 }}><View style={{ transform: [{ scale: 0.5 }] }}><WayArt id={r.way} /></View></View>
            <View style={{ flex: 1 }}><T v="item" lines={2}>{r.title}</T><Row gap={6}>{r.mine && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.route }} />}<Muted lines={2} bold={r.mine} color={r.mine ? t.c.ink : undefined} style={{ flexShrink: 1 }}>{r.line}</Muted></Row></View>
            <ChevronRight size={18} color={t.c.muted} />
          </Row>
        </Press>))}</View>}
      {rows.length > shown.length && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`Show all ${rows.length}`} onPress={() => setAll(true)} /></View>}
      {failed && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>We couldn’t check what’s new.</Muted><Button kind="plain" title="Try again" onPress={retry} /></Row>}
    </Section>
  );
}
