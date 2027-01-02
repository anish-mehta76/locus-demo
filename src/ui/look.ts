import { useEffect, useState } from 'react';
import { AccessibilityInfo, Appearance, Platform, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { storage } from '@/store/storage';

/** How much bigger than usual the app's own text is. This is on top of the phone's text size. */
export const TEXT = { usual: 1, large: 1.15, larger: 1.3 } as const;
/** Together with the phone's setting, text stops growing here, unless the phone alone asks for more. */
const MOST = 2;
export type Look = {
  scheme: 'phone' | 'light' | 'dark'; text: keyof typeof TEXT; bold: boolean;
  /** Left unset, these follow the phone. */
  contrast?: boolean; still?: boolean;
};
export const PLAIN: Look = { scheme: 'phone', text: 'usual', bold: false, contrast: undefined, still: undefined };
/** How the app looks on this device. It's kept apart from your places, so signing out or starting over doesn't change it. */
export const useLook = create<Look>()(persist((): Look => PLAIN, { name: 'locus-look', storage: createJSONStorage(() => storage) }));

/** Whether the phone asks for more contrast: Increase Contrast on iPhone, high contrast text on Android, and the same setting in a browser. */
let asked = false;
const heard = new Set<(on: boolean) => void>(), hear = (on: boolean) => { asked = on; heard.forEach((f) => f(on)); };
if (Platform.OS === 'web') {
  const q = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-contrast: more)') : undefined;
  if (q) { asked = q.matches; q.addEventListener?.('change', (e) => hear(e.matches)); }
} else if (Platform.OS === 'ios') {
  AccessibilityInfo.isDarkerSystemColorsEnabled().then(hear, () => {});
  AccessibilityInfo.addEventListener('darkerSystemColorsChanged', hear);
} else {
  AccessibilityInfo.isHighTextContrastEnabled().then(hear, () => {});
  AccessibilityInfo.addEventListener('highTextContrastChanged', hear);
}
export function useContrast() {
  const mine = useLook((s) => s.contrast), [phone, setPhone] = useState(asked);
  useEffect(() => { setPhone(asked); heard.add(setPhone); return () => { heard.delete(setPhone); }; }, []);
  return mine ?? phone;
}
/** Whether to hold things still. Every screen asks this, never Reanimated, which only knows the phone's setting. */
export function useStill() {
  const phone = useReducedMotion(), mine = useLook((s) => s.still);
  return mine ?? phone;
}
export const grow = (text: Look['text'], phone: number) => Math.min(TEXT[text], Math.max(1, MOST / phone));
/** What the app multiplies its own text by. The phone's setting is applied after, by the phone. */
export function useTextSize() { const { fontScale } = useWindowDimensions(); return grow(useLook((s) => s.text), fontScale); }
/** How big text ends up, all in all. For deciding when a row has to wrap. */
export function useFontScale() { const { fontScale } = useWindowDimensions(); return fontScale * grow(useLook((s) => s.text), fontScale); }

/** The parts the system draws, like the keyboard, alerts and scroll bars, go light or dark with the app. */
export function useSystemLook() {
  const scheme = useLook((s) => s.scheme);
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.style.colorScheme = scheme === 'phone' ? 'light dark' : scheme;
    else Appearance.setColorScheme(scheme === 'phone' ? 'unspecified' : scheme);
  }, [scheme]);
}
