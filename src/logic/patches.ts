import { PATCH } from '@/config/rules';

/** Rings as outlines.json has them: a first lng, lat and then steps from it, in 1/10,000 degree. */
export type Outlined = { id: string; rings: number[][] };
type Line = [ax: number, ay: number, bx: number, by: number];
type Town = { id: string; lines: Line[]; wide: number; west: number; south: number; east: number; north: number };
const KM = 111.3, rad = Math.PI / 180;

/** Every edge in kilometers, flattened the same way for all towns along one latitude, so neighbors line up. */
function town({ id, rings }: Outlined): Town {
  const t: Town = { id, lines: [], wide: 1, west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const r of rings) {
    let x = 0, y = 0, px = 0, py = 0, sx = 0, sy = 0;
    for (let i = 0; i < r.length; i += 2) {
      x += r[i] / 1e4; y += r[i + 1] / 1e4;
      if (i) t.lines.push([px, py, x, y]); else { sx = x; sy = y; }
      px = x; py = y;
      t.west = Math.min(t.west, x); t.east = Math.max(t.east, x); t.south = Math.min(t.south, y); t.north = Math.max(t.north, y);
    }
    if (r.length) t.lines.push([px, py, sx, sy]);
  }
  t.wide = KM * Math.cos(((t.south + t.north) / 2) * rad);
  return t;
}
/** How far a point is from a line, squared, in kilometers. */
function off(x: number, y: number, [ax, ay, bx, by]: Line, wide: number) {
  const X = (ax - x) * wide, Y = (ay - y) * KM, dx = (bx - ax) * wide, dy = (by - ay) * KM, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, -(X * dx + Y * dy) / l)) : 0;
  return (X + k * dx) ** 2 + (Y + k * dy) ** 2;
}
function close(a: Town, b: Town, gap: number) {
  const gx = gap / a.wide, gy = gap / KM, far = gap * gap;
  // Only the edges facing the other town can be the close ones.
  const facing = (t: Town, o: Town) => t.lines.filter((l) => Math.max(l[0], l[2]) >= o.west - gx && Math.min(l[0], l[2]) <= o.east + gx && Math.max(l[1], l[3]) >= o.south - gy && Math.min(l[1], l[3]) <= o.north + gy);
  const A = facing(a, b), B = A.length ? facing(b, a) : [];
  return A.some((p) => B.some((q) => off(p[0], p[1], q, a.wide) <= far || off(q[0], q[1], p, a.wide) <= far));
}

/**
 * The cities the US map draws as shapes: those in a run of at least `minCities` whose outlines touch or nearly do.
 * Every other city stands alone in a mostly empty state, so it's a dot.
 */
export function patched(cities: Outlined[], { minCities, gapKm } = PATCH): Set<string> {
  const towns = cities.filter((c) => c.rings.some((r) => r.length > 2)).map(town).sort((a, b) => a.west - b.west);
  const up = towns.map((_, i) => i), top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i])));
  const widest = Math.max(0, ...towns.map((t) => gapKm / t.wide));
  towns.forEach((a, i) => {
    for (let j = i + 1; j < towns.length && towns[j].west <= a.east + widest; j++) {
      const b = towns[j];
      if (b.south > a.north + gapKm / KM || b.north < a.south - gapKm / KM || top(i) === top(j)) continue;
      if (close(a, b, gapKm)) up[top(i)] = top(j);
    }
  });
  const size = new Map<number, number>();
  towns.forEach((_, i) => size.set(top(i), (size.get(top(i)) ?? 0) + 1));
  return new Set(towns.filter((_, i) => size.get(top(i))! >= minCities).map((t) => t.id));
}
