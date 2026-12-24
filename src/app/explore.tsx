import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { city, hood, hoodsOf, placeSource } from '@/data';
import { PlaceRow } from '@/features/shared';
import { viewScore } from '@/logic/ratings';
import { useStore, useWorld, cityHoodIds } from '@/store';
import { Art } from '@/ui/art';
import { Input, Muted, Page, Press, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const COVER = { queens: ['parks', 'q'], chicago: ['landmarks', 'chi-1'], shanghai: ['food', 'sh'] } as const;
export default function Explore() {
  const t = useTheme(), { tablet } = useLayout(), [q, setQ] = useState(''), world = useWorld(), v = useStore((s) => s.view);
  const k = q.trim().toLowerCase();
  const cities = placeSource.cities.filter((c) => !k || c.name.toLowerCase().includes(k));
  const hoods = k ? placeSource.hoods.filter((h) => h.name.toLowerCase().includes(k)) : [];
  const places = k ? placeSource.cities.flatMap((c) => placeSource.inHoods(cityHoodIds(c.id))).filter((p) => `${p.name} ${p.kind}`.toLowerCase().includes(k)).slice(0, 12) : [];
  return (
    <Page max={920}>
      <T v="title">Where to?</T>
      <Input label="Search a city or place" placeholder="City, neighborhood or place" value={q} onChangeText={setQ} autoCorrect={false} />
      {!!cities.length && <View style={{ flexDirection: tablet ? 'row' : 'column', gap: 16 }}>{cities.map((c) => (
        <Press key={c.id} label={`Open ${c.name}`} onPress={() => router.push({ pathname: '/city/[id]', params: { id: c.id } })} style={{ flex: tablet ? 1 : undefined, borderRadius: t.radius, overflow: 'hidden' }}>
          <View style={{ height: tablet ? 200 : 150 }}><Art category={COVER[c.id as 'queens'][0]} kind={c.id === 'shanghai' ? 'dumplings' : undefined} seed={COVER[c.id as 'queens'][1]} height="100%" /></View>
          <View style={{ paddingVertical: 10 }}><T v="heading">{c.name}</T><Muted>{hoodsOf(c.id).map((h) => h.name).join(', ')}</Muted></View>
        </Press>))}</View>}
      {!!hoods.length && <Section title="Neighborhoods">{hoods.map((h) => <Press key={h.id} label={h.name} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })}><T v="item">{h.name}</T><Muted>{city(h.cityId).name}. {hood(h.id).line}</Muted></Press>)}</Section>}
      {!!places.length && <Section title="Places"><View>{places.map((p) => <PlaceRow key={p.id} place={p} score={viewScore(world, p, v)} />)}</View></Section>}
      {!!k && !cities.length && !hoods.length && !places.length && <T>No “{q}” yet. This demo covers Queens, Chicago and Shanghai.</T>}
    </Page>
  );
}
