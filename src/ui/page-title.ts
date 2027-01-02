import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { BRAND } from '@/config/brand';

/** What the browser's tab, history and bookmarks call this page. */
export function usePageTitle(name?: string) {
  const front = useIsFocused();
  useEffect(() => { if (Platform.OS !== 'web' || !front) return; document.title = name ? `${name} · ${BRAND.name}` : BRAND.name; return () => { document.title = BRAND.name; }; }, [name, front]);
}
