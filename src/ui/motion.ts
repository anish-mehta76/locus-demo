import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Easing } from 'react-native-reanimated';
/** The only durations and curves in the app. */
export const MOTION = {
  quick: 160, base: 240, slow: 340,
  out: Easing.bezier(0.2, 0.8, 0.2, 1), inOut: Easing.bezier(0.6, 0, 0.3, 1),
  spring: { damping: 18, stiffness: 190, mass: 0.8 },
  stamp: { damping: 11, stiffness: 240, mass: 0.7 },
};
export const tap = () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const cheer = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
