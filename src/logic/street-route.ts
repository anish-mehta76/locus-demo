import { useEffect, useMemo, useState } from 'react';
import { DEEPEST, fromUnits, loadTile, tilesOver, toUnits, unitMeters, type RoadLine } from '@/data/streets';
import type { LatLng, TravelMode } from '@/types';
import { beatsRiding, km, rememberWalk, walkedLeg, WALK_KMH } from './geo';

/** A walk along real streets. */
export type StreetLeg = { path: LatLng[]; meters: number; minutes: number };
/** Farther than this and nobody walks it on a day out, so no route is looked for. */
export const MAX_WALK_KM = 3.2;
const TOUCH = 3, CELL = 128, REACH_M = 150, NEAREST = 10, MOST_TILES = 12;

type Point = [number, number];
type Seg = { a: Point; b: Point; level: number; cost: number; cuts: { t: number; n: number }[]; /** This end of the segment is an end of its road. */ endA: boolean; endB: boolean };
/** Where p falls on a segment, as a share of its length, and how far off it is. */
function onto(p: Point, s: Seg) {
  const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / l)) : 0, q: Point = [s.a[0] + dx * t, s.a[1] + dy * t];
  return { t, q, d: Math.hypot(p[0] - q[0], p[1] - q[1]) };
}

/**
 * The shortest walk between two points over a set of roads, in map units. Tiles cut roads at their edges and may
 * drop the corner where two streets cross, so roads are joined wherever they touch or cross at the same height.
 */
