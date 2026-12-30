import { Delaunay } from 'd3-delaunay';
import type { Hood, LatLng } from '@/types';
import type { CityData } from '.';

/**
 * Neighborhood shapes on a flat sheet: x grows east, y grows south, 100,000 units to a degree of latitude.
 * Maps draw them once and then only move the sheet, which keeps zooming smooth with hundreds of shapes.
 */
export type Box = [x0: number, y0: number, x1: number, y1: number];
export type Shape = { h: Hood; d: string; box: Box };
export type Borders = { /** How much longitude is squeezed at this latitude. */ k: number; flat: (p: LatLng) => { x: number; y: number }; shapes: Shape[]; parks: { name: string; d: string }[]; box: Box };
const UNIT = 1e5;
const cache = new WeakMap<CityData, Borders>();
export const around = (boxes: Box[]): Box => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

export function bordersOf(data: CityData): Borders {
  const have = cache.get(data);
  if (have) return have;
  const k = Math.cos((data.city.lat * Math.PI) / 180);
  const flat = (p: LatLng) => ({ x: p.lng * k * UNIT, y: -p.lat * UNIT });
  /** Rings are stored as a first point and then steps from it, in 1/100,000 degree. */
  const draw = (rings: number[][]) => {
    let d = '', box: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) {
      let lng = 0, lat = 0;
      for (let i = 0; i < r.length; i += 2) {
        lng += r[i]; lat += r[i + 1];
        const x = lng * k, y = -lat;
        d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y}`;
        box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
      }
      d += 'Z';
    }
    return { d, box };
  };
  let shapes: Shape[];
  if (data.shapes?.length) shapes = data.hoods.flatMap((h, i) => (data.shapes![i]?.length ? [{ h, ...draw(data.shapes![i]) }] : []));
  else {
    // No surveyed shapes (the made-up demo city): every spot belongs to its nearest neighborhood.
    const pts = data.hoods.map(flat), pad = 1200, box: Box = [Math.min(...pts.map((p) => p.x)) - pad, Math.min(...pts.map((p) => p.y)) - pad, Math.max(...pts.map((p) => p.x)) + pad, Math.max(...pts.map((p) => p.y)) + pad];
    const cells = Delaunay.from(pts, (p) => p.x, (p) => p.y).voronoi([box[0] - 20000, box[1] - 20000, box[2] + 20000, box[3] + 20000]);
    shapes = data.hoods.flatMap((h, i) => { const d = cells.renderCell(i); return d ? [{ h, d, box }] : []; });
  }
  const made: Borders = { k, flat, shapes, parks: (data.parks ?? []).map(([name, ...rings]) => ({ name, d: draw(rings).d })), box: around(shapes.map((s) => s.box)) };
  cache.set(data, made);
  return made;
}
