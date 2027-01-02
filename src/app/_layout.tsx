import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { ReducedMotionConfig, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND } from '@/config/brand';
import { place } from '@/data';
import { onReminder, syncReminders } from '@/data/reminders';
import { leaveDraft, SaveAsk } from '@/features/draft';
import { Loading } from '@/features/shared';
import { OfflineNotice } from '@/features/offline';
import { stampUndated, useStore } from '@/store';
import { getReady } from '@/store/carry-over';
import { startSync } from '@/store/sync';
import { Compass, Newspaper, Route, User, Users } from '@/ui/icons';
import { IN_APP, Press, Row, T } from '@/ui/kit';
import { useFull } from '@/ui/full-screen';
import { useLook, useStill, useSystemLook } from '@/ui/look';
import { MOTION } from '@/ui/motion';
import { Splash } from '@/ui/splash';
import { useLayout, useTheme } from '@/ui/theme';
// These read the link that opened the website, so they have to load before the router tidies the address bar.
import '@/data/invite';
import '@/data/arrivals';
import '@/data/my-photos'; // sends photos that are still waiting
import '@/data/recovery';
import '@/data/confirm';

const TABS = [
  { href: '/feed', title: 'Feed', Icon: Newspaper }, { href: '/explore', title: 'Explore', Icon: Compass }, { href: '/plan', title: 'Plan', Icon: Route },
  { href: '/friends', title: 'Friends', Icon: Users }, { href: '/profile', title: 'You', Icon: User },
] as const;
function Nav() {
  const t = useTheme(), path = usePathname(), { wide } = useLayout(), inset = useSafeAreaInsets();
  const incoming = useStore((s) => s.incoming.length);
  const items = TABS.map(({ href, title, Icon }) => {
    const on = path === href;
    return (
      <Press key={href} role="tab" label={title === 'Friends' && incoming ? `Friends, ${incoming} waiting` : title} selected={on} onPress={() => leaveDraft(() => router.replace(href))} style={wide ? { paddingHorizontal: 16, minHeight: 50, borderRadius: t.pill, backgroundColor: on ? t.c.accent : 'transparent' } : { flex: 1, minHeight: 58, alignItems: 'center' }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 12 : 1 }}>
          <View style={wide ? undefined : { width: 46, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : 'transparent' }}><Icon size={21} color={on ? t.c.onAccent : t.c.ink} strokeWidth={2.2} />{title === 'Friends' && !!incoming && <View style={{ position: 'absolute', top: wide ? -3 : 2, right: wide ? -4 : 8, width: 10, height: 10, borderRadius: 5, backgroundColor: t.c.route, borderWidth: 2, borderColor: t.c.card }} />}</View>
          <T v="small" bold style={wide ? { fontSize: 16 } : { fontSize: 12, lineHeight: 15 }} color={on ? (wide ? t.c.onAccent : t.c.ink) : wide ? t.c.ink : t.c.muted}>{title}</T>
        </View>
      </Press>
    );
  });
  if (wide) return <View accessibilityRole="tablist" style={{ width: 224, padding: 20, paddingTop: 30, gap: 6, backgroundColor: t.c.bg }}><T v="title" style={{ marginBottom: 20, marginLeft: 14, fontSize: 27 }}>{BRAND.name}</T>{items}</View>;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(12, inset.bottom), alignItems: 'center' }}>
      <View accessibilityRole="tablist" style={[{ width: '92%', maxWidth: 440, backgroundColor: t.c.card, borderRadius: 34, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: t.c.line }, t.shadow]}><Row gap={0}>{items}</Row></View>
    </View>
  );
}
/** The tab bar slides off when something fills the screen, and back again after. It's only gone once it's out of sight. On the web, `box-none` works as a prop and not as an inline style. */
function Aside({ away, children }: { away: boolean; children: ReactNode }) {
  const [here, setHere] = useState(!away), y = useSharedValue(away ? 1 : 0);
  if (!away && !here) setHere(true);
  useEffect(() => {
    y.value = withTiming(away ? 1 : 0, { duration: MOTION.slow, easing: MOTION.inOut });
    if (!away) return;
    const id = setTimeout(() => setHere(false), MOTION.slow);
    return () => clearTimeout(id);
  }, [away, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * 130 }] }));
  return here ? <View pointerEvents={away ? 'none' : 'box-none'} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 160, overflow: 'hidden' }}><Animated.View pointerEvents="box-none" style={[{ flex: 1 }, style]}>{children}</Animated.View></View> : null;
}
/** Reads saved data, then loads the cities it mentions, so every screen can count on them. */
function useBoot() {
  const [state, setState] = useState<'wait' | 'ready' | 'failed'>('wait');
  const run = useCallback(() => {
    setState('wait');
    const go = () => {
      const d = useStore.getState(), saved = d.onboarded || d.trips.length > 0 || !!d.draft; // someone can plan a day before setting up
      (saved ? getReady(d) : Promise.resolve({})).then((fix) => { d.set(fix); if (saved) stampUndated(); setState('ready'); startSync(); }).catch(() => setState('failed'));
    };
    if (useStore.persist.hasHydrated()) go(); else return useStore.persist.onFinishHydration(go);
  }, []);
  useEffect(run, [run]);
  return { state, run };
}
export default function Layout() {
  const [fonts, error] = useFonts({ Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Outfit_600SemiBold });
  const t = useTheme(), boot = useBoot(), still = useLook((s) => s.still), [looked, setLooked] = useState(() => useLook.persist.hasHydrated());
  useSystemLook();
  useEffect(() => { if (useLook.persist.hasHydrated()) setLooked(true); return useLook.persist.onFinishHydration(() => setLooked(true)); }, []);
  const set = (fonts || !!error) && looked, ready = set && boot.state === 'ready', stuck = set && boot.state === 'failed';
  return <View style={{ flex: 1, backgroundColor: t.c.bg }}>
    <ReducedMotionConfig mode={still === undefined ? ReduceMotion.System : still ? ReduceMotion.Always : ReduceMotion.Never} />
    {ready && <App />}
    {stuck && <View style={{ flex: 1, justifyContent: 'center' }}><Loading name="your places" failed retry={boot.run} /></View>}
    {!stuck && <Splash done={ready} />}
  </View>;
}
function App() {
  const t = useTheme(), still = useStill(), { wide } = useLayout(), path = usePathname(), full = useFull((s) => s.on), inApp = IN_APP.test(path), trips = useStore((s) => s.trips);
  useEffect(() => syncReminders(trips, place), [trips]);
  useEffect(() => onReminder((id) => setTimeout(() => router.push({ pathname: '/trip/[id]', params: { id } }), 0)), []);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.c.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <OfflineNotice />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide && inApp && !full && <Nav />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.c.bg }, animation: still ? 'none' : 'default' }}>
            {TABS.map((x) => <Stack.Screen key={x.href} name={x.href.slice(1)} options={{ animation: 'none' }} />)}
          </Stack>
        </View>
        {!wide && inApp && <Aside away={full}><Nav /></Aside>}
      </View>
      <SaveAsk />
    </GestureHandlerRootView>
  );
}
