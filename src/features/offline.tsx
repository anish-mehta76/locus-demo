import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** The website only. A phone has the whole map inside the app already. */
const WEB = Platform.OS === 'web' && typeof window !== 'undefined';
/** Saves the app and the cities you open for later. Released builds only: while developing it would serve old code. */
function register() {
  if (!WEB || __DEV__ || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  // The public site can sit in a folder, where its files are found relative to the page.
  const inFolder = '__appUrl' in window;
  navigator.serviceWorker.register(inFolder ? 'sw.js' : '/sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then((r) => {
    r.active?.postMessage({ type: 'have', urls: performance.getEntriesByType('resource').map((x) => x.name) });
  }).catch(() => { /* blocked, as inside an embedded preview: nothing is saved, and the app still works */ });
}
export function useOffline() {
  const [off, setOff] = useState(() => WEB && navigator.onLine === false);
  useEffect(() => {
    if (!WEB) return;
    const f = () => setOff(!navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  return off;
}
/** Goes once in the layout. Turns on offline use, and says so when the connection drops. */
export function OfflineNotice() {
  const t = useTheme(), off = useOffline();
  useEffect(register, []);
  if (!off) return null;
  return <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.c.fine, paddingHorizontal: 20, paddingVertical: 8 }}><T v="small" bold center color={t.c.onFine}>You’re offline. Saved plans and cities you’ve opened still work.</T></View>;
}
