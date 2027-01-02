import { useEffect } from 'react';
import { Image, Linking, Text, View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { usePhoto, type Photo } from '@/data/photos';
import type { Place } from '@/types';
import { Art } from '@/ui/art';
import { MOTION } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

/** The illustration straight away, then a real photo over it where there's one we're allowed to use. Large ones always carry their credit. */
export function PlacePhoto({ place, height, radius = 0, credit }: { place: Place; height: number | '100%'; radius?: number; /** Off only for small thumbnails that lead to a larger, credited one. */ credit?: boolean }) {
  const photo = usePhoto(place), named = credit ?? (height === '100%' || height >= 120);
  return (
    <View style={{ height: height as DimensionValue, width: '100%', borderRadius: radius, overflow: 'hidden' }}>
      <Art category={place.category} kind={place.kind} seed={place.id} height={height} />
      {photo && <Fade key={photo.url} photo={photo} name={place.name} credit={named} />}
    </View>
  );
}
function Fade({ photo, name, credit }: { photo: Photo; name: string; credit: boolean }) {
  const still = useStill(), k = useSharedValue(0), shown = useAnimatedStyle(() => ({ opacity: k.value }));
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, shown]}>
      <Image source={{ uri: photo.url }} accessibilityLabel={`Photo of ${name}`} resizeMode="cover" onLoad={() => { k.value = still ? 1 : withTiming(1, { duration: MOTION.slow, easing: MOTION.out }); }} style={{ width: '100%', height: '100%' }} />
      {credit && <Credit photo={photo} />}
    </Animated.View>
  );
}
/** Who took it and on what terms, each linked. The licenses ask for this wherever the photo is shown. */
export function Credit({ photo }: { photo: Photo }) {
  const t = useTheme(), base = { fontFamily: t.font.medium, fontSize: 11, lineHeight: 15, color: '#FFFFFF' }, go = (url: string) => () => { Linking.openURL(url).catch(() => {}); };
  return (
    <View style={{ position: 'absolute', left: 10, bottom: 10, maxWidth: '78%', backgroundColor: 'rgba(8,12,16,0.72)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
      <Text numberOfLines={2} style={base}>
        <Text accessibilityRole="link" accessibilityLabel={`Photo by ${photo.author}, on Wikimedia Commons`} onPress={go(photo.page)} style={[base, { textDecorationLine: 'underline' }]}>{photo.author}</Text>
        {', '}
        {photo.licenseUrl ? <Text accessibilityRole="link" accessibilityLabel={`License: ${photo.license}`} onPress={go(photo.licenseUrl)} style={[base, { textDecorationLine: 'underline' }]}>{photo.license}</Text> : photo.license}
        {', Wikimedia Commons'}
      </Text>
    </View>
  );
}
/** For a picture that opens and closes: the height glides rather than jumps. */
export function Growing({ height, children }: { height: number; children: React.ReactNode }) {
  const still = useStill(), h = useSharedValue(height), style = useAnimatedStyle(() => ({ height: h.value }));
  useEffect(() => { h.value = still ? height : withTiming(height, { duration: MOTION.slow, easing: MOTION.inOut }); }, [height, still, h]);
  return <Animated.View style={[{ overflow: 'hidden' }, style]}>{children}</Animated.View>;
}
