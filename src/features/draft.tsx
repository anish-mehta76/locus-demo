import { router, usePreventRemove } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { useStore, type Trip } from '@/store';
import { Button, Col, Sheet, T } from '@/ui/kit';

/** `go` is where they were headed when we asked. `gone` is a draft just let go of, so its page has something to show while it slides away. */
const useAsk = create<{ open: boolean; title: string; /** It's from before, and something newer is waiting to open. */ older: boolean; go: () => void; /** The draft whose page is open, even underneath another. */ on: string; gone: Trip | null }>(() => ({ open: false, title: '', older: false, go: () => {}, on: '', gone: null }));
const ask = (go: () => void, older = false) => useAsk.setState({ open: true, older, title: useStore.getState().draft?.title ?? '', go });
export const useGone = (id: string) => useAsk((s) => (s.gone?.id === id ? s.gone : undefined));

/** Opens a new day as a draft. Nothing is saved until they say so, and one already waiting is asked about first. */
export function openDraft(trip: Trip) {
  const go = () => { useStore.getState().set({ draft: trip }); router.push({ pathname: '/trip/[id]', params: { id: trip.id } }); };
  if (useStore.getState().draft) ask(go, true); else go();
}
/** For the tab bar: asks when a draft is open, including one underneath the page in front. */
export function leaveDraft(go: () => void) {
  const { draft } = useStore.getState();
  if (draft && useAsk.getState().on === draft.id) ask(go); else go();
}
/** Asks before a draft's page closes: the Back button, the browser's own, or a swipe. */
export function useDraftGuard(id: string) {
  const draft = useStore((s) => s.draft?.id === id);
  useEffect(() => {
    if (!draft) return;
    useAsk.setState({ on: id });
    // Reloading keeps the draft, so the browser's own "Changes may not be saved" would be wrong. This has to come before usePreventRemove, which adds that listener.
    const hush = (e: Event) => e.stopImmediatePropagation(), web = Platform.OS === 'web';
    if (web) window.addEventListener('beforeunload', hush, true);
    return () => { useAsk.setState({ on: '' }); if (web) window.removeEventListener('beforeunload', hush, true); };
  }, [draft, id]);
  usePreventRemove(draft, ({ repeat }) => ask(repeat));
  return draft;
}
/** One question for every way out. It sits in the layout so it outlives the page it asks about. */
export function SaveAsk() {
  const { open, title, older, go } = useAsk(), close = () => useAsk.setState({ open: false });
  // The page has to hear that the draft is settled before anyone leaves, or it would ask again.
  const leave = () => { close(); setTimeout(go, 0); };
  const save = () => { const s = useStore.getState(); if (s.draft) s.saveTrip(s.draft); leave(); };
  const drop = () => { const s = useStore.getState(); useAsk.setState({ gone: s.draft }); s.set({ draft: null }); leave(); setTimeout(() => useAsk.setState({ gone: null }), 700); };
  return (
    <Sheet open={open} onClose={close} title={older ? 'You have an older draft' : 'Do you want to save this plan?'}>
      <T>{older ? `You never saved “${title}”. Keep it in your plans, or let it go? Your new day opens either way.` : `“${title}” is still a draft. Save it to find it later in your plans.`}</T>
      <Col gap={10}><Button title={older ? 'Keep the old one too' : 'Save'} onPress={save} /><Button kind="quiet" title={older ? 'Let it go' : 'Don’t save'} onPress={drop} /><Button kind="plain" title={older ? 'Not yet' : 'Keep looking'} onPress={close} /></Col>
    </Sheet>
  );
}
