import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityData, cityOfPlace, loadCity, loadMoved, place, city } from '@/data';
import { addDays, dateLine, LIMITS, monthGrid, type Person } from '@/logic/shared-lists';
import type { Place } from '@/types';
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { factLine, KindDot } from './shared';

/** Someone on a list. They may be nobody's friend here, so this goes by the name the list came with. */
export function Face({ who, size = 40, ring }: { who: Person; size?: number; ring?: boolean }) {
  const t = useTheme(), fills = [t.art.hot, t.art.mid, t.art.sun, t.art.near, t.art.far], n = [...who.id].reduce((s, c) => s + c.charCodeAt(0), 0) % 5;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fills[n], alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: t.c.bg }}><T color={n === 2 || n === 4 ? t.art.dark : t.art.light} style={{ fontFamily: t.font.head, fontSize: size * 0.42, lineHeight: size * 0.56 }}>{([...who.name][0] ?? '?').toUpperCase()}</T></View>;
}
export function Faces({ people, size = 36, most = 6 }: { people: Person[]; size?: number; most?: number }) {
  const t = useTheme(), more = people.length - most;
  return (
    <View accessible accessibilityLabel={people.map((p) => p.name).join(', ')} style={{ flexDirection: 'row', alignItems: 'center' }}>
      {people.slice(0, most).map((p, i) => <View key={p.id} style={{ marginLeft: i ? -size * 0.28 : 0 }}><Face who={p} size={size} ring /></View>)}
      {more > 0 && <T v="small" bold color={t.c.muted} style={{ marginLeft: 6 }}>+{more}</T>}
    </View>
  );
}
/** "You, Mei and 2 others" */
export function namesLine(people: Person[], me: string) {
  const all = [...people.filter((p) => p.id === me).map(() => 'You'), ...people.filter((p) => p.id !== me).map((p) => p.name)];
  return all.length < 2 ? (all[0] === 'You' ? 'Just you' : all.join()) : all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} others` : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
}

/** One line that ticks on and off. */
export function TickRow({ title, line, on, onPress, place: p, disabled }: { title: string; line?: string; on: boolean; onPress: () => void; place?: Place; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Press role="checkbox" selected={on} disabled={disabled} label={[title, line].filter(Boolean).join(', ')} onPress={onPress}>
      <Row gap={12} style={{ paddingVertical: 8 }}>
        {p && <KindDot category={p.category} kind={p.kind} size={42} />}
        <View style={{ flex: 1 }}><T v="item" lines={2}>{title}</T>{!!line && <Muted lines={2}>{line}</Muted>}</View>
        <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}>{on ? <Check size={17} color={t.c.onAccent} strokeWidth={3} /> : <Plus size={17} color={t.c.ink} strokeWidth={2.6} />}</View>
      </Row>
    </Press>
  );
}
export const PlaceTick = ({ p, on, onPress, disabled, withCity }: { p: Place; on: boolean; onPress: () => void; disabled?: boolean; withCity?: boolean }) => <TickRow place={p} title={p.name} line={factLine(p, withCity)} on={on} onPress={onPress} disabled={disabled} />;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** A month to tap a day in. Phones and the web get the same one. */
function Calendar({ value, onPick }: { value: string | null; onPick: (d: string) => void }) {
  const t = useTheme(), now = today(), from = value ?? now, [at, setAt] = useState({ y: Number(from.slice(0, 4)), m: Number(from.slice(5, 7)) - 1 });
  const go = (n: number) => setAt(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (m + n + 12) % 12 }));
  const first = at.y * 12 + at.m <= Number(now.slice(0, 4)) * 12 + Number(now.slice(5, 7)) - 1;
  return (
    <Col gap={4} style={{ backgroundColor: t.c.surface, borderRadius: t.radius, padding: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}><IconButton icon={ChevronLeft} size={44} fill="transparent" label="Month before" disabled={first} onPress={() => go(-1)} /><T v="item">{MONTHS[at.m]} {at.y}</T><IconButton icon={ChevronRight} size={44} fill="transparent" label="Month after" onPress={() => go(1)} /></Row>
      <Row gap={0}>{INITIALS.map((d, i) => <View key={i} style={{ flex: 1 }}><Muted center>{d}</Muted></View>)}</Row>
      {monthGrid(at.y, at.m).map((week, i) => <Row key={i} gap={0}>{week.map((d, k) => (d ? (
        <Press key={d} role="radio" selected={d === value} disabled={d < now} label={dateLine(d)} onPress={() => onPick(d)} style={{ flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 22, backgroundColor: d === value ? t.c.accent : 'transparent' }}><T bold color={d === value ? t.c.onAccent : t.c.ink}>{Number(d.slice(8))}</T></Press>
      ) : <View key={k} style={{ flex: 1 }} />))}</Row>)}
    </Col>
  );
}
/** When it starts, if that's settled, and how many days it lasts. */
export function DatesField({ starts, days, onChange }: { starts: string | null; days: number; onChange: (starts: string | null, days: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Col gap={10}>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1, minWidth: 130 }}><T v="item">Starts</T><Muted>{starts ? dateLine(starts) : 'No date yet'}</Muted></View>
        <Row gap={14}>{!!starts && <Button kind="plain" title="Clear" onPress={() => onChange(null, days)} />}<Button kind="plain" title={open ? 'Done' : starts ? 'Change' : 'Pick a date'} onPress={() => setOpen(!open)} /></Row>
      </Row>
      {open && <Calendar value={starts} onPick={(d) => { onChange(d, days); setOpen(false); }} />}
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><T v="item">{days} {days === 1 ? 'day' : 'days'}</T>{!!starts && days > 1 && <Muted>Until {dateLine(addDays(starts, days - 1))}</Muted>}</View>
        <IconButton icon={Minus} size={44} label="One day less" disabled={days <= 1} onPress={() => onChange(starts, days - 1)} /><IconButton icon={Plus} size={44} label="One day more" disabled={days >= LIMITS.days} onPress={() => onChange(starts, days + 1)} />
      </Row>
    </Col>
  );
}

type Got = { state: 'here'; place: Place } | { state: 'loading' | 'failed' | 'gone' };
/** Places other people added can be in any city, so this loads whichever ones a list needs and says where each place stands. */
export function usePlaces(ids: string[]) {
  const key = [...new Set(ids.map(cityOfPlace))].sort().join(), [bad, setBad] = useState<Record<string, 'failed' | 'gone'>>({}), [moved, setMoved] = useState<Record<string, string> | null>(null), [n, bump] = useState(0);
  useEffect(() => {
    let on = true;
    for (const c of key ? key.split(',') : []) if (!cityData(city(c).id) || city(c).id !== c) loadCity(c).then(() => { if (on) { setBad((b) => { const next = { ...b }; delete next[c]; return next; }); bump((x) => x + 1); } }, (e: Error) => { if (on) setBad((b) => ({ ...b, [c]: e.message === 'No such city' ? 'gone' : 'failed' })); });
    return () => { on = false; };
  }, [key]);
  const ready = (c: string) => !!cityData(c) || (city(c).id !== c && !!cityData(city(c).id) && bad[c] !== 'gone');
  // A map update can give a place a new id. Look there before saying it's gone.
  const missing = ids.some((id) => ready(cityOfPlace(id)) && !place(id));
  useEffect(() => { let on = true; if (missing && !moved) loadMoved().then((m) => { if (on) setMoved(m.places); }, () => { if (on) setMoved({}); }); return () => { on = false; }; }, [missing, moved]);
  const find = useCallback((id: string): Got => {
    const p = place(id) ?? (moved && Object.hasOwn(moved, id) ? place(moved[id]) : undefined), c = cityOfPlace(id);
    return p ? { state: 'here', place: p } : bad[c] ? { state: bad[c] } : ready(c) && moved ? { state: 'gone' } : { state: 'loading' };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` goes up when a city arrives
  }, [bad, moved, n, key]);
  const failed = Object.keys(bad).filter((c) => bad[c] === 'failed' && key.split(',').includes(c));
  const retry = () => failed.forEach((c) => { setBad((b) => { const next = { ...b }; delete next[c]; return next; }); loadCity(c).then(() => bump((x) => x + 1), () => setBad((b) => ({ ...b, [c]: 'failed' }))); });
  return useMemo(() => ({ find, failed, retry }), [find, failed.join()]); // eslint-disable-line react-hooks/exhaustive-deps
}
