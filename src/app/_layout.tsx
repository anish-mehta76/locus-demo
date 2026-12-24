import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Gabarito_800ExtraBold } from '@expo-google-fonts/gabarito/800ExtraBold';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Compass, House, Route, User, Users } from '@/ui/icons';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND } from '@/config/brand';
import { useStore } from '@/store';
import { Press, Row, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const TABS = [
  { href: '/home', title: 'Home', Icon: House }, { href: '/explore', title: 'Explore', Icon: Compass }, { href: '/plan', title: 'Plan', Icon: Route },
  { href: '/friends', title: 'Friends', Icon: Users }, { href: '/profile', title: 'Profile', Icon: User },
] as const;
function Nav() {
  const t = useTheme(), path = usePathname(), { wide } = useLayout(), inset = useSafeAreaInsets();
  const incoming = useStore((s) => s.incoming.length);
  const items = TABS.map(({ href, title, Icon }) => {
    const on = path === href;
    return (
      <Press key={href} role="tab" label={title} selected={on} onPress={() => router.replace(href)} style={wide ? { paddingHorizontal: 14, borderRadius: t.pill, backgroundColor: on ? t.c.ink : 'transparent' } : { flex: 1, minHeight: 54, alignItems: 'center' }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 12 : 2 }}>
          <Icon size={22} color={on ? (wide ? t.c.bg : t.c.accent) : t.c.ink} strokeWidth={on ? 2.6 : 2} />
          <T v="small" bold style={wide ? { fontSize: 16 } : { fontSize: 12, lineHeight: 15 }} color={on ? (wide ? t.c.bg : t.c.accent) : t.c.ink}>{title}{title === 'Friends' && incoming ? ` (${incoming})` : ''}</T>
        </View>
      </Press>
    );
  });
  if (wide) return <View accessibilityRole="tablist" style={{ width: 220, padding: 20, paddingTop: 28, gap: 6, borderRightWidth: 1, borderColor: t.c.line, backgroundColor: t.c.bg }}><T v="title" style={{ marginBottom: 18, marginLeft: 12 }}>{BRAND.name}</T>{items}</View>;
  return <View style={{ backgroundColor: t.c.bg, borderTopWidth: 1, borderColor: t.c.line, paddingBottom: inset.bottom }}><Row gap={0}>{items}</Row></View>;
}
export default function Layout() {
  const [ready, error] = useFonts({ Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold, BarlowCondensed_700Bold, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Gabarito_800ExtraBold });
  const t = useTheme(), { wide } = useLayout(), path = usePathname();
  const inApp = /^\/(home|explore|plan|friends|profile|city|hood|place|friend|trip)(\/|$)/.test(path);
  if (!ready && !error) return <View style={{ flex: 1, backgroundColor: t.c.bg }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.c.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide && inApp && <Nav />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.c.bg }, animation: 'default' }}>
            {TABS.map((x) => <Stack.Screen key={x.href} name={x.href.slice(1)} options={{ animation: 'none' }} />)}
          </Stack>
        </View>
        {!wide && inApp && <Nav />}
      </View>
    </GestureHandlerRootView>
  );
}
