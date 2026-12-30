import { useState } from 'react';
import { Platform, Share } from 'react-native';
import { BRAND } from '@/config/brand';
import { hood, place } from '@/data';
import { clock } from '@/logic/itinerary';
import { encodePlan, MAX_LINK, plain } from '@/logic/share';
import { useStore, type Trip } from '@/store';
import { Button, Chip, Input, Muted, Row, Sheet, T } from '@/ui/kit';

type Win = { __appUrl?: () => string; location: { origin: string; pathname: string } };
/**
 * The address a plan opens at. On the public site everything lives on one page, so the plan rides on that page's own
 * address (scripts/make-preview.mjs reads it). A phone links to the public site.
 */
export function shareUrl(trip: Trip, by?: string): string | null {
  const data = encodePlan(trip, by);
  if (data.length > MAX_LINK) return null;
  if (Platform.OS !== 'web') return `${BRAND.site}#plan=${data}`;
  const w = globalThis as unknown as Win;
  return w.__appUrl ? `${w.location.origin}${w.location.pathname}#plan=${data}` : `${w.location.origin}/shared#${data}`;
}
export const shareText = (trip: Trip) => `${trip.title}\n${trip.plan.stops.flatMap((s) => { const p = place(s.placeId); return p ? [`${clock(s.arrive)}  ${p.name}, ${hood(p.hoodId).name}`] : []; }).join('\n')}\nMade with ${BRAND.name}`;

/** Send a plan as a link or as text. A name only goes along if it's switched on here. */
export function ShareSheet({ trip, open, onClose }: { trip: Trip; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Share this day">{open && <Body trip={trip} />}</Sheet>;
}
function Body({ trip }: { trip: Trip }) {
  const mine = useStore((s) => s.name).trim().split(/\s+/)[0] ?? '', [signed, setSigned] = useState(false), [name, setName] = useState(mine === 'You' ? '' : mine), [said, setSaid] = useState(''), [show, setShow] = useState('');
  const by = signed ? plain(name, 24) : '', url = shareUrl(trip, by);
  const send = async (text: string, done: string) => {
    try {
      if (Platform.OS !== 'web') { await Share.share({ message: text }); return; }
      await navigator.clipboard.writeText(text); setSaid(done); setShow('');
    } catch { setSaid('Copy it from here:'); setShow(text); }
  };
  return (
    <>
      <T>Anyone with the link can see the day and save their own copy. Changes you make later won’t show up in it.</T>
      <Row wrap><Chip role="checkbox" title="Add my first name" on={signed} onPress={() => { setSigned(!signed); setSaid(''); setShow(''); }} /></Row>
      {signed && <Input label="First name" placeholder="First name" value={name} maxLength={24} onChangeText={(x) => { setName(x); setSaid(''); setShow(''); }} />}
      <Muted>The link holds this day’s name, stops, times and settings. It leaves out where you start and end, your taste and your friends.</Muted>
      {url ? <Button title={Platform.OS === 'web' ? 'Copy link' : 'Share link'} onPress={() => send(url, 'Link copied. Paste it to whoever’s coming.')} /> : <T>This day is too long for a link. Send it as text instead.</T>}
      <Button kind="quiet" title={Platform.OS === 'web' ? 'Copy as text' : 'Share as text'} onPress={() => send(shareText(trip), 'Copied as text.')} />
      {!!said && <T bold>{said}</T>}
      {!!show && <T style={{ userSelect: 'text' }}>{show}</T>}
    </>
  );
}
