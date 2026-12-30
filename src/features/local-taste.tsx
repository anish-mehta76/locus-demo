import { useMemo } from 'react';
import { View } from 'react-native';
import { SAMPLE_PEOPLE } from '@/config/rules';
import { hood, placesIn } from '@/data';
import { localProfile } from '@/logic/overlap';
import { useWorld } from '@/store';
import { CATEGORY_LABEL } from '@/types';
import { Bar, Col, Muted, Row, Score, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { factLine, PlaceRow } from './shared';

/** What people who live here like more than people passing through. Nothing shows when there's too little to go on. */
export function LocalTaste({ hoodId }: { hoodId: string }) {
  const w = useWorld(), t = useTheme(), h = hood(hoodId), x = useMemo(() => (SAMPLE_PEOPLE || w.crowd ? localProfile(w, placesIn([hoodId])) : null), [w, hoodId]);
  if (!x) return null;
  const top = Math.max(1, ...x.leans.map((l) => l.by));
  return (
    <Section title={`What ${h.name} goes for`}>
      {x.leans.map(({ c, by }) => <Col key={c} gap={5}><Row style={{ justifyContent: 'space-between' }}><T v="item">{CATEGORY_LABEL[c]}</T><Muted>{by.toFixed(1)} above visitors</Muted></Row><Bar value={by / top} color={t.c.levels[3]} /></Col>)}
      {!!x.favorites.length && <Col gap={4}><T v="item" style={{ marginTop: 6 }}>Better loved by locals</T><View>{x.favorites.map(({ place, locals, visitors }) => <PlaceRow key={place.id} place={place} note={`${factLine(place)}. Visitors give it ${visitors.toFixed(1)}`} right={<Score score={Math.round(locals * 10) / 10} />} />)}</View></Col>}
      <Muted>{w.crowd ? `Average scores from locals and visitors on Locus, across ${x.places} places.` : `Average scores from sample locals and visitors, across ${x.places} places. Made-up people until you sign in.`}</Muted>
    </Section>
  );
}
