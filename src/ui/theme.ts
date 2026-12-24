import { useEffect, useState } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';
import { useStore, type Direction } from '@/store';

type Colors = {
  bg: string; surface: string; ink: string; muted: string; line: string; accent: string; onAccent: string; accentSoft: string; good: string; water: string;
  /** Novice to Legend. */
  levels: [string, string, string, string, string]; onLevels: [string, string, string, string, string];
};
export type Theme = {
  dark: boolean; c: Colors; radius: number; pill: number; border: number;
  font: { head: string; body: string; medium: string; bold: string }; headScale: number; headTracking: number;
  /** Fixed poster inks for the illustrations. */
  art: { sky: string[]; far: string; mid: string; near: string; hot: string; light: string; dark: string; sun: string };
};
const DIRECTIONS: Record<Direction, { name: string; line: string; light: Colors; dark: Colors } & Omit<Theme, 'dark' | 'c'>> = {
  // Direction A: street and station signs. White, black, one hot vermilion, tight condensed lettering.
  sign: {
    name: 'Street sign', line: 'White, black and vermilion. Condensed lettering off a station wall.',
    radius: 6, pill: 6, border: 2, headScale: 1.16, headTracking: 0,
    font: { head: 'BarlowCondensed_700Bold', body: 'Barlow_500Medium', medium: 'Barlow_600SemiBold', bold: 'Barlow_700Bold' },
    light: { bg: '#FFFFFF', surface: '#F2F1ED', ink: '#17181A', muted: '#5E6166', line: '#DBD9D2', accent: '#D8340F', onAccent: '#FFFFFF', accentSoft: '#FBE3DB', good: '#1C7A4C', water: '#CFE3E6',
      levels: ['#E4E2DB', '#F3C9A5', '#F0A04B', '#D8340F', '#17181A'], onLevels: ['#17181A', '#17181A', '#17181A', '#FFFFFF', '#FFFFFF'] },
    dark: { bg: '#141516', surface: '#212325', ink: '#F4F2EC', muted: '#A7A9AC', line: '#383A3D', accent: '#FF6A42', onAccent: '#17181A', accentSoft: '#43241A', good: '#67C795', water: '#23383C',
      levels: ['#383A3D', '#7A5033', '#C27A2F', '#FF6A42', '#F4F2EC'], onLevels: ['#F4F2EC', '#FFFFFF', '#17181A', '#17181A', '#17181A'] },
    art: { sky: ['#F6D9A8', '#BFDCDD', '#F3C2AE', '#DCE3D3'], far: '#8FB7B5', mid: '#2F6B69', near: '#1D3E40', hot: '#D8340F', light: '#FFF8EA', dark: '#17181A', sun: '#F2A73B' },
  },
  // Direction B: printed holiday postcards. Pink paper, cobalt ink, round friendly lettering.
  postcard: {
    name: 'Postcard', line: 'Pink paper, cobalt ink. Round lettering from a holiday rack.',
    radius: 20, pill: 99, border: 0, headScale: 1, headTracking: -0.5,
    font: { head: 'Gabarito_800ExtraBold', body: 'Figtree_500Medium', medium: 'Figtree_600SemiBold', bold: 'Figtree_700Bold' },
    light: { bg: '#FFF3F2', surface: '#FFFFFF', ink: '#14205C', muted: '#575F8C', line: '#F2D2D3', accent: '#2440CC', onAccent: '#FFFFFF', accentSoft: '#FAD3D8', good: '#1C7A4C', water: '#CBDDF5',
      levels: ['#F6DEDF', '#F7B3C0', '#F4B93A', '#2440CC', '#14205C'], onLevels: ['#14205C', '#14205C', '#14205C', '#FFFFFF', '#FFFFFF'] },
    dark: { bg: '#10163B', surface: '#1B2352', ink: '#FFEDEC', muted: '#AEB5DE', line: '#2D3670', accent: '#FFB3C1', onAccent: '#14205C', accentSoft: '#333C7D', good: '#7FD9A8', water: '#23367A',
      levels: ['#2D3670', '#8A5A86', '#C98F2A', '#FFB3C1', '#FFEDEC'], onLevels: ['#FFEDEC', '#FFFFFF', '#14205C', '#14205C', '#14205C'] },
    art: { sky: ['#FAC9CE', '#C9DCF7', '#FBE0A6', '#F9D5C4'], far: '#93AEEB', mid: '#2440CC', near: '#14205C', hot: '#EE5A5A', light: '#FFF6EE', dark: '#14205C', sun: '#F4B93A' },
  },
};
export const DIRECTION_INFO = (Object.keys(DIRECTIONS) as Direction[]).map((id) => ({ id, name: DIRECTIONS[id].name, line: DIRECTIONS[id].line, swatches: [DIRECTIONS[id].light.bg, DIRECTIONS[id].light.ink, DIRECTIONS[id].light.accent, DIRECTIONS[id].art.sun, DIRECTIONS[id].art.sky[1]], font: DIRECTIONS[id].font.head }));

/** An embedding page can pin light or dark with data-theme on <html>. */
function usePinnedScheme() {
  const [pin, setPin] = useState<string | undefined>();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.documentElement;
    const read = () => setPin(root.dataset.theme);
    read();
    const o = new MutationObserver(read);
    o.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return pin;
}
export function useTheme(): Theme {
  const system = useColorScheme(), pin = usePinnedScheme();
  const d = DIRECTIONS[useStore((s) => s.direction)];
  const dark = (pin === 'dark' || pin === 'light' ? pin : system) === 'dark';
  return { ...d, dark, c: dark ? d.dark : d.light };
}
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 40 };
export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, wide: width >= 960, tablet: width >= 700, gutter: width >= 700 ? 32 : width < 350 ? 14 : 18 };
}
