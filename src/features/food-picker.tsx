import { useMemo, useState } from 'react';
import { Chip, Col, Muted, Row, T } from '@/ui/kit';
import type { Place } from '@/types';
import { cuisinesOf } from '@/logic/cuisine';

export function FoodPicker({ places, value, change }: { places: Place[]; value: string[]; change: (v: string[]) => void }) {
  const [all, show] = useState(false);
  const cuisines = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of places) for (const c of cuisinesOf(p)) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
  }, [places]);
  if (!cuisines.length) return null;
  const visible = all ? [...cuisines].sort() : [...new Set([...value, ...cuisines.slice(0, 6)])];
  return <Col gap={8}>
    <T v="item">What are you in the mood to eat?</T>
    <Muted>Optional. See more of these cuisines in your cards and plans for this day.</Muted>
    <Row wrap gap={6}>{visible.map(c => <Chip key={c} role="checkbox" title={c} on={value.includes(c)}
      onPress={() => change(value.includes(c) ? value.filter(x => x !== c) : [...value, c])} />)}
      {cuisines.length > 6 && <Chip role="button" title={all ? 'Show fewer' : 'All cuisines'} onPress={() => show(!all)} />}
    </Row>
  </Col>;
}
