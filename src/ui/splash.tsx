import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { BRAND } from '@/config/brand';
import logo from './logo.json';

/** The same in light and dark, and the same size as assets/images/splash.png and the website's first paint (scripts/make-preview.mjs), so one hands over to the next unseen. */
const LIME = '#CDF24E', INK = '#0F1720', WIDTH = 168, [, , W, H] = logo.box.split(' ').map(Number), [x, y, r] = logo.dot;
/** Shorter than this and the logo is a flicker. */
const LEAST = 500;
const fill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };

/** The logo and nothing else, over everything until the app is ready, then it fades away. */
export function Splash({ done }: { done: boolean }) {
  const [since] = useState(() => Date.now()), [gone, setGone] = useState(false), see = useSharedValue(1), style = useAnimatedStyle(() => ({ opacity: see.value }));
  useEffect(() => {
    if (!done) return;
    const wait = Math.max(0, LEAST - (Date.now() - since));
    const fade = setTimeout(() => { see.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.quad) }); }, wait), end = setTimeout(() => setGone(true), wait + 280);
    return () => { clearTimeout(fade); clearTimeout(end); };
  }, [done, since, see]);
  if (gone) return null;
  return (
    <Animated.View pointerEvents={done ? 'none' : 'auto'} style={[fill, { zIndex: 100, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View accessible accessibilityRole="image" accessibilityLabel={BRAND.name}>
        <Svg width={WIDTH} height={(WIDTH * H) / W} viewBox={logo.box}>
          <Path d={logo.mark} fill="none" stroke={INK} strokeWidth={logo.width} strokeLinecap="round" /><Circle cx={x} cy={y} r={r} fill="#FF5A36" /><Path d={logo.word} fill={INK} />
        </Svg>
      </View>
    </Animated.View>
  );
}
