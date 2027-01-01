import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Easing } from 'react-native-reanimated';
import { play } from './sound';
/** The only durations and curves in the app. */
export const MOTION = {
  quick: 160, base: 240, slow: 340,
  /** From the map of the country to a blank page. */ glide: 700, /** From one step of a plan to the next. */ shift: 460,
  out: Easing.bezier(0.2, 0.8, 0.2, 1), inOut: Easing.bezier(0.6, 0, 0.3, 1),
  spring: { damping: 18, stiffness: 190, mass: 0.8 },
  stamp: { damping: 11, stiffness: 240, mass: 0.7 },
};
export const tap = () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const cheer = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };

/** What each part of a swipe feels like. Android browsers can vibrate; iPhone browsers don't allow it, so there it's sound only. */
const FEEL = {
  tick: { web: 8, ios: () => Haptics.selectionAsync() },
  like: { web: [14, 40, 22], ios: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
  dislike: { web: 34, ios: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy) },
  unseen: { web: 14, ios: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light) },
  undo: { web: 10, ios: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft) },
  done: { web: [16, 50, 16, 50, 40], ios: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
};
/** Vibration and sound together. The sound can be switched off; the phone's own settings govern the vibration. */
export function feel(name: keyof typeof FEEL, sound: boolean) {
  if (Platform.OS === 'web') { try { navigator.vibrate?.(FEEL[name].web); } catch { /* not allowed here */ } } else FEEL[name].ios().catch(() => {});
  if (sound) play(name);
}
