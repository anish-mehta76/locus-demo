import { useEffect } from 'react';
import { Modal, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import type { statusFor } from '@/logic/status';
import type { Hood, Place } from '@/types';
import { Bar, Button, Col, Muted, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';
import { useStore } from '@/store';
import { StatusBadge } from './shared';

type S = ReturnType<typeof statusFor>;
export type Win = { place: Place; hood: Hood; before: S; after: S };
/** A passport stamp for every check-in; a badge as well when it tips you into the next level. */
export function Celebrate({ win, onClose }: { win: Win | null; onClose: () => void }) {
  return <Modal visible={!!win} transparent animationType="fade" onRequestClose={onClose}>{win && <Inner win={win} onClose={onClose} />}</Modal>;
}
function Inner({ win: { place, hood, before, after }, onClose }: { win: Win; onClose: () => void }) {
  const t = useTheme(), still = useReducedMotion(), up = after.level > before.level, homeHood = useStore((s) => s.homeHood);
  const k = useSharedValue(still ? 1 : 0), b = useSharedValue(still ? 1 : 0);
  useEffect(() => { if (still) return; k.value = withDelay(120, withSpring(1, MOTION.stamp)); b.value = withDelay(620, withSpring(1, MOTION.stamp)); }, [still, k, b]);
  const stamp = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 3), transform: [{ rotate: '-9deg' }, { scale: 2.1 - 1.1 * k.value }] }));
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: b.value }] }));
  const fill = useSharedValue(0);
  useEffect(() => { fill.value = still ? 1 : withDelay(500, withTiming(1, { duration: MOTION.slow * 2, easing: MOTION.out })); }, [fill, still]);
  const flood = useAnimatedStyle(() => ({ transform: [{ scale: fill.value }] }));
  const date = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden' }}>
      {up && <Animated.View style={[{ position: 'absolute', width: 1600, height: 1600, borderRadius: 800, backgroundColor: t.c.accentSoft }, flood]} />}
      <Col gap={24} style={{ alignItems: 'center', width: '100%', maxWidth: 420 }}>
        <Animated.View style={[{ borderWidth: 4, borderColor: t.c.accent, borderRadius: t.radius, padding: 5 }, stamp]}>
          <View style={{ borderWidth: 1.5, borderColor: t.c.accent, borderRadius: Math.max(0, t.radius - 4), paddingHorizontal: 26, paddingVertical: 16, alignItems: 'center' }}><T v="title" center color={t.c.accent}>{place.name}</T><T bold center color={t.c.accent}>{hood.name}, {date}</T></View>
        </Animated.View>
        {up && <Animated.View style={badge}><StatusBadge level={after.level} size={130} /></Animated.View>}
        <Animated.View entering={still ? undefined : FadeIn.delay(300)} style={{ alignSelf: 'stretch', gap: 10 }}>
          <T v="heading" center>{up ? `You’re ${/^[EI]/.test(after.label) ? 'an' : 'a'} ${after.label} in ${hood.name}` : `${after.visited} of ${after.total} in ${hood.name}`}</T>
          {up && after.level === 3 && hood.id !== homeHood && <T center>You count as a Local here now. Your ratings will too.</T>}
          <Bar value={after.share} /><Muted center>{after.next ? `${after.need} more to reach ${after.next}` : 'Nothing above this. Enjoy it.'}</Muted>
        </Animated.View>
        <Button title="Rate it" onPress={onClose} style={{ alignSelf: 'stretch' }} />
      </Col>
    </View>
  );
}
