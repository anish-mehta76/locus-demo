import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import { ChevronLeft, ChevronRight } from '@/ui/icons';
import { IconButton } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

/** A row that scrolls sideways past the edges of the page. A mouse has no way to swipe, so on a wide screen it gets arrows. */
export function Shelf({ children, gap = 12, snap, label }: { children: ReactNode; gap?: number; /** Card width plus gap, to stop neatly at each one. */ snap?: number; label: string }) {
  const { gutter, wide } = useLayout(), t = useTheme(), ref = useRef<ScrollViewInstance>(null), [at, setAt] = useState(0), [room, setRoom] = useState(0), [full, setFull] = useState(0);
  const go = (way: 1 | -1) => ref.current?.scrollTo({ x: Math.max(0, at + way * Math.max(200, room * 0.7)), animated: true }), left = at > 4, right = full - room - at > 4;
  const arrow = (way: 1 | -1) => <View style={[{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', pointerEvents: 'box-none' }, way < 0 ? { left: -gutter + 6 } : { right: -gutter + 6 }]}><View style={[{ borderRadius: 24 }, t.shadow]}><IconButton icon={way < 0 ? ChevronLeft : ChevronRight} label={`${label}: ${way < 0 ? 'back' : 'more'}`} size={44} fill={t.dark ? t.c.line : t.c.card} onPress={() => go(way)} /></View></View>;
  return (
    <View>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} decelerationRate={snap ? 'fast' : undefined} snapToInterval={snap} snapToAlignment="start" scrollEventThrottle={64} keyboardShouldPersistTaps="handled"
        onScroll={wide ? (e) => setAt(e.nativeEvent.contentOffset.x) : undefined} onLayout={(e) => setRoom(e.nativeEvent.layout.width)} onContentSizeChange={(w) => setFull(w)}
        style={{ marginHorizontal: -gutter, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: gutter, gap }}>{children}</ScrollView>
      {wide && left && arrow(-1)}{wide && right && arrow(1)}
    </View>
  );
}
