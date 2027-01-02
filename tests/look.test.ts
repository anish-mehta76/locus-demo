import { describe, expect, it, vi } from 'vitest';
vi.mock('react-native', () => ({ Platform: { OS: 'web' }, AccessibilityInfo: {}, Appearance: {}, useWindowDimensions: () => ({}), useColorScheme: () => 'light' }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
import { grow } from '@/ui/look';
import { themeFor } from '@/ui/theme';

const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pairs = (dark: boolean, sharp: boolean) => { const { c } = themeFor(dark, sharp, false); return { text: [[c.ink, c.bg], [c.ink, c.surface], [c.muted, c.bg], [c.muted, c.surface], [c.onAccent, c.accent], [c.ink, c.accentSoft], [c.onAction, c.action], [c.onGreat, c.great], [c.onFine, c.fine], [c.onNo, c.no], ...c.levels.map((l, i) => [c.onLevels[i], l])], lines: [[c.line, c.bg], [c.line, c.surface], [c.levels[3], c.track], [c.route, c.land]] }; };

describe('how the app looks', () => {
  it.each([[false], [true]])('high contrast text reaches 7 to 1, or 4.5 on a level, and outlines reach 3 (dark: %s)', (dark) => {
    const { text, lines } = pairs(dark, true);
    for (const [i, [a, b]] of text.entries()) expect(ratio(a, b), `${a} on ${b}`).toBeGreaterThanOrEqual(i < 10 ? 7 : 4.5);
    for (const [a, b] of lines) expect(ratio(a, b), `${a} on ${b}`).toBeGreaterThanOrEqual(3);
  });
  it.each([[false], [true]])('everyday text reaches 4.5 to 1 (dark: %s)', (dark) => { for (const [a, b] of pairs(dark, false).text) expect(ratio(a, b), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5); });
  it('gives back the same theme for the same choices', () => { expect(themeFor(true, true, true)).toBe(themeFor(true, true, true)); expect(themeFor(true, true, true)).not.toBe(themeFor(true, true, false)); });
  it('stops adding to text that the phone already makes big', () => { expect(grow('larger', 1)).toBe(1.3); expect(grow('larger', 1.8)).toBeCloseTo(1.11); expect(grow('larger', 3)).toBe(1); expect(grow('usual', 1)).toBe(1); });
});
