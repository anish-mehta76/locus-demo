import { MoreHorizontal } from '@/ui/icons';
import { useState } from 'react';
import { View } from 'react-native';
import { canSee } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import { blockPerson, reportTip } from '@/store/friends';
import type { Place, Rating } from '@/types';
import { Button, Col, IconButton, Muted, Row, Sheet, T } from '@/ui/kit';
import { openPlace } from './shared';

/** Tips from people whose ratings you're allowed to see, with report and block on each. */
export function Tips({ places, limit = 5, showPlace }: { places: Place[]; limit?: number; showPlace?: boolean }) {
  const w = useWorld(), reported = useStore((s) => s.reported), real = useStore((s) => !!s.account);
  const [open, setOpen] = useState<Rating | null>(null), [failed, setFailed] = useState(false);
  const close = () => { setOpen(null); setFailed(false); }, run = (job: Promise<unknown>) => job.then(close, () => setFailed(true));
  const rows = places.flatMap((p) => w.ratings(p.id).filter((r) => r.tip && canSee(w, r.userId) && !w.blockedIds.has(r.userId) && !reported.includes(`${r.userId}|${r.placeId}`)).map((r) => ({ r, p, local: r.local ?? w.isLocal(w.user(r.userId)!, p.hoodId) }))).sort((a, b) => Number(b.r.userId === 'me') - Number(a.r.userId === 'me') || Number(b.local) - Number(a.local)).slice(0, limit);
  if (!rows.length) return <T>No tips yet. Been here? Leave the first one.</T>;
  return (
    <Col gap={16}>
      {rows.map(({ r, p, local }) => (
        <Row key={r.userId + r.placeId} gap={10} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><T>“{r.tip}”</T><Muted>{w.user(r.userId)!.name}, {local ? 'Local' : 'Visitor'}, {r.score.toFixed(1)}</Muted>{showPlace && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={p.name} onPress={() => openPlace(p.id)} /></View>}</View>
          {r.userId !== 'me' && <IconButton icon={MoreHorizontal} label="Report or block" size={44} onPress={() => setOpen(r)} />}
        </Row>
      ))}
      <Sheet open={!!open} onClose={close} title="Something wrong?">
        <T>Reporting hides this tip for you. {real ? 'We keep a copy to look into.' : 'With an account, it’s also sent to us.'}</T>
        <Button title="Report this tip" onPress={() => run(reportTip(open!.userId, open!.placeId))} />
        <Button kind="quiet" title={`Block ${open ? w.user(open.userId)!.name : ''}`} onPress={() => run(blockPerson(open!.userId))} />
        {failed && <T>That didn’t go through. Check your connection and try again.</T>}
      </Sheet>
    </Col>
  );
}
