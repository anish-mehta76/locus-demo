import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Modal, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadPhoto, settlePhotos, usePhotoState, type Got } from '@/data/my-photos';
import { useStore } from '@/store';
import { ChevronLeft, ChevronRight, Image as Picture, Repeat, X } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Thumbnails before the rest fold into a "+3". */
const SHOWN = 4;
function usePhoto(id: string, owner?: string) {
  const [got, set] = useState<Got | null>(null), turn = useRef(0);
  const load = useCallback(() => { const mine = ++turn.current; set(null); void loadPhoto(id, owner).then((x) => { if (turn.current === mine) set(x); }); }, [id, owner]);
  useEffect(() => { load(); return () => { turn.current++; }; }, [load]);
  return { got, retry: load };
}
const WORDS = { missing: 'Not here', failed: 'Try again' };
/** One small photo. A photo that didn't load can be tapped to try again. `onGone` hears when there's no such photo. */
export function PhotoThumb({ id, owner, size, label, onPress, onGone }: { id: string; owner?: string; size: number; label: string; onPress?: () => void; onGone?: (id: string) => void }) {
  const t = useTheme(), { got, retry } = usePhoto(id, owner), ready = got?.state === 'ready', gone = got?.state === 'missing';
  useEffect(() => { if (gone) onGone?.(id); }, [gone, id, onGone]);
  const says = !got ? `${label}, loading` : ready ? label : gone ? `${label} isn’t on this device or in your account yet. Look again` : `${label} didn’t load. Try again`;
  return (
    <Press label={says} disabled={!got || (ready && !onPress)} onPress={ready ? onPress : retry} style={{ width: size, height: size, borderRadius: 16, overflow: 'hidden', alignItems: 'center', backgroundColor: t.c.surface, opacity: 1 }}>
      {!got ? <ActivityIndicator color={t.c.muted} /> : got.state === 'ready' ? <Image source={{ uri: got.uri }} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: size, height: size }} />
        : <View style={{ alignItems: 'center', gap: 2 }}>{gone ? <Picture size={20} color={t.c.muted} /> : <Repeat size={18} color={t.c.muted} />}<Muted style={{ fontSize: 12, lineHeight: 16 }}>{WORDS[got.state]}</Muted></View>}
    </Press>
  );
}
/** Photos from a journal entry, by id. `owner` is whose they are; leave it out for your own. */
export function MyPhotos({ ids, owner, size = 76 }: { ids: string[]; owner?: string; size?: number }): ReactNode {
  const t = useTheme(), [open, setOpen] = useState<number | null>(null), [gone, setGone] = useState<string[]>([]);
  const onGone = useCallback((id: string) => setGone((g) => (g.includes(id) ? g : [...g, id])), []);
  // A friend's photo we can't see is no different from one that isn't there, so it leaves no trace. Your own says it's missing.
  const list = owner ? ids.filter((id) => !gone.includes(id)) : ids;
  if (!list.length) return null;
  const shown = list.length > SHOWN ? list.slice(0, SHOWN - 1) : list, more = list.length - shown.length;
  return (
    <Col gap={6}>
      <Row wrap>
        {shown.map((id, i) => <PhotoThumb key={id} id={id} owner={owner} size={size} label={`Photo ${i + 1} of ${list.length}`} onPress={() => setOpen(i)} onGone={owner ? onGone : undefined} />)}
        {more > 0 && <Press label={`${more} more photos`} onPress={() => setOpen(shown.length)} style={{ width: size, height: size, borderRadius: 16, alignItems: 'center', backgroundColor: t.c.surface }}><T bold>+{more}</T></Press>}
      </Row>
      {!owner && <UploadLine ids={list} />}
      {open !== null && <Viewer ids={list} owner={owner} at={Math.min(open, list.length - 1)} onClose={() => setOpen(null)} />}
    </Col>
  );
}
/** Says when photos haven't reached the account. For one visit's photos, or all of them. Says nothing when everything's in, or there's no account. */
export function UploadLine({ ids }: { ids?: string[] }) {
  const { waiting, full, stuck } = usePhotoState(), account = useStore((s) => !!s.account), n = ids ? ids.filter((id) => waiting.includes(id)).length : waiting.length;
  if (!n || !account) return null;
  const which = `${n} ${n === 1 ? 'photo' : 'photos'}`;
  if (full) return <Muted>{which} not uploaded. There’s no room for more in your account right now, so {n === 1 ? 'it stays' : 'they stay'} on this device.</Muted>;
  return <Row wrap gap={12}><Muted>{which} not uploaded yet.{stuck ? ' We’ll keep trying.' : ''}</Muted>{stuck && <Button kind="plain" title="Try now" onPress={() => void settlePhotos().catch(() => undefined)} />}</Row>;
}
function Viewer({ ids, owner, at, onClose }: { ids: string[]; owner?: string; at: number; onClose: () => void }) {
  const t = useTheme(), inset = useSafeAreaInsets(), still = useReducedMotion(), [now, setNow] = useState(at), i = Math.min(now, ids.length - 1);
  return (
    <Modal visible animationType={still ? 'none' : 'fade'} onRequestClose={onClose}>
      <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: t.c.bg, paddingTop: inset.top + 8, paddingBottom: Math.max(16, inset.bottom) }}>
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 }}><T v="item">{ids.length > 1 ? `Photo ${i + 1} of ${ids.length}` : 'Photo'}</T><IconButton icon={X} label="Close photo" onPress={onClose} /></Row>
        <Large key={ids[i]} id={ids[i]} owner={owner} label={`Photo ${i + 1} of ${ids.length}`} />
        {ids.length > 1 && <Row gap={16} style={{ justifyContent: 'center', paddingTop: 12 }}><IconButton icon={ChevronLeft} label="Previous photo" disabled={!i} onPress={() => setNow(i - 1)} /><IconButton icon={ChevronRight} label="Next photo" disabled={i === ids.length - 1} onPress={() => setNow(i + 1)} /></Row>}
      </View>
    </Modal>
  );
}
function Large({ id, owner, label }: { id: string; owner?: string; label: string }) {
  const t = useTheme(), { got, retry } = usePhoto(id, owner);
  if (got?.state === 'ready') return <Image source={{ uri: got.uri }} accessibilityLabel={label} accessibilityIgnoresInvertColors resizeMode="contain" style={{ flex: 1, width: '100%' }} />;
  return (
    <Col gap={14} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      {!got ? <ActivityIndicator color={t.c.muted} /> : <>
        <T center>{got.state === 'failed' ? 'We couldn’t load this photo. Check your connection.' : owner ? 'This photo isn’t available.' : 'This photo isn’t here yet. If you added it on another device, open Locus there so it can finish uploading.'}</T>
        <Button kind="quiet" title="Try again" onPress={retry} />
      </>}
    </Col>
  );
}
