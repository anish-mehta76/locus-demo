import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND } from '@/config/brand';
import { city, loadCity, loadMoved, place } from '@/data';
import { Loading } from '@/features/shared';
import { OfflineNotice } from '@/features/offline';
import { citiesInUse, stampUndated, useStore } from '@/store';
import { carryOver, savedPlaces } from '@/store/carry-over';
import { Compass, House, Route, User, Users } from '@/ui/icons';
import { IN_APP, Press, Row, T } from '@/ui/kit';
import { useFull } from '@/ui/full-screen';
import { useLayout, useTheme } from '@/ui/theme';

const TABS = [
  { href: '/home', title: 'Home', Icon: House }, { href: '/explore', title: 'Explore', Icon: Compass }, { href: '/plan', title: 'Plan', Icon: Route },
  { href: '/friends', title: 'Friends', Icon: Users }, { href: '/profile', title: 'You', Icon: User },
] as const;
function Nav() {
  const t = useTheme(), path = usePathname(), { wide } = useLayout(), inset = useSafeAreaInsets();
  const incoming = useStore((s) => s.incoming.length);
  const items = TABS.map(({ href, title, Icon }) => {
    const on = path === href;
    return (
      <Press key={href} role="tab" label={title === 'Friends' && incoming ? `Friends, ${incoming} waiting` : title} selected={on} onPress={() => router.replace(href)} style={wide ? { paddingHorizontal: 16, minHeight: 50, borderRadius: t.pill, backgroundColor: on ? t.c.accent : 'transparent' } : { flex: 1, minHeight: 58, alignItems: 'center' }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 12 : 1 }}>
          <View style={wide ? undefined : { width: 46, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : 'transparent' }}><Icon size={21} color={on ? t.c.onAccent : t.c.ink} strokeWidth={2.2} />{title === 'Friends' && !!incoming && <View style={{ position: 'absolute', top: wide ? -3 : 2, right: wide ? -4 : 8, width: 10, height: 10, borderRadius: 5, backgroundColor: t.c.route, borderWidth: 2, borderColor: t.c.card }} />}</View>
          <T v="small" bold style={wide ? { fontSize: 16 } : { fontSize: 12, lineHeight: 15 }} color={on ? (wide ? t.c.onAccent : t.c.ink) : wide ? t.c.ink : t.c.muted}>{title}</T>
        </View>
      </Press>
    );
  });
  if (wide) return <View accessibilityRole="tablist" style={{ width: 224, padding: 20, paddingTop: 30, gap: 6, backgroundColor: t.c.bg }}><T v="title" style={{ marginBottom: 20, marginLeft: 14, fontSize: 27 }}>{BRAND.name}</T>{items}</View>;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(12, inset.bottom), alignItems: 'center', pointerEvents: 'box-none' }}>
      <View accessibilityRole="tablist" style={[{ width: '92%', maxWidth: 440, backgroundColor: t.c.card, borderRadius: 34, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: t.c.line }, t.shadow]}><Row gap={0}>{items}</Row></View>
    </View>
  );
}
/** Reads saved data, then loads the cities it mentions, so every screen can count on them. */
function useBoot() {
  const [state, setState] = useState<'wait' | 'ready' | 'failed'>('wait');
  const run = useCallback(() => {
    setState('wait');
    const go = () => {
      const d = useStore.getState(), saved = d.onboarded || d.trips.length > 0; // someone can plan a day before setting up
      Promise.all((saved ? citiesInUse(d) : []).map(loadCity)).then(async () => {
        // The map has been updated since: follow places to their new ids, and drop the ones that closed.
        const stale = saved && (savedPlaces(d).some((i) => !place(i)) || city(d.homeHood.split(':')[0]).id !== d.homeHood.split(':')[0]);
        if (stale) d.set(carryOver(d, await loadMoved(), (id) => city(id).id, place));
        if (saved) stampUndated();
        setState('ready');
      }).catch(() => setState('failed'));
    };
    if (useStore.persist.hasHydrated()) go(); else return useStore.persist.onFinishHydration(go);
  }, []);
  useEffect(run, [run]);
  return { state, run };
}
export default function Layout() {
  const [fonts, error] = useFonts({ Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Outfit_600SemiBold });
  const t = useTheme(), { wide } = useLayout(), path = usePathname(), boot = useBoot(), full = useFull((s) => s.on), inApp = IN_APP.test(path);
  if (!fonts && !error) return <View style={{ flex: 1, backgroundColor: t.c.bg }} />;
  if (boot.state !== 'ready') return <View style={{ flex: 1, backgroundColor: t.c.bg, justifyContent: 'center' }}><Loading name="your places" failed={boot.state === 'failed'} retry={boot.run} /></View>;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.c.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <OfflineNotice />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide && inApp && !full && <Nav />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.c.bg }, animation: 'default' }}>
            {TABS.map((x) => <Stack.Screen key={x.href} name={x.href.slice(1)} options={{ animation: 'none' }} />)}
          </Stack>
        </View>
        {!wide && inApp && !full && <Nav />}
      </View>
    </GestureHandlerRootView>
  );
}
