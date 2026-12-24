import { MoreHorizontal } from '@/ui/icons';
import { useState } from 'react';
import { View } from 'react-native';
import { canSee } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import type { Place, Rating } from '@/types';
import { Button, Col, IconButton, Muted, Row, Sheet, T } from '@/ui/kit';
import { openPlace } from './shared';

/** Tips from people whose ratings you're allowed to see, with report and block on each. */
export function Tips({ places, limit = 5, showPlace }: { places: Place[]; limit?: number; showPlace?: boolean }) {
  const w = useWorld(), reported = useStore((s) => s.reported), blocked = useStore((s) => s.blocked), set = useStore((s) => s.set);
  const [open, setOpen] = useState<Rating | null>(null);
  const rows = places.flatMap((p) => (w.byPlace.get(p.id) ?? []).filter((r) => r.tip && canSee(w, r.userId) && !w.blockedIds.has(r.userId) && !reported.includes(`${r.userId}|${r.placeId}`)).map((r) => ({ r, p, local: w.isLocal(w.users.get(r.userId)!, p.hoodId) }))).sort((a, b) => Number(b.r.userId === 'me') - Number(a.r.userId === 'me') || Number(b.local) - Number(a.local)).slice(0, limit);
  if (!rows.length) return <T>No tips yet. Been here? Leave the first one.</T>;
  return (
    <Col gap={16}>
      {rows.map(({ r, p, local }) => (
        <Row key={r.userId + r.placeId} gap={10} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><T>“{r.tip}”</T><Muted>{w.users.get(r.userId)!.name}, {local ? 'Local' : 'Visitor'}, {r.score.toFixed(1)}</Muted>{showPlace && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={p.name} onPress={() => openPlace(p.id)} /></View>}</View>
          {r.userId !== 'me' && <IconButton icon={MoreHorizontal} label="Report or block" size={44} onPress={() => setOpen(r)} />}
        </Row>
      ))}
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Something wrong?">
        <T>Reporting hides this tip for you. In the finished app it also goes to a moderator.</T>
        <Button title="Report this tip" onPress={() => { set({ reported: [...reported, `${open!.userId}|${open!.placeId}`] }); setOpen(null); }} />
        <Button kind="quiet" title={`Block ${open ? w.users.get(open.userId)!.name : ''}`} onPress={() => { set({ blocked: [...blocked, open!.userId] }); setOpen(null); }} />
      </Sheet>
    </Col>
  );
}