export function walkOver(roads: RoadLine[], from: Point, to: Point, reach: number): { pts: Point[]; length: number } | null {
  const pad = Math.max(reach * 2, Math.hypot(from[0] - to[0], from[1] - to[1]) * 0.35);
  const x0 = Math.min(from[0], to[0]) - pad, x1 = Math.max(from[0], to[0]) + pad, y0 = Math.min(from[1], to[1]) - pad, y1 = Math.max(from[1], to[1]) + pad;
  const segs: Seg[] = [];
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i];
    if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[1], b[1]) < y0 || Math.min(a[1], b[1]) > y1 || (a[0] === b[0] && a[1] === b[1])) continue;
    segs.push({ a, b, level: r.level, cost: r.cost, cuts: [], endA: i === 1, endB: i === r.pts.length - 1 });
  }
  // Corners closer than a step apart are one corner.
  const nodes: Point[] = [], spots = new Map<string, number[]>();
  const node = (p: Point, level: number) => {
    const cx = Math.floor(p[0] / TOUCH), cy = Math.floor(p[1] / TOUCH);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of spots.get(`${level},${cx + i},${cy + j}`) ?? []) if (Math.hypot(nodes[n][0] - p[0], nodes[n][1] - p[1]) <= TOUCH) return n;
    const key = `${level},${cx},${cy}`, n = nodes.push(p) - 1;
    spots.set(key, [...(spots.get(key) ?? []), n]);
    return n;
  };
  const cut = (s: Seg, t: number, n: number) => { s.cuts.push({ t, n }); };
  for (const s of segs) { cut(s, 0, node(s.a, s.level)); cut(s, 1, node(s.b, s.level)); }
  const grid = new Map<number, number[]>(), wide = 1e6, near = (s: Seg, f: (key: number) => void) => {
    for (let x = Math.floor((Math.min(s.a[0], s.b[0]) - TOUCH) / CELL); x <= Math.floor((Math.max(s.a[0], s.b[0]) + TOUCH) / CELL); x++)
      for (let y = Math.floor((Math.min(s.a[1], s.b[1]) - TOUCH) / CELL); y <= Math.floor((Math.max(s.a[1], s.b[1]) + TOUCH) / CELL); y++) f(x * wide + y);
  };
  const links: [number, number][] = [], seen = new Int32Array(segs.length).fill(-1);
  segs.forEach((s, i) => near(s, (key) => {
    const cell = grid.get(key);
    if (!cell) { grid.set(key, [i]); return; }
    for (const j of cell) if (seen[j] !== i) { seen[j] = i; join(s, segs[j]); }
    cell.push(i);
  }));
  function join(s: Seg, o: Seg) {
    if (Math.max(s.a[0], s.b[0]) + TOUCH < Math.min(o.a[0], o.b[0]) || Math.max(o.a[0], o.b[0]) + TOUCH < Math.min(s.a[0], s.b[0]) || Math.max(s.a[1], s.b[1]) + TOUCH < Math.min(o.a[1], o.b[1]) || Math.max(o.a[1], o.b[1]) + TOUCH < Math.min(s.a[1], s.b[1])) return;
    const flat = s.level === o.level;
    // A bridge or tunnel meets the street only where one of them ends. In between it just passes over or under.
    for (const [p, end, me, other] of [[s.a, s.endA, s, o], [s.b, s.endB, s, o], [o.a, o.endA, o, s], [o.b, o.endB, o, s]] as const) {
      if (!flat && !end) continue;
      const hit = onto(p, other);
      if (hit.d > TOUCH) continue;
      const mine = node(p, me.level), theirs = node(hit.q, other.level);
      cut(other, hit.t, theirs);
      if (mine !== theirs) links.push([mine, theirs]);
    }
    if (!flat) return;
    const ax = s.b[0] - s.a[0], ay = s.b[1] - s.a[1], bx = o.b[0] - o.a[0], by = o.b[1] - o.a[1], cross = ax * by - ay * bx;
    if (!cross) return;
    const t = ((o.a[0] - s.a[0]) * by - (o.a[1] - s.a[1]) * bx) / cross, u = ((o.a[0] - s.a[0]) * ay - (o.a[1] - s.a[1]) * ax) / cross;
    if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return;
    const n = node([s.a[0] + ax * t, s.a[1] + ay * t], s.level);
    cut(s, t, n); cut(o, u, n);
  }
  // A front door is rarely on the line itself. Try the closest few streets, since the very closest may be a dead-end path.
  const doors = (p: Point) => segs.map((s) => ({ s, ...onto(p, s) })).filter((x) => x.d <= reach).sort((a, b) => a.d - b.d).slice(0, NEAREST).map((x) => { const n = node(x.q, x.s.level); cut(x.s, x.t, n); return { n, d: x.d }; });
  const out = doors(from), into = doors(to);
  if (!out.length || !into.length) return null;
  const edges: { to: number; w: number }[][] = nodes.map(() => []);
  const edge = (a: number, b: number, w: number) => { if (a === b) return; edges[a].push({ to: b, w }); edges[b].push({ to: a, w }); };
  for (const s of segs) {
    s.cuts.sort((a, b) => a.t - b.t);
    for (let i = 1; i < s.cuts.length; i++) { const a = nodes[s.cuts[i - 1].n], b = nodes[s.cuts[i].n]; edge(s.cuts[i - 1].n, s.cuts[i].n, Math.hypot(a[0] - b[0], a[1] - b[1]) * s.cost); }
  }
  for (const [a, b] of links) edge(a, b, Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]));

  // Shortest first, leaning toward the goal. Leaving the street line for the door costs a little extra.
  const best = new Float64Array(nodes.length).fill(Infinity), back = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
  const ends = new Map<number, number>();
  for (const e of into) ends.set(e.n, Math.min(ends.get(e.n) ?? Infinity, e.d * 1.5));
  const left = (n: number) => Math.max(0, Math.hypot(nodes[n][0] - to[0], nodes[n][1] - to[1]));
  const heap: [number, number][] = [];
  const push = (n: number, v: number) => { let i = heap.push([v, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const e of out) if (e.d * 1.5 < best[e.n]) { best[e.n] = e.d * 1.5; push(e.n, best[e.n] + left(e.n)); }
  let goal = -1, total = Infinity;
  while (heap.length) {
    const [v, n] = pop();
    if (v >= total) break;
    if (done[n]) continue;
    done[n] = 1;
    const e = ends.get(n);
    if (e !== undefined && best[n] + e < total) { total = best[n] + e; goal = n; }
    for (const x of edges[n]) if (best[n] + x.w < best[x.to]) { best[x.to] = best[n] + x.w; back[x.to] = n; push(x.to, best[x.to] + left(x.to)); }
  }
  if (goal < 0) return null;
  const pts: Point[] = [to];
  for (let n = goal; n >= 0; n = back[n]) pts.push(nodes[n]);
  pts.push(from); pts.reverse();
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, length };
}

