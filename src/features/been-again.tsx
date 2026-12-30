import { useStore } from '@/store';
import { Button, Muted, Row } from '@/ui/kit';
import { cheer } from '@/ui/motion';

/** For somewhere they've been: count another visit. Only once a day, so a double tap isn't two trips. */
export function BeenAgain({ id }: { id: string }) {
  const been = useStore((s) => s.checkins.includes(id)), visits = useStore((s) => s.visits[id]), revisit = useStore((s) => s.revisit);
  if (!been) return null;
  const last = visits?.[visits.length - 1], today = !!last && new Date(last).toDateString() === new Date().toDateString(), n = visits?.length ?? 1;
  return <Row gap={12}><Button kind="quiet" title={today ? 'Counted for today' : 'Been again'} disabled={today} onPress={() => { revisit(id); cheer(); }} />{n > 1 && <Muted>{n} visits</Muted>}</Row>;
}
