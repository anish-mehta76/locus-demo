import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
import { DEEPEST, EXTENT, KINDS, latAt, lngAt, loadTile, MOST_TILES, SHALLOWEST, tileKey, tileNow, tilesOver, type StreetKind, type Tile, type TileId } from '@/data/streets';
import type { Look } from './map-camera';
import { useTheme, type Theme } from './theme';

type Spot = { x: number; y: number };
/** What's drawn: some tiles, laid out for one view. Moving the map slides and stretches this picture until the camera rests. */
type Sheet = { look: Look; z: number; ids: TileId[]; tiles: Tile[]; w: number; height: number; avoid: number[][] };
/** Extra drawn on each side, as a share of the view, so a short drag doesn't run off the edge. */
const ROOM = 0.3, REST = 130;
const UNIT = 1e5;

export function streetColors(t: Theme): Record<StreetKind, string> {
  return t.dark
    ? { green: '#1F3A2C', sand: '#3B3726', water: t.c.water, path: '#4A5860', rail: '#3E4B53', minor: '#34424A', mid: '#405059', major: '#4C5E68', fast: '#5D6F78' }
    : { green: '#D3E9C6', sand: '#F3ECD2', water: t.c.water, path: '#B9C6C4', rail: '#C9D1D2', minor: '#DDE4E1', mid: '#CFD9D6', major: '#C1CECB', fast: '#B2C2C4' };
}
/** Line widths in pixels, zoomed out and zoomed in. */
const WIDTH: Partial<Record<StreetKind, [number, number]>> = { path: [0.7, 1.6], rail: [0.7, 1.6], minor: [0.6, 5.5], mid: [1.1, 8], major: [1.5, 10], fast: [2, 10] };

/** The street-map zoom that matches how close the camera is. `k` squeezes longitude, as on the flat sheet the maps are drawn on. */
export const zoomOf = (s: number, k: number) => Math.log2((s * k * UNIT * 360) / 512);
function wanted(look: Look, w: number, height: number, k: number) {
  const zoom = zoomOf(look.s, k), hw = (w / look.s) * (0.5 + ROOM), hh = (height / look.s) * (0.5 + ROOM);
  if (zoom < SHALLOWEST - 0.6) return null;
  const a = { lng: (look.x - hw) / k / UNIT, lat: -(look.y - hh) / UNIT }, b = { lng: (look.x + hw) / k / UNIT, lat: -(look.y + hh) / UNIT };
  let z = Math.max(SHALLOWEST, Math.min(DEEPEST, Math.floor(zoom + 0.35))), ids = tilesOver(a, b, z);
  while (ids.length > MOST_TILES && z > SHALLOWEST) ids = tilesOver(a, b, --z);
  return ids.length > MOST_TILES ? null : { z, ids };
}

/**
 * Streets under a map's own shapes and pins. Tiles are read once and kept; while the map moves, only the finished
 * picture is moved, and it's redrawn when the camera comes to rest.
 */
export function StreetLayer({ v, moving, w, height, k, avoid, next, onShown }: { v: Look; /** Where the camera is headed, so those streets are ready on arrival. */ next?: Look | null; moving: boolean; w: number; height: number; k: number; /** Boxes that street names keep clear of, in the view as it rests. */ avoid: number[][]; onShown: (on: boolean) => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null), now = useRef<Sheet | null>(null);
  const show = useRef((s: Sheet | null) => { now.current = s; setSheet(s); }).current;
  const { x, y, s } = v;
  useEffect(() => {
    if (moving || !w) return;
    let on = true;
    const look = { x, y, s }, run = () => {
      const want = wanted(look, w, height, k);
      if (!want) { show(null); return; }
      const put = () => { const tiles = want.ids.flatMap((id) => tileNow(id) ?? []); if (tiles.length) show({ look, ...want, tiles, w, height, avoid }); return tiles.length === want.ids.length; };
      if (put()) return;
      const fresh = !now.current || now.current.z !== want.z;
      // The first streets appear as they arrive. After that, the old picture stays until the new one is whole.
      const all = want.ids.map((id) => loadTile(id).then((tile) => { if (on && tile && fresh) put(); }));
      Promise.all(all).then(() => { if (on) put(); });
    };
    const id = setTimeout(run, now.current ? REST : 0);
    return () => { on = false; clearTimeout(id); };
  }, [x, y, s, moving, w, height, k, avoid, show]);
  useEffect(() => { if (next && w) wanted(next, w, height, k)?.ids.forEach(loadTile); }, [next, w, height, k]);
  const any = !!sheet;
  useEffect(() => { onShown(any); }, [any, onShown]);
  if (!sheet) return null;
  const far = v.s / sheet.look.s, sw = sheet.w * (1 + ROOM * 2), sh = sheet.height * (1 + ROOM * 2);
  return (
    <View style={{ position: 'absolute', left: (w - sw) / 2, top: (height - sh) / 2, width: sw, height: sh, pointerEvents: 'none', /* Pulling far back, the old picture would be a patch in the middle. */ opacity: Math.max(0, Math.min(1, (far - 0.2) / 0.25)), transform: [{ translateX: (sheet.look.x - v.x) * v.s }, { translateY: (sheet.look.y - v.y) * v.s }, { scale: far }] }}>
      <Streets sheet={sheet} k={k} sw={sw} sh={sh} />
    </View>
  );
}