const known = new Map<string, StreetLeg | null>(), coming = new Map<string, Promise<StreetLeg | null>>();
const at = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`, keyOf = (a: LatLng, b: LatLng) => `${at(a)}>${at(b)}`;
/** Works a walk out on the device. The only thing asked of the network is the map of that part of town. */
function streetWalk(a: LatLng, b: LatLng): Promise<StreetLeg | null> {
  const key = keyOf(a, b), busy = coming.get(key);
  if (known.has(key)) return Promise.resolve(known.get(key)!);
  if (busy) return busy;
  const job = (async () => {
    const pad = Math.max(0.003, Math.abs(a.lat - b.lat) * 0.15, Math.abs(a.lng - b.lng) * 0.15);
    const ids = tilesOver({ lat: Math.min(a.lat, b.lat) - pad, lng: Math.min(a.lng, b.lng) - pad }, { lat: Math.max(a.lat, b.lat) + pad, lng: Math.max(a.lng, b.lng) + pad }, DEEPEST);
    if (ids.length > MOST_TILES) return null;
    const tiles = await Promise.all(ids.map(loadTile));
    // With a piece of the map missing the answer could be a needless detour. Leave it unknown and try again another time.
    if (tiles.some((t) => !t)) return null;
    await new Promise((r) => setTimeout(r, 0));
    const m = unitMeters(a.lat), got = walkOver(tiles.flatMap((t) => t!.roads), toUnits(a), toUnits(b), REACH_M / m), straight = km(a, b) * 1000;
    const meters = got ? Math.round(got.length * m) : 0;
    // Far longer than the crow flies means the map is missing a crossing, not that anyone walks that way.
    const leg = !got || meters > straight * 3 + 400 ? null : { path: got.pts.map(fromUnits), meters, minutes: Math.max(1, Math.round((meters / 1000 / WALK_KMH) * 60)) };
    known.set(key, leg);
    if (leg) rememberWalk(a, b, leg.minutes);
    return leg;
  })().finally(() => coming.delete(key));
  coming.set(key, job);
  return job;
}

type Stopover = LatLng & { path?: LatLng[]; end?: LatLng };
const leaves = (p: Stopover): LatLng => p.path?.[p.path.length - 1] ?? p.end ?? p;
/** Whether this leg would be walked at all, as opposed to a train or a car. */
export const wouldWalk = (a: Stopover, b: LatLng, travel: TravelMode) => km(leaves(a), b) <= MAX_WALK_KM && walkedLeg(leaves(a), b, travel);

/**
 * One entry per gap between stops: a walk along real streets, or null when that gap is ridden or no route was found.
 * `ridden` tells those two apart: true where a train or car makes more sense.
 * `loading` is true until every walkable gap has an answer. Pass undefined to do nothing.
 */
export function useStreetRoutes(stops: Stopover[] | undefined, travel: TravelMode | undefined): { legs: (StreetLeg | null)[]; ridden: boolean[]; loading: boolean } {
  const key = stops && travel ? travel + '|' + stops.map((s) => `${at(s)}/${at(leaves(s))}`).join('|') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pairs = useMemo(() => (key ? stops!.slice(1).map((b, i) => ({ a: leaves(stops![i]), b: { lat: b.lat, lng: b.lng }, on: wouldWalk(stops![i], b, travel!) })) : []), [key]);
  const read = () => pairs.map(({ a, b, on }) => {
    const leg = on ? known.get(keyOf(a, b)) ?? null : null;
    // Along the real streets it may turn out quicker to ride after all.
    return leg && !beatsRiding(leg.minutes, a, b, travel!) ? null : leg;
  });
  const rides = () => pairs.map(({ a, b, on }) => { const leg = known.get(keyOf(a, b)); return !on || (!!leg && !beatsRiding(leg.minutes, a, b, travel!)); });
  const missing = () => pairs.some(({ a, b, on }) => on && !known.has(keyOf(a, b)));
  const [state, setState] = useState<{ key: string; legs: (StreetLeg | null)[] }>({ key: '', legs: [] });
  useEffect(() => {
    if (!key) return;
    let on = true;
    (async () => { for (const p of pairs) if (p.on) { await streetWalk(p.a, p.b); if (!on) return; } if (on) setState({ key, legs: read() }); })();
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pairs]);
  return useMemo(() => {
    if (!key) return { legs: [], ridden: [], loading: false };
    if (state.key === key) return { legs: state.legs, ridden: rides(), loading: false };
    return { legs: read(), ridden: rides(), loading: missing() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state, pairs]);
}
