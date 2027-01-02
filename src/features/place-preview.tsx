import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { hood } from '@/data';
import { usePhoto } from '@/data/photos';
import { summary } from '@/logic/describe';
import type { Moment } from '@/logic/hours';
import type { Place } from '@/types';
import type { LucideIcon } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { HoursPill } from './hours';
import { Growing, PlacePhoto } from './photo';
import { WantButton } from './places-panel';
import { factLine, openPlace, TagPill } from './shared';

const PRICE = ['Usually free', 'Around $15 a person', 'Around $30 a person', 'Around $65 a person', 'Around $120 a person'];
type Props = { place: Place | null | undefined; open: boolean; onClose: () => void; /** Why it was picked, in a line. */ reason?: ReactNode; /** The one main thing to do from here. */ action?: { title: string; onPress: () => void; disabled?: boolean; icon?: LucideIcon }; /** When the visit is planned for, in the place's own time. */ at?: Moment };
/** A look at a place without leaving the map or the list. */
export function PlacePreview({ place, open, onClose, reason, action, at }: Props) {
  return <Sheet open={open && !!place} onClose={onClose} title={place?.name ?? ''}>{open && place && <PlaceLook key={place.id} p={place} reason={reason} action={action} at={at} onClose={onClose} />}</Sheet>;
}
/** What's inside, for showing a place in something other than a sheet of its own. */
export function PlaceLook({ p, reason, action, at, onClose, head, more = 'Open the full page' }: { p: Place; onClose?: () => void; /** Straight under the photo. */ head?: ReactNode; more?: string } & Pick<Props, 'reason' | 'action' | 'at'>) {
  const t = useTheme(), [tall, setTall] = useState(false), said = summary(p, hood(p.hoodId)), m = p.more, photo = usePhoto(p);
  const facts = [p.path ? '' : !p.price && p.category === 'shopping' ? 'Free to browse' : PRICE[p.price], `Most people stay about ${p.minutes} min`, m?.reserve ? 'Book ahead' : ''].filter(Boolean);
  const picture = <Growing height={tall ? 360 : 190}><PlacePhoto place={p} height="100%" radius={t.radius} /></Growing>;
  return (
    <>
      {photo ? <Press label={tall ? 'Make the photo smaller' : 'Make the photo bigger'} onPress={() => setTall(!tall)}>{picture}</Press> : picture}
      {head}
      <Row wrap><TagPill place={p} /><Muted>{factLine(p)}{p.demo ? '. Made-up demo place' : ''}</Muted><HoursPill place={p} at={at} /></Row>
      {!!reason && <View style={{ backgroundColor: t.c.accentSoft, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}><T v="small" bold>Why it’s here</T>{typeof reason === 'string' ? <T>{reason}</T> : reason}</View>}
      {!!said && <T>{said}</T>}
      {!!m?.highlights?.length && <Col gap={6}><T v="item">Don’t miss</T>{m.highlights.slice(0, 3).map((x) => <Row key={x} gap={10} style={{ alignItems: 'flex-start' }}><View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 8, backgroundColor: t.c.levels[3] }} /><T style={{ flex: 1 }}>{x}</T></Row>)}</Col>}
      <Col gap={2}><Muted>{facts.join('. ')}.{p.path ? '' : ' Prices and visit lengths are typical, not confirmed.'}</Muted>{!!p.address && <Muted>{p.address}</Muted>}</Col>
      {action && <Button title={action.title} icon={action.icon} disabled={action.disabled} onPress={action.onPress} />}
      <WantButton id={p.id} />
      <View style={{ alignItems: 'center' }}><Button kind="plain" title={more} onPress={() => { onClose?.(); setTimeout(() => openPlace(p.id), 0); }} /></View>
    </>
  );
}