const Streets = memo(function Streets({ sheet: { look, tiles, z, avoid }, k, sw, sh }: { sheet: Sheet; k: number; sw: number; sh: number }) {
  const t = useTheme(), colors = useMemo(() => streetColors(t), [t]), zoom = zoomOf(look.s, k), close = Math.max(0, Math.min(1, (zoom - 10.5) / 5.5));
  /** Each tile's own grid to pixels. Within one tile the stretch between them is too small to see. */
  const placed = useMemo(() => tiles.map((tile) => {
    const left = lngAt(tile.x, tile.z) * k * UNIT, right = lngAt(tile.x + 1, tile.z) * k * UNIT, top = -latAt(tile.y, tile.z) * UNIT, bottom = -latAt(tile.y + 1, tile.z) * UNIT;
    return { tile, a: ((right - left) * look.s) / EXTENT, d: ((bottom - top) * look.s) / EXTENT, e: (left - look.x) * look.s + sw / 2, f: (top - look.y) * look.s + sh / 2 };
  }), [tiles, k, look, sw, sh]);
  const names = useMemo(() => (z < 13 || zoom < 13.2 ? [] : nameSpots(placed, zoom, sw, sh, avoid)), [placed, z, zoom, sw, sh, avoid]);
  return (
    <Svg width={sw} height={sh}>
      {KINDS.map((kind) => {
        if ((kind === 'minor' && zoom < 12) || (kind === 'path' && zoom < 15.3)) return null;
        const line = WIDTH[kind];
        return <G key={kind}>{placed.map(({ tile, a, d, e, f }) => tile.d[kind] && (
          <Path key={tileKey(tile)} d={tile.d[kind]} transform={`matrix(${a} 0 0 ${d} ${e} ${f})`} fill={line ? 'none' : colors[kind]} fillRule="evenodd" stroke={line ? colors[kind] : 'none'}
            strokeWidth={line ? (line[0] + (line[1] - line[0]) * close ** 1.6) / a : 0} strokeLinejoin="round" strokeLinecap={kind === 'path' ? 'butt' : 'round'} strokeDasharray={kind === 'path' ? [4 / a, 3 / a] : undefined} />
        ))}</G>;
      })}
      {names.map((n, i) => <G key={i} transform={`translate(${n.x} ${n.y}) rotate(${n.turn})`}>
        {[0, 1].map((top) => <SvgText key={top} y={3.6} textAnchor="middle" fontFamily={t.font.medium} fontSize={n.size} fill={top ? t.c.muted : t.c.land} stroke={top ? 'none' : t.c.land} strokeWidth={top ? 0 : 3} strokeLinejoin="round">{n.name}</SvgText>)}
      </G>)}
    </Svg>
  );
});

type Placed = { tile: Tile; a: number; d: number; e: number; f: number };
/** Names sit along the straightest middle stretch of their street, bigger streets first, and never on each other. */
function nameSpots(placed: Placed[], zoom: number, sw: number, sh: number, avoid: number[][]) {
  const px = (sw - sw / (1 + ROOM * 2)) / 2, py = (sh - sh / (1 + ROOM * 2)) / 2;
  const taken = avoid.map((b) => [b[0] + px, b[1] + py, b[2] + px, b[3] + py]), used = new Map<string, Spot[]>();
  const out: { name: string; x: number; y: number; turn: number; size: number }[] = [];
  const rows = placed.flatMap((p) => p.tile.names.map((n) => ({ n, p }))).filter((r) => r.n.big || zoom > 14.6).sort((a, b) => Number(b.n.big) - Number(a.n.big) || b.n.pts.length - a.n.pts.length);
  for (const { n, p } of rows) {
    if (out.length >= 60) break;
    const size = n.big ? 11.5 : 10.5, half = (n.name.length * size * 0.54) / 2 + 3, pts = n.pts.map(([x, y]) => ({ x: x * p.a + p.e, y: y * p.d + p.f }));
    const sums = [0];
    for (let i = 1; i < pts.length; i++) sums.push(sums[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = sums[sums.length - 1];
    if (total < half * 2) continue;
    const at = (d: number): Spot => { let i = 1; while (i < sums.length - 1 && sums[i] < d) i++; const f = (d - sums[i - 1]) / (sums[i] - sums[i - 1] || 1); return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f }; };
    for (const share of [0.5, 0.3, 0.7]) {
      const mid = Math.max(half, Math.min(total - half, total * share)), a = at(mid - half), b = at(mid + half), run = Math.hypot(b.x - a.x, b.y - a.y);
      if (run < half * 2 * 0.97) continue;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, w = Math.abs(b.x - a.x) / 2 + 6, h = Math.abs(b.y - a.y) / 2 + 7, box = [x - w, y - h, x + w, y + h];
      if (x < 0 || y < 0 || x > sw || y > sh || used.get(n.name)?.some((q) => Math.hypot(q.x - x, q.y - y) < 260) || taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) continue;
      taken.push(box); used.set(n.name, [...(used.get(n.name) ?? []), { x, y }]);
      out.push({ name: n.name, x, y, turn: turn > 90 ? turn - 180 : turn < -90 ? turn + 180 : turn, size });
      break;
    }
  }
  return out;
}

const SOURCES = [['© OpenStreetMap', 'https://www.openstreetmap.org/copyright'], ['OpenMapTiles', 'https://www.openmaptiles.org/'], ['OpenFreeMap', 'https://openfreemap.org/']] as const;
/** Owed to the people who made the map. Shown whenever their streets are. */
export function StreetCredit() {
  const t = useTheme();
  return <Text style={{ fontSize: 10, lineHeight: 14, fontFamily: t.font.body, color: t.c.muted, backgroundColor: t.dark ? 'rgba(14,19,24,0.75)' : 'rgba(255,255,255,0.8)', paddingHorizontal: 6, borderRadius: 7, overflow: 'hidden' }}>
    {SOURCES.map(([name, url], i) => <Text key={name} accessibilityRole="link" onPress={() => { Linking.openURL(url).catch(() => {}); }}>{i ? '  ' : ''}{name}</Text>)}
  </Text>;
}
