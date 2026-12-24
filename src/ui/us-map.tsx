import { geoAlbersUsa, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { memo, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import statesJson from '@/data/states.json';
import { CITIES, isUS } from '@/data';
import { STATE_NAMES } from '@/data/state-names';
import { svgPress } from './svg-press';
import { useTheme } from './theme';

type Feature = GeoPermissibleObjects & { properties: { name: string } };
const features = (statesJson as unknown as { features: Feature[] }).features;
const codeOf = Object.fromEntries(Object.entries(STATE_NAMES).map(([c, n]) => [n, c]));
const W = 960, H = 590, proj = geoAlbersUsa().scale(1240).translate([W / 2, H / 2]);
const path = geoPath(proj).digits(1);
const shapes = features.map((f) => ({ code: codeOf[f.properties.name], name: f.properties.name, d: path(f) ?? '' })).filter((s) => s.code && s.d);
const dots = CITIES.filter(isUS).flatMap((c) => { const p = proj([c.lng, c.lat]); return p ? [{ id: c.id, x: p[0], y: p[1], r: c.population > 1e6 ? 6 : c.population > 3e5 ? 4.4 : 2.8 }] : []; });

/** Every city in the app, on one map. Tap a state to see what's in it. */
export const USMap = memo(function USMap({ state, onState, been = [] }: { state?: string; onState: (code: string) => void; been?: string[] }) {
  const t = useTheme(), [w, setW] = useState(0);
  const cities = useMemo(() => <>{dots.map((d) => <Circle key={d.id} cx={d.x} cy={d.y} r={d.r} fill={t.c.ink} fillOpacity={0.55} pointerEvents="none" />)}</>, [t]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityLabel="Map of the United States. Pick a state in the list below to use a keyboard." style={{ width: '100%', aspectRatio: W / H }}>
      {w > 0 && <Svg width={w} height={(w * H) / W} viewBox={`0 0 ${W} ${H}`}>
        {shapes.map((s) => <Path key={s.code} d={s.d} {...svgPress(() => onState(s.code))} fill={state === s.code ? t.c.accent : been.includes(s.code) ? t.c.levels[1] : t.c.surface} stroke={t.dark ? t.c.bg : '#C6D1D1'} strokeWidth={state === s.code ? 0 : 1.6} strokeLinejoin="round" />)}
        {shapes.filter((s) => s.code === state).map((s) => <Path key="on" d={s.d} fill="none" stroke={t.c.ink} strokeWidth={3} strokeLinejoin="round" pointerEvents="none" />)}
        {cities}
      </Svg>}
    </View>
  );
});
