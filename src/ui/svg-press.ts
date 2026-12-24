import { Platform } from 'react-native';

type PressProps = { onPress?: () => void };
/**
 * Makes an SVG shape tappable. On the web, react-native-svg's onPress also puts native-only touch handlers on the
 * element, which React warns about, so there we pass the click straight through. onPress has to be null, not
 * undefined, or the library overwrites onClick.
 */
export const svgPress = (fn?: () => void): PressProps =>
  Platform.OS === 'web' ? ({ onPress: null, onClick: fn } as unknown as PressProps) : { onPress: fn };
