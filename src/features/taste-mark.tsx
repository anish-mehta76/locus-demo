import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import Svg, { Path } from 'react-native-svg';
import { TAG } from '@/config/tags';
import { TAG_ICON } from '@/features/shared';
import { discoveries, markLabel, markShape, RINGS, tally } from '@/logic/taste-mark';
import { CATEGORY_LABEL, type Category, type Place, type Taste } from '@/types';
import { Col, Muted, Press, Row, T } from '@/ui/kit';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

const TAG_OF = { food: 'eat', drinks: 'drinks', museums: 'museums', landmarks: 'sights', parks: 'outdoors', walks: 'walks', movies: 'movies', stage: 'live', shopping: 'shopping' } as const satisfies Record<Category, keyof typeof TAG_ICON>;
const BOX = '-100 -100 200 200';
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * k).toString(16).padStart(2, '0'); }).join('')}`;
/** Evenly spaced steps through a few colors. */
const ramp = (stops: string[], n: number) => Array.from({ length: n }, (_, i) => { const at = (i / (n - 1)) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(at)); return mix(stops[k], stops[k + 1], at - k); });
/** A hill of someone's own, with what it's made of around it. Tap a symbol to see what's behind it. */
export function TasteMark({ taste, been, loved, size = 300 }: { taste: Taste; been: Place[]; loved: Place[]; size?: number }) {
  const t = useTheme(), shape = useMemo(() => markShape(taste), [taste]), [picked, setPicked] = useState<Category>();
  const on = picked ?? shape.labels.find((l) => l.top)?.c;
  // The peak is always what stands out most from the page: deep in the light theme, bright in the dark one.
  const fills = useMemo(() => ramp(t.dark ? ['#18261F', '#1F5A41', '#3FAE73', '#A6D843', '#E9FA9E'] : ['#F1FAD3', '#CDF24E', '#7CCB5C', '#2F9A72', '#1D4252'], RINGS), [t.dark]);
  return (
    <Col gap={6} style={{ alignSelf: 'center', alignItems: 'center' }}>
      <View style={{ width: size, height: size }}>
        <View accessible accessibilityRole="image" accessibilityLabel={markLabel(taste)} style={{ position: 'absolute', width: size, height: size }}>
          {shape.rings.map((d, i) => <Rise key={i} i={i}><Svg width={size} height={size} viewBox={BOX}><Path d={d} fill={fills[i]} stroke={t.dark ? '#0E1318' : '#FFFFFF'} strokeOpacity={0.35} strokeWidth={0.5} /></Svg></Rise>)}
        </View>
        {shape.labels.map(({ c, x, y, score }) => {
          const tag = TAG_OF[c], Icon = TAG_ICON[tag], [bg, fg] = TAG[tag][t.dark ? 'dark' : 'light'], me = c === on, s = me ? 42 : 34;
          return (
            <View key={c} style={{ position: 'absolute', left: ((x + 100) / 200) * size - 22, top: ((y + 100) / 200) * size - 22 }}>
              <Press label={`${CATEGORY_LABEL[c]}. ${tally(c, been, loved)}`} selected={me} onPress={() => setPicked(c)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: s, height: s, borderRadius: s / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: me ? t.c.accent : bg, opacity: me || score > 35 ? 1 : 0.5 }}><Icon size={me ? 20 : 16} strokeWidth={2.2} color={me ? t.c.onAccent : fg} /></View>
              </Press>
            </View>);
        })}
      </View>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', minHeight: 44 }}>{on ? <><T bold>{CATEGORY_LABEL[on]}</T><Muted>{tally(on, been, loved)}</Muted></> : <Muted>Tap a symbol to see what’s behind it.</Muted>}</View>
    </Col>
  );
}
function Rise({ i, children }: { i: number; children: React.ReactNode }) {
  const still = useStill(), k = useSharedValue(still ? 1 : 0);
  useEffect(() => { k.value = still ? 1 : withDelay(i * 45, withTiming(1, { duration: MOTION.slow * 1.6, easing: MOTION.out })); }, [i, still, k]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 1.6), transform: [{ scale: 0.72 + 0.28 * k.value }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, style]}>{children}</Animated.View>;
}
/** What the mark is made of, in numbers that can be checked. */
export function MarkFacts({ been, loved }: { been: Place[]; loved: Place[] }) {
  const f = useMemo(() => discoveries(been, loved), [been, loved]);
  const one = (n: number, word: string, many: string) => <Col key={word} gap={0}><T v="title">{n}</T><Muted>{n === 1 ? word : many}</Muted></Col>;
  return <Col gap={10}><Row gap={28}>{one(f.places, 'place', 'places')}{one(f.hoods, 'neighborhood', 'neighborhoods')}{one(f.cities, 'city', 'cities')}</Row>{f.kind && <T>Most loved: <T bold>{f.kind.toLowerCase()}</T>.</T>}</Col>;
}
