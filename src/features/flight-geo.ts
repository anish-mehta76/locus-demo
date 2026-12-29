import { geoAlbers, geoAzimuthalEqualArea, geoContains, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { interpolateZoom, type ZoomView } from 'd3-interpolate';
import landJson from '@/data/land.json';
import neighborsJson from '@/data/neighbors.json';
import statesJson from '@/data/states.json';
import { isUS, stateName, type CityData } from '@/data';
import type { OutlinesFile } from '@/data/format';
import { greatCircle, km } from '@/logic/geo';
import type { City } from '@/types';

type Feature = GeoPermissibleObjects & { properties: { name: string } };
const states = (statesJson as unknown as { features: Feature[] }).features;
export type Crossed = { name: string; d: string; label: [number, number]; size: number; from: number; /** `home` is a trip that never leaves the state: outlined, but not filled, or it would paint the whole screen. */ role: 'start' | 'end' | 'over' | 'home' };
/** Trips this short, in km, are drawn on a map of neighborhoods. State shapes are too coarse to mean anything that close. */
export const LOCAL_KM = 160;
export type LocalInput = { from: CityData; to: CityData; homeHood: string; outlines: OutlinesFile | null };
type Box = [x0: number, y0: number, x1: number, y1: number];
export type Local = {
  /** Nearby states with real shorelines, where we have them. */ land: string[];
  hoods: string; parks: string; home: string;
  /** Well-known places at the destination. Each appears at its moment, `from` 0 to 1. */ spots: { name: string; x: number; y: number; from: number }[];
  /** How far the look around reaches from home, or 0 when there's a journey to show instead. */ reach: number;
};
export type FlightGeo = {
  local: Local | null;
  sphere: string; land: string; states: string; crossed: Crossed[];
  /** What's below, in order. An empty name is ocean or another country. */
  below: { from: number; name: string }[];
  route: string; length: number;
  a: [number, number]; b: [number, number];
  /** Position, heading and camera for any moment from 0 to 1. */
  at(t: number): { p: number; x: number; y: number; angle: number; cx: number; cy: number; k: number };
};
const STEPS = 120;
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Everything about a flight that can be worked out before it starts. The map is projected once at a
 * large size; after that a frame is only "move and scale", which is what keeps it smooth.
 */
export function flightGeo(from: City, to: City, W: number, H: number, input?: LocalInput | null): FlightGeo {
  const distance = km(from, to), arc = distance / 111.2;
  const lower48 = (c: City) => isUS(c) && c.state !== 'AK' && c.state !== 'HI';
  const pts = greatCircle(from, to, STEPS), mid = pts[STEPS / 2];
  const us = lower48(from) && lower48(to);
  const proj = us ? geoAlbers().scale(6000).translate([0, 0])
    : (arc > 120 ? geoAzimuthalEqualArea().clipAngle(179) : geoOrthographic().clipAngle(90)).rotate([-mid.lng, -Math.max(-70, Math.min(70, mid.lat + Math.min(18, arc * 0.2) * (mid.lat > 45 ? -1 : 1)))]).scale(3000).translate([0, 0]).precision(0.7);
  const path = geoPath(proj).digits(1);
  const raw = pts.map((q) => proj([q.lng, q.lat]) as [number, number]), s0 = raw[0], s1 = raw[STEPS], D = Math.max(1, Math.hypot(s1[0] - s0[0], s1[1] - s0[1]));
  // A flat map makes the route look nearly straight, so lift the middle a little.
  const bow = (arc > 60 ? 0 : 0.05 * (1 - arc / 60)) * (s1[0] < s0[0] ? 1 : -1);
  const line = raw.map(([x, y], i) => { const k = Math.sin((i / STEPS) * Math.PI) * bow; return [x - (s1[1] - s0[1]) * k, y + (s1[0] - s0[0]) * k] as [number, number]; });
  const cum = [0];
  line.slice(1).forEach((q, i) => cum.push(cum[i] + Math.hypot(q[0] - line[i][0], q[1] - line[i][1])));
  const length = cum[STEPS];
  const on = (p: number) => {
    const s = p * length; let i = 1;
    while (i < STEPS && cum[i] < s) i++;
    const f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), [u, v] = [line[i - 1], line[i]];
    return [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f];
  };
  // Which state is under the drawn line, sampled along the way.
  const inUS = isUS(from) || isUS(to), crossed: Crossed[] = [], below: FlightGeo['below'] = [];
  if (inUS) {
    const N = 60;
    let last: Feature | undefined;
    for (let i = 0; i <= N; i++) {
      const [x, y] = on(i / N), ll = i === 0 ? [from.lng, from.lat] : i === N ? [to.lng, to.lat] : proj.invert!([x, y])!;
      const code = i === 0 && isUS(from) ? stateName(from.state) : i === N && isUS(to) ? stateName(to.state) : null;
      const f = code ? states.find((s) => s.properties.name === code) : last && geoContains(last, ll as [number, number]) ? last : states.find((s) => geoContains(s, ll as [number, number]));
      last = f ?? last;
      const under = f?.properties.name ?? (us ? last?.properties.name ?? '' : ''); // a lake counts as the state just left
      if (below[below.length - 1]?.name !== under) below.push({ from: i / N, name: under });
      if (!f || crossed.some((c) => c.name === f.properties.name)) continue;
      const b = path.bounds(f), c = path.centroid(f);
      crossed.push({ name: f.properties.name, d: path(f) ?? '', label: [c[0], c[1]], size: Math.min(b[1][0] - b[0][0], b[1][1] - b[0][1]), from: i / N, role: i === 0 ? 'start' : 'over' });
    }
    const end = isUS(to) && crossed.find((c) => c.name === stateName(to.state));
    if (end && end.role !== 'start') { end.role = 'end'; end.from = Math.min(end.from, 0.95); below[below.length - 1].from = Math.min(below[below.length - 1].from, end.from); }
  }
  if (from.state === to.state) crossed.forEach((c) => { if (c.role === 'start') c.role = 'home'; });
  const close = input ? drawLocal(input, proj as Project, s0, D) : null;
  // Camera: one continuous zoom out, across and in (Van Wijk and Nuij), with the plane riding at its center.
  const near = Math.min(D * 0.5, us ? 330 : 420), fit = W / Math.min(W, H * 0.9);
  // How wide a view has to be to hold a whole city, clear of the card at the bottom.
  const hold = (b: Box) => W / Math.min((W - 48) / Math.max(1e-6, b[2] - b[0]), (H - 280) / Math.max(1e-6, b[3] - b[1]));
  const width = (b?: Box) => (b ? Math.max(D * 0.5 * fit, Math.min(D * 1.6 * fit, hold(b))) : near * fit);
  const tuned = interpolateZoom as unknown as { rho(r: number): (a: ZoomView, b: ZoomView) => (t: number) => ZoomView };
  const zoom = tuned.rho(us ? 1.75 : 1.4)([s0[0], s0[1], width(close?.boxes.from)], [s1[0], s1[1], width(close?.boxes.to)]);
  // Staying in town: start on the home neighborhood and pull back until the whole city shows.
  const out = close && D < 2 ? lookAround(close.boxes, s0, hold, W, H) : null;
  return {
    sphere: us ? '' : path({ type: 'Sphere' }) ?? '', land: path((us ? neighborsJson : landJson) as unknown as GeoPermissibleObjects) ?? '',
    states: inUS ? states.filter((s) => !us || s.properties.name !== 'Hawaii').map((s) => path(s) ?? '').join('') : '',
    local: close?.local ?? null, crossed: close ? [] : crossed, below, route: `M${line.map((q) => `${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join('L')}`, length, a: line[0], b: line[STEPS],
    at(t) {
      if (out) return { p: t, x: s0[0], y: s0[1], angle: 0, ...out(t) };
      const [ux, uy, w] = D < 2 ? [s0[0], s0[1], near * fit] : zoom(smooth(t));
      const p = D < 2 ? t : Math.max(0, Math.min(1, ((ux - s0[0]) * (s1[0] - s0[0]) + (uy - s0[1]) * (s1[1] - s0[1])) / (D * D)));
      const [x, y] = on(p), e = 0.012, [x0, y0] = on(Math.max(0, p - e)), [x1, y1] = on(Math.min(1, p + e));
      // Lean the camera toward the plane so the curve never leaves the frame.
      return { p, x, y, angle: Math.atan2(y1 - y0, x1 - x0), cx: ux + (x - ux) * 0.6, cy: uy + (y - uy) * 0.6, k: W / w };
    },
  };
}

type Project = (p: [number, number]) => [number, number] | null;
const join = (boxes: Box[]): Box => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
/** Rings are a first lng, lat and then steps from it, in 1/unit degree. */
function draw(rings: number[][], unit: number, proj: Project): { d: string; box: Box } {
  let d = '', box = join([]);
  for (const r of rings) {
    let lng = 0, lat = 0, pen = 'M';
    for (let i = 0; i < r.length; i += 2) {
      lng += r[i]; lat += r[i + 1];
      const p = proj([lng / unit, lat / unit]);
      if (!p) continue;
      d += `${pen}${p[0].toFixed(3)} ${p[1].toFixed(3)}`; pen = 'L';
      box = join([box, [p[0], p[1], p[0], p[1]]]);
    }
    if (pen === 'L') d += 'Z';
  }
  return { d, box };
}
/** The two cities up close: neighborhoods, parks, real shorelines and the places people come for. */
function drawLocal({ from, to, homeHood, outlines }: LocalInput, proj: Project, s0: [number, number], D: number) {
  const cityOf = (c: CityData) => {
    const shapes = c.hoods.map((_, i) => draw(c.shapes?.[i] ?? [], 1e5, proj)), drawn = shapes.filter((x) => x.d);
    // A city without surveyed shapes still has its neighborhoods' centers.
    const dots = c.hoods.flatMap((h): Box[] => { const p = proj([h.lng, h.lat]); return p ? [[p[0] - 0.5, p[1] - 0.5, p[0] + 0.5, p[1] + 0.5]] : []; });
    return { d: drawn.map((x) => x.d).join(''), box: join(drawn.length ? drawn.map((x) => x.box) : dots), home: shapes[c.hoods.findIndex((h) => h.id === homeHood)], parks: (c.parks ?? []).map(([, ...rings]) => draw(rings, 1e5, proj).d).join('') };
  };
  const a = cityOf(from), b = from === to ? a : cityOf(to), all = join([a.box, b.box]), stay = D < 2;
  const pad = Math.max(all[2] - all[0], all[3] - all[1]) * 1.5;
  const land = !outlines ? [] : Object.values(outlines.states).flatMap((rings) => {
    // A cheap look at a few points first: most states are nowhere near.
    const near = rings.some((r) => { let lng = 0, lat = 0, hit = false; for (let i = 0; i < r.length && !hit; i += 2) { lng += r[i]; lat += r[i + 1]; hit = Math.abs(lat / 1e4 - to.city.lat) < 5 && Math.abs(lng / 1e4 - to.city.lng) < 6; } return hit; });
    const s = near ? draw(rings, 1e4, proj) : null;
    return s?.d && s.box[0] < all[2] + pad && s.box[2] > all[0] - pad && s.box[1] < all[3] + pad && s.box[3] > all[1] - pad ? [s.d] : [];
  });
  const reach = stay ? Math.max(...[[b.box[0], b.box[1]], [b.box[2], b.box[1]], [b.box[0], b.box[3]], [b.box[2], b.box[3]]].map(([x, y]) => Math.hypot(x - s0[0], y - s0[1]))) : 0;
  // The best known, spread out so they don't pile up downtown.
  const apart = Math.max(b.box[2] - b.box[0], b.box[3] - b.box[1]) * 0.09, spots: Local['spots'] = [];
  for (const p of [...to.places].filter((x) => x.kind !== 'stadium' && !x.path).sort((x, y) => y.fame - x.fame)) {
    if (spots.length >= 12) break;
    const q = proj([p.lng, p.lat]);
    if (!q || spots.some((x) => Math.hypot(x.x - q[0], x.y - q[1]) < apart) || Math.hypot(q[0] - s0[0], q[1] - s0[1]) < apart) continue;
    spots.push({ name: p.name, x: q[0], y: q[1], from: stay ? 0.08 + 0.72 * (Math.hypot(q[0] - s0[0], q[1] - s0[1]) / reach) : 0.7 + spots.length * 0.018 });
  }
  const local: Local = { land, hoods: a === b ? a.d : a.d + b.d, parks: a === b ? a.parks : a.parks + b.parks, home: a.home?.d ?? '', spots, reach };
  return { local, boxes: { from: a.box, to: b.box, home: a.home?.d ? a.home.box : undefined } };
}
function lookAround(boxes: { to: Box; home?: Box }, s0: [number, number], hold: (b: Box) => number, W: number, H: number) {
  const b = boxes.to, h = boxes.home, k1 = W / hold(b), size = h ? Math.max(h[2] - h[0], h[3] - h[1]) : 0;
  // Close enough to know the neighborhood, never so close that it fills the screen.
  const k0 = Math.max(k1 * 1.25, Math.min(k1 * 4, size ? (Math.min(W, H) * 0.4) / size : Infinity));
  const x1 = (b[0] + b[2]) / 2, y1 = (b[1] + b[3]) / 2 + 45 / k1;
  return (t: number) => {
    const e = smooth(Math.min(1, t / 0.8)), k = k0 * (k1 / k0) ** e, f = (1 / k - 1 / k0) / (1 / k1 - 1 / k0);
    return { cx: s0[0] + (x1 - s0[0]) * f, cy: s0[1] + (y1 - s0[1]) * f, k };
  };
}
