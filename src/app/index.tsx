import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { Avatar } from '@/features/shared';
import { useStore } from '@/store';
import { Art } from '@/ui/art';
import { Button, Col, Muted, Page, Press, Row, Score, T } from '@/ui/kit';
import { DIRECTION_INFO, useLayout, useTheme } from '@/ui/theme';

export default function Landing() {
  const t = useTheme(), { tablet, width } = useLayout(), onboarded = useStore((s) => s.onboarded);
  const [leaving, setLeaving] = useState(false);
  const loadDemo = useStore((s) => s.loadDemoAccount);
  if (onboarded && !leaving) return <Redirect href="/home" />;
  const art = <View style={{ height: tablet ? 420 : 250, width: '100%' }}><Art category="food" kind="pizza" seed="landing-2" height="100%" /></View>;
  return (
    <Page max={1040} top={tablet ? undefined : art}>
      <View style={{ flexDirection: tablet ? 'row' : 'column', gap: tablet ? 48 : 20, alignItems: tablet ? 'center' : undefined, paddingTop: tablet ? 24 : 4 }}>
        <Col gap={16} style={{ flex: tablet ? 1 : undefined }}>
          <T v="heading" color={t.c.accent}>{BRAND.name}</T>
          <T v="hero" style={tablet ? { fontSize: 62, lineHeight: 62 } : width < 360 ? { fontSize: 42, lineHeight: 42 } : undefined}>One day in town? Eat where the locals eat.</T>
          <T>Tell us what you love at home. We’ll turn it into one good day somewhere else, using ratings from people who live there.</T>
          <Button title="Make my first day" onPress={() => router.push('/onboarding')} />
          <Button kind="quiet" title="Look around as Sam (demo)" onPress={() => { setLeaving(true); loadDemo(); router.replace('/home'); }} />
        </Col>
        {tablet && <View style={{ flex: 1, borderRadius: t.radius, overflow: 'hidden' }}>{art}</View>}
      </View>
      <Row gap={14}><Avatar id="u-bob" size={52} /><View style={{ flex: 1 }}><T v="item">Bob eats. Trust Bob.</T><Muted>Pick a friend whose taste you’d follow anywhere, just for food.</Muted></View><Score score={9.4} /></Row>
      <DirectionPicker />
      <Muted>All places, people, ratings and tips in this build are made up for the demo.</Muted>
      <Row gap={20}><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /></Row>
    </Page>
  );
}
export function DirectionPicker() {
  const t = useTheme(), d = useStore((s) => s.direction), set = useStore((s) => s.set), { tablet } = useLayout();
  return (
    <Col>
      <T v="heading">Pick a look</T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: tablet ? 'row' : 'column', gap: 12 }}>
        {DIRECTION_INFO.map((x) => (
          <Press key={x.id} role="radio" selected={d === x.id} label={x.name} onPress={() => set({ direction: x.id })} style={{ flex: tablet ? 1 : undefined, padding: 14, borderWidth: 2, borderColor: d === x.id ? t.c.accent : t.c.line, borderRadius: t.radius }}>
            <Col gap={8}><Row style={{ justifyContent: 'space-between' }}><T style={{ fontFamily: x.font, fontSize: 24, lineHeight: 28 }}>{x.name}</T><Row gap={0}>{x.swatches.map((s) => <View key={s} style={{ width: 22, height: 22, borderRadius: 11, marginLeft: -5, backgroundColor: s, borderWidth: 1.5, borderColor: t.c.ink }} />)}</Row></Row><Muted>{x.line}</Muted></Col>
          </Press>
        ))}
      </View>
    </Col>
  );
}
