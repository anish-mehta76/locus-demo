import { useState } from 'react';
import { useStore } from '@/store';
import { bucketOf } from '@/logic/ranking';
import { Button, Muted, Row, Sheet, T } from '@/ui/kit';
import { cheer } from '@/ui/motion';

/** For somewhere they've been: count another visit, or take it back. Only once a day, so a double tap isn't two trips. */
export function BeenAgain({ id, name }: { id: string; name: string }) {
  const been = useStore((s) => s.checkins.includes(id)), visits = useStore((s) => s.visits[id]), revisit = useStore((s) => s.revisit), uncheck = useStore((s) => s.uncheck), ranked = useStore((s) => !!bucketOf(s.ranking, id)), [sure, setSure] = useState(false);
  if (!been) return null;
  const last = visits?.[visits.length - 1], today = !!last && new Date(last).toDateString() === new Date().toDateString(), n = visits?.length ?? 1;
  return (
    <>
      <Row gap={18} wrap><Button kind="quiet" title={today ? 'Counted for today' : 'Been again'} disabled={today} onPress={() => { revisit(id); cheer(); }} />{n > 1 && <Muted>{n} visits</Muted>}
        {/* One tap by mistake needs one tap to fix. Anything more is worth a question. */}
        <Button kind="plain" title="I haven’t been here" onPress={() => (ranked || n > 1 ? setSure(true) : uncheck(id))} /></Row>
      <Sheet open={sure} onClose={() => setSure(false)} title={`Take ${name} off your places?`}>
        <T>This removes {n > 1 ? `all ${n} visits` : 'the visit'}{ranked ? ' and your rating' : ''}. Anything you wrote about it in your journal stays there.</T>
        <Button title="Take it off" onPress={() => { setSure(false); uncheck(id); }} /><Button kind="quiet" title="Keep it" onPress={() => setSure(false)} />
      </Sheet>
    </>
  );
}
