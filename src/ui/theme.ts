import { useEffect, useState } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';

type Colors = {
  bg: string; surface: string; card: string; ink: string; muted: string; line: string;
  /** Highlight fill. Always carries dark ink, never used for text. */
  accent: string; onAccent: string; accentSoft: string;
  /** Main buttons. */
  action: string; onAction: string;
  route: string; water: string; land: string;
  great: string; onGreat: string; fine: string; onFine: string; no: string; onNo: string;
  /** Novice to Legend. */
  levels: [string, string, string, string, string]; onLevels: [string, string, string, string, string];
};
const INK = '#0F1720';
const light: Colors = {
  bg: '#FFFFFF', surface: '#F3F6F6', card: '#FFFFFF', ink: INK, muted: '#5F6B76', line: '#E6EBEC',
  accent: '#CDF24E', onAccent: INK, accentSoft: '#F1FAD3', action: INK, onAction: '#FFFFFF',
  route: '#FF5A36', water: '#DCEEF6', land: '#F7F9F4',
  great: '#DDF6E2', onGreat: '#0A6637', fine: '#FFF0C9', onFine: '#775000', no: '#FFE2DC', onNo: '#9B2A18',
  levels: ['#E6EBEC', '#E3F6A8', '#B8E64A', '#3FAE73', INK], onLevels: [INK, INK, INK, INK, '#CDF24E'],
};
const dark: Colors = {
  bg: '#0E1318', surface: '#1A2127', card: '#1A2127', ink: '#F2F6F6', muted: '#9FACB5', line: '#2A343B',
  accent: '#CDF24E', onAccent: INK, accentSoft: '#2B3619', action: '#CDF24E', onAction: INK,
  route: '#FF7A59', water: '#13252F', land: '#222C32',
  great: '#173B28', onGreat: '#8BE5AE', fine: '#40330F', onFine: '#FFD977', no: '#46201A', onNo: '#FFAA9B',
  levels: ['#2A343B', '#4C5F22', '#8DB52F', '#3FAE73', '#F2F6F6'], onLevels: ['#F2F6F6', '#F2F6F6', INK, INK, INK],
};
const base = {
  radius: 24, pill: 99,
  font: { head: 'Outfit_600SemiBold', body: 'Figtree_500Medium', medium: 'Figtree_600SemiBold', bold: 'Figtree_700Bold' },
  headTracking: -0.6,
  /** Inks for the illustrations. */
  art: { sky: ['#D9EFFA', '#FFE6D3', '#E6F5CF', '#F6E3EE'], far: '#A5CEDD', mid: '#4FA38F', near: '#1D4252', hot: '#FF7F5E', light: '#FFFDF7', dark: INK, sun: '#FFCB57' },
};
export type Theme = typeof base & { dark: boolean; c: Colors; shadow: object };

/** An embedding page can pin light or dark with data-theme on <html>. */
function usePinnedScheme() {
  const [pin, setPin] = useState<string | undefined>(() => (Platform.OS === 'web' && typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined));
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.documentElement;
    const o = new MutationObserver(() => setPin(root.dataset.theme));
    o.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return pin;
}
const themes = {
  light: { ...base, dark: false, c: light, shadow: { boxShadow: '0 8px 28px rgba(15,23,32,0.09)' } } as Theme,
  dark: { ...base, dark: true, c: dark, shadow: { boxShadow: '0 8px 28px rgba(0,0,0,0.4)' } } as Theme,
};
export function useTheme(): Theme {
  const system = useColorScheme(), pin = usePinnedScheme();
  return themes[(pin === 'dark' || pin === 'light' ? pin : system) === 'dark' ? 'dark' : 'light'];
}
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 26, xxl: 40 };
/** Room for the floating tab bar. */
export const TAB_SPACE = 92;
export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, wide: width >= 960, tablet: width >= 700, gutter: width >= 700 ? 32 : width < 350 ? 16 : 20 };
}
