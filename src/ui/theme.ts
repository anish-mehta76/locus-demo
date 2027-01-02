import { useEffect, useState } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';
import { useContrast, useLook } from './look';

type Colors = {
  bg: string; surface: string; card: string; ink: string; muted: string; line: string;
  /** The empty part of a bar, and the raised part of a dark control. Softer than a line in high contrast. */ track: string;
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
  bg: '#FFFFFF', surface: '#F3F6F6', card: '#FFFFFF', ink: INK, muted: '#5F6B76', line: '#E6EBEC', track: '#E6EBEC',
  accent: '#CDF24E', onAccent: INK, accentSoft: '#F1FAD3', action: INK, onAction: '#FFFFFF',
  route: '#FF5A36', water: '#DCEEF6', land: '#F7F9F4',
  great: '#DDF6E2', onGreat: '#0A6637', fine: '#FFF0C9', onFine: '#775000', no: '#FFE2DC', onNo: '#9B2A18',
  levels: ['#E6EBEC', '#E3F6A8', '#B8E64A', '#3FAE73', INK], onLevels: [INK, INK, INK, INK, '#CDF24E'],
};
const dark: Colors = {
  bg: '#0E1318', surface: '#1A2127', card: '#1A2127', ink: '#F2F6F6', muted: '#9FACB5', line: '#2A343B', track: '#2A343B',
  accent: '#CDF24E', onAccent: INK, accentSoft: '#2B3619', action: '#CDF24E', onAction: INK,
  route: '#FF7A59', water: '#13252F', land: '#222C32',
  great: '#173B28', onGreat: '#8BE5AE', fine: '#40330F', onFine: '#FFD977', no: '#46201A', onNo: '#FFAA9B',
  levels: ['#2A343B', '#4C5F22', '#8DB52F', '#3FAE73', '#F2F6F6'], onLevels: ['#F2F6F6', '#F2F6F6', INK, INK, INK],
};
/** High contrast: stronger text, edges that can be seen, and black behind dark. Only what has to change. */
const sharpLight: Colors = {
  ...light, surface: '#EEF2F2', muted: '#333F49', line: '#6F7C85', track: '#D5DCDE', accentSoft: '#E9F7BE', route: '#C2330F', land: '#FFFFFF',
  onGreat: '#004D27', onFine: '#553800', onNo: '#7C1606',
  levels: ['#D5DCDE', '#E3F6A8', '#B8E64A', '#1B7A49', INK], onLevels: [INK, INK, INK, '#FFFFFF', '#CDF24E'],
};
const sharpDark: Colors = {
  ...dark, bg: '#000000', surface: '#12181C', card: '#12181C', ink: '#FFFFFF', muted: '#D2DADF', line: '#8797A1', track: '#37434B', accentSoft: '#34431B',
  route: '#FF8F73', water: '#0A1A22', land: '#1E272D', onGreat: '#B4F5CB', onFine: '#FFE9A8', onNo: '#FFCFC6',
};
const base = {
  radius: 24, pill: 99,
  font: { head: 'Outfit_600SemiBold', body: 'Figtree_500Medium', medium: 'Figtree_600SemiBold', bold: 'Figtree_700Bold' },
  headTracking: -0.6,
  /** Inks for the illustrations. */
  art: { sky: ['#D9EFFA', '#FFE6D3', '#E6F5CF', '#F6E3EE'], far: '#A5CEDD', mid: '#4FA38F', near: '#1D4252', hot: '#FF7F5E', light: '#FFFDF7', dark: INK, sun: '#FFCB57' },
};
export type Theme = typeof base & { dark: boolean; c: Colors; shadow: object; /** High contrast. */ sharp: boolean; /** An outline for controls that only their fill sets apart. Nothing, except in high contrast. */ edge?: { borderWidth: number; borderColor: string }; /** Lines on the maps: between areas, and along the water. */ map: { edge: string; coast: string } };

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
const made: Record<string, Theme> = {};
/** Made once for each way the app can look, so a theme is the same object every time. */
export function themeFor(dark_: boolean, sharp: boolean, bold: boolean): Theme {
  const c = sharp ? (dark_ ? sharpDark : sharpLight) : dark_ ? dark : light;
  return (made[`${dark_}${sharp}${bold}`] ??= {
    ...base, dark: dark_, sharp, c, shadow: { boxShadow: dark_ ? '0 8px 28px rgba(0,0,0,0.4)' : '0 8px 28px rgba(15,23,32,0.09)' }, edge: sharp ? { borderWidth: 1.5, borderColor: c.line } : undefined,
    font: bold ? { ...base.font, body: base.font.medium, medium: base.font.bold } : base.font,
    map: sharp ? (dark_ ? { edge: '#8797A1', coast: '#C2CDD3' } : { edge: '#6F7C85', coast: '#3D4A53' }) : dark_ ? { edge: '#46565F', coast: '#5D717B' } : { edge: '#C3D0CF', coast: '#93A8AB' },
  });
}
export function useTheme(): Theme {
  const phone = useColorScheme(), pin = usePinnedScheme(), mine = useLook((s) => s.scheme), bold = useLook((s) => s.bold), sharp = useContrast();
  return themeFor((mine !== 'phone' ? mine : pin === 'dark' || pin === 'light' ? pin : phone) === 'dark', sharp, bold);
}
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 26, xxl: 40 };
/** Room for the floating tab bar. */
export const TAB_SPACE = 92;
export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, wide: width >= 960, tablet: width >= 700, gutter: width >= 700 ? 32 : width < 350 ? 16 : 20 };
}
