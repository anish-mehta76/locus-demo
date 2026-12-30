import { router } from 'expo-router';
import { View } from 'react-native';
import { closest } from '@/logic/challenges';
import { useStore } from '@/store';
import { ChevronRight, Flag } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { useChallenges, useFinishes, useNext } from './challenges-data';
import { ChallengeLine, Finished, sentence, titleOf, Won } from './challenges-parts';
import { Fold } from './places-panel';
import { factLine, PlaceRow } from './shared';

const open = () => router.push('/challenges');
/** On the You page. */
export function ChallengesFold(): React.ReactNode {
  const b = useChallenges(), { won, close } = useFinishes(b), active = b.rows.filter((r) => !r.pr.done), done = b.rows.filter((r) => r.pr.done);
  const value = [active.length && `${active.length} going`, done.length && `${done.length} finished`].filter(Boolean).join(', ');
  return (
    <>
      <Fold title="Challenges" value={b.ready ? value : undefined}>
        {!b.ready ? (b.failed ? <><T>We couldn’t load your challenges. Check your connection.</T><Row><Button kind="quiet" title="Try again" onPress={b.retry} /></Row></> : <Muted>Loading your challenges…</Muted>) : <>
          {active.map((m) => <Press key={m.c.id} label={`${titleOf(m)}, ${m.pr.n} of ${m.c.def.goal}`} onPress={open}><ChallengeLine m={m} /></Press>)}
          {!!done.length && <Finished rows={done} />}
          {!b.rows.length && <T>Small reasons to go somewhere new. Pick one and take as long as you like.</T>}
          <Row><Button kind="quiet" title={b.rows.length ? 'See all' : 'Pick a challenge'} onPress={open} /></Row>
        </>}
      </Fold>
      <Won m={won} onClose={close} />
    </>
  );
}
/** On the Home page: the challenge closest to done and one place to go for it, or a quiet way in. */
export function ChallengeNudge(): React.ReactNode {
  const t = useTheme(), onboarded = useStore((s) => s.onboarded), b = useChallenges(), { won, close } = useFinishes(b), m = closest(b.rows), { places: [next] } = useNext(b, m, 1);
  if (!onboarded || !b.ready) return null;
  return (
    <View>
      {m ? <Section title="Your challenge" action={<Button kind="plain" title="See all" onPress={open} />}>
        <Press label={`${titleOf(m)}, ${m.pr.n} of ${m.c.def.goal}`} onPress={open}><ChallengeLine m={m} /></Press>
        {next ? <PlaceRow place={next} note={`This would count. ${factLine(next)}`} right={<ChevronRight size={18} color={t.c.muted} />} /> : <Muted>{sentence(m.c.def.what(m.name))}</Muted>}
      </Section> : <Press label="Pick a challenge" onPress={open}><Row gap={12}><Flag size={20} color={t.c.muted} strokeWidth={2.2} /><Col gap={0} style={{ flex: 1 }}><T v="item">Pick a challenge</T><Muted>A small reason to go somewhere new.</Muted></Col><ChevronRight size={18} color={t.c.muted} /></Row></Press>}
      <Won m={won} onClose={close} />
    </View>
  );
}
