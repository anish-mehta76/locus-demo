import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { place } from '@/data';
import { turnLine, type Summary } from '@/logic/decide';
import { useStore } from '@/store';
import { loadDecisions, onDevice, useLive, useOpenDecisions } from '@/store/decisions';
import { ChevronRight, Vote } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { decisionName } from './decide-bits';

/** On the Friends page: start deciding together, and anything still open. */
export function DecideCard(): React.ReactNode {
  const t = useTheme(), who = useStore((s) => s.account?.owner), open = useOpenDecisions(), failed = useLive((s) => s.failed);
  useFocusEffect(useCallback(() => { if (who) void loadDecisions(); }, [who]));
  return (
    <View style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, padding: 18, gap: 14 }}>
      <Row gap={14} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t.c.accent, alignItems: 'center', justifyContent: 'center' }}><Vote size={21} color={t.c.onAccent} strokeWidth={2.2} /></View>
        <Col gap={2} style={{ flex: 1 }}><T v="heading">Can’t agree on where to go?</T><T>Everyone swipes the same places. Go where you all said yes.</T></Col>
      </Row>
      {!!open.length && <View>{open.slice(0, 6).map((d) => <Open key={d.id} d={d} />)}</View>}
      {failed && !!who && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>We couldn’t check on your group decisions.</Muted><Button kind="plain" title="Try again" onPress={() => void loadDecisions()} /></Row>}
      <Button title="Decide together" onPress={() => router.push('/decide/new')} />
    </View>
  );
}
function Open({ d }: { d: Summary }) {
  const t = useTheme(), asked = d.myState === 'invited', turn = turnLine(d.stage, d.people, d.starting), pass = d.id.startsWith('pass-');
  const spot = d.stage === 'settled' ? (d.place && place(d.place)?.name) || 'Decided' : '';
  const line = asked ? `${d.by ?? 'A friend'} wants your help` : spot ? (spot === 'Decided' ? spot : `Going to ${spot}`) : pass ? (d.stage === 'picking' ? 'Ready for you all to choose' : 'On this phone, waiting for the next person') : turn.line, mine = asked || (!spot && turn.mine);
  return (
    <Press label={`${decisionName(d)}. ${line}`} onPress={() => router.push({ pathname: '/decide/[id]', params: { id: d.id } })}>
      <Row gap={10} style={{ paddingVertical: 8 }}><View style={{ flex: 1 }}><T v="item" lines={1}>{decisionName(d)}</T><Row gap={6}>{mine && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.c.route }} />}<Muted lines={1} bold={mine} color={mine ? t.c.ink : undefined} style={{ flexShrink: 1 }}>{line}{onDevice(d.id) && !pass ? '. Sample friends' : ''}</Muted></Row></View><ChevronRight size={18} color={t.c.muted} /></Row>
    </Press>
  );
}
