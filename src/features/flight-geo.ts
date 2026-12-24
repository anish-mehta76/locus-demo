import { geoAlbers, geoAzimuthalEqualArea, geoContains, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { interpolateZoom, type ZoomView } from 'd3-interpolate';
import landJson from '@/data/land.json';
import neighborsJson from '@/data/neighbors.json';
import statesJson from '@/data/states.json';
import { isUS, stateName } from '@/data';
import { greatCircle, km } from '@/logic/geo';
import type { City } from '@/types';

type Feature = GeoPermissibleObjects & { properties: { name: string } };
const states = (statesJson as unknown as { features: Feature[] }).features;
export type Crossed = { name: string; d: string; label: [number, number]; size: number; from: number; role: 'start' | 'end' | 'over' };
export type FlightGeo = {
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
export function flightGeo(from: City, to: City, W: number, H: number): FlightGeo {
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
  // Camera: one continuous zoom out, across and in (Van Wijk and Nuij), with the plane riding at its center.
  const near = Math.min(D * 0.5, us ? 330 : 420), fit = W / Math.min(W, H * 0.9);
  const tuned = interpolateZoom as unknown as { rho(r: number): (a: ZoomView, b: ZoomView) => (t: number) => ZoomView };
  const zoom = tuned.rho(us ? 1.75 : 1.4)([s0[0], s0[1], near * fit], [s1[0], s1[1], near * fit]);
  return {
    sphere: us ? '' : path({ type: 'Sphere' }) ?? '', land: path((us ? neighborsJson : landJson) as unknown as GeoPermissibleObjects) ?? '',
    states: inUS ? states.filter((s) => !us || s.properties.name !== 'Hawaii').map((s) => path(s) ?? '').join('') : '',
    crossed, below, route: `M${line.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}`, length, a: line[0], b: line[STEPS],
    at(t) {
      const [ux, uy, w] = D < 2 ? [s0[0], s0[1], near * fit] : zoom(smooth(t));
      const p = D < 2 ? t : Math.max(0, Math.min(1, ((ux - s0[0]) * (s1[0] - s0[0]) + (uy - s0[1]) * (s1[1] - s0[1])) / (D * D)));
      const [x, y] = on(p), e = 0.012, [x0, y0] = on(Math.max(0, p - e)), [x1, y1] = on(Math.min(1, p + e));
      // Lean the camera toward the plane so the curve never leaves the frame.
      return { p, x, y, angle: Math.atan2(y1 - y0, x1 - x0), cx: ux + (x - ux) * 0.6, cy: uy + (y - uy) * 0.6, k: W / w };
    },
  };
}
