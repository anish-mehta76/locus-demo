import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { LatLng } from '@/types';

/**
 * Streets, water and parks from OpenStreetMap, as vector tiles served by OpenFreeMap (no key, no account).
 * We draw them ourselves, so a street map looks like the rest of the app and works the same on iPhone and web.
 */
const SOURCE = 'https://tiles.openfreemap.org/planet';
export const DEEPEST = 14, SHALLOWEST = 9, EXTENT = 4096;
/** Past this many tiles in one view, a shallower level is used instead. */
export const MOST_TILES = 12;
const KEEP = 64, RETRY_MS = 15000;

export type TileId = { z: number; x: number; y: number };
/** Drawn in this order, bottom to top. */
export const KINDS = ['green', 'sand', 'water', 'path', 'rail', 'minor', 'mid', 'major', 'fast'] as const;
export type StreetKind = (typeof KINDS)[number];
export type StreetName = { name: string; big: boolean; pts: [number, number][] };
/** A stretch of road or path someone could walk. Points are in units of the deepest level, so neighboring tiles line up. */
export type RoadLine = { pts: [number, number][]; /** 1 for a bridge, -1 for a tunnel. */ level: -1 | 0 | 1; cost: number };
export type Tile = TileId & { d: Partial<Record<StreetKind, string>>; names: StreetName[]; roads: RoadLine[] };

const rad = Math.PI / 180;
export const worldX = (lng: number, z: number) => ((lng + 180) / 360) * 2 ** z;
export const worldY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * 2 ** z;
export const lngAt = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const latAt = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / rad;
export const toUnits = (p: LatLng): [number, number] => [worldX(p.lng, DEEPEST) * EXTENT, worldY(p.lat, DEEPEST) * EXTENT];
export const fromUnits = ([x, y]: [number, number]): LatLng => ({ lat: latAt(y / EXTENT, DEEPEST), lng: lngAt(x / EXTENT, DEEPEST) });
/** Meters in one unit of the deepest level. */
export const unitMeters = (lat: number) => (40075016.686 * Math.cos(lat * rad)) / (2 ** DEEPEST * EXTENT);

/** Every tile touching a box, at one level. */
export function tilesOver(a: LatLng, b: LatLng, z: number): TileId[] {
  const n = 2 ** z, hold = (i: number) => Math.max(0, Math.min(n - 1, Math.floor(i)));
  const x0 = hold(worldX(Math.min(a.lng, b.lng), z)), x1 = hold(worldX(Math.max(a.lng, b.lng), z)), y0 = hold(worldY(Math.max(a.lat, b.lat), z)), y1 = hold(worldY(Math.min(a.lat, b.lat), z));
  const out: TileId[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y });
  return out;
}

const DRAW: Record<string, StreetKind> = { motorway: 'fast', trunk: 'fast', primary: 'major', secondary: 'mid', tertiary: 'mid', minor: 'minor', service: 'minor', path: 'path', track: 'path', rail: 'rail' };
/** How willing someone on foot is to use each class. Anything left out isn't walked: highways, building sites, rails, ferries. */
const FOOT: Record<string, number> = { path: 1, track: 1, minor: 1, tertiary: 1, secondary: 1, primary: 1.05, service: 1.15, busway: 1.5 };
const INDOORS = ['corridor', 'platform'];

type Props = Record<string, string | number | boolean | undefined>;
/** Whether, and how willingly, a road is walked. */
export function footCost(p: Props): number | null {
  const base = FOOT[String(p.class)];
  if (!base || p.foot === 'no' || p.access === 'no' || p.access === false || p.indoor || INDOORS.includes(String(p.subclass))) return null;
  // Road tunnels rarely have a sidewalk. Foot tunnels are their own paths.
  if (p.brunnel === 'tunnel' && p.class !== 'path') return null;
  return p.subclass === 'cycleway' ? 1.3 : p.subclass === 'steps' ? 1.2 : base;
}
const trace = (f: VectorTileFeature, close: boolean) => {
  let d = '';
  for (const ring of f.loadGeometry()) {
    let px = 0, py = 0;
    ring.forEach((q, i) => { if (!i) d += `M${q.x} ${q.y}`; else if (q.x !== px || q.y !== py) d += `l${q.x - px} ${q.y - py}`; px = q.x; py = q.y; });
    if (close) d += 'z';
  }
  return d;
};
export function readTile(id: TileId, bytes: Uint8Array): Tile {
  const { layers } = new VectorTile(new PbfReader(bytes)), d: Partial<Record<StreetKind, string[]>> = {}, names: StreetName[] = [], roads: RoadLine[] = [];
  const add = (k: StreetKind, s: string) => { (d[k] ??= []).push(s); };
  const each = (layer: string, f: (x: VectorTileFeature, p: Props) => void) => { const l = layers[layer]; if (l) for (let i = 0; i < l.length; i++) { const x = l.feature(i); f(x, x.properties as Props); } };
  each('landcover', (f, p) => { if (f.type !== 3) return; if (p.class === 'sand') add('sand', trace(f, true)); else if (p.class === 'wood' || (p.class === 'grass' && p.subclass !== 'garden' && p.subclass !== 'flowerbed')) add('green', trace(f, true)); });
  each('landuse', (f, p) => { if (f.type === 3 && p.class === 'cemetery') add('green', trace(f, true)); });
  each('water', (f, p) => { if (f.type === 3 && p.class !== 'swimming_pool' && p.brunnel !== 'tunnel') add('water', trace(f, true)); });
  each('transportation', (f, p) => {
    if (f.type !== 2) return;
    const k = DRAW[String(p.class)];
    // What runs underground is left off, like on any street map.
    if (k && p.brunnel !== 'tunnel' && !INDOORS.includes(String(p.subclass)) && (k !== 'path' || id.z >= DEEPEST)) add(k, trace(f, false));
    const cost = id.z === DEEPEST ? footCost(p) : null;
    if (cost) for (const line of f.loadGeometry()) if (line.length > 1) roads.push({ pts: line.map((q) => [id.x * EXTENT + q.x, id.y * EXTENT + q.y]), level: p.brunnel === 'bridge' ? 1 : p.brunnel === 'tunnel' ? -1 : 0, cost });
  });
  if (id.z >= 13) each('transportation_name', (f, p) => {
    const name = p['name:latin'] ?? p.name, k = DRAW[String(p.class)];
    if (!name || f.type !== 2 || !k || k === 'path' || k === 'rail' || p.subclass === 'junction') return;
    for (const line of f.loadGeometry()) if (line.length > 1) names.push({ name: String(name), big: k !== 'minor', pts: line.map((q) => [q.x, q.y]) });
  });
  return { ...id, d: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.join('')])), names, roads };
}

const have = new Map<string, Tile>(), coming = new Map<string, Promise<Tile | null>>(), failed = new Map<string, number>();
export const tileKey = (t: TileId) => `${t.z}/${t.x}/${t.y}`;
let address: Promise<string> | null = null;
/** The tiles are rebuilt weekly under a new address, so ask for the current one once per visit. */
const where = () => (address ??= fetch(SOURCE).then(async (r) => { if (!r.ok) throw new Error('No map source'); return (await r.json()).tiles[0] as string; }).catch((e) => { address = null; throw e; }));

/** A tile that's already here, without waiting. */
export const tileNow = (id: TileId) => have.get(tileKey(id));
/** Null when it can't be had right now. Everything drawn without streets still works. */
export function loadTile(id: TileId): Promise<Tile | null> {
  const key = tileKey(id), got = have.get(key);
  if (got) { have.delete(key); have.set(key, got); return Promise.resolve(got); }
  const busy = coming.get(key);
  if (busy) return busy;
  if (Date.now() - (failed.get(key) ?? -Infinity) < RETRY_MS) return Promise.resolve(null);
  const job = (async () => {
    try {
      const url = (await where()).replace('{z}', String(id.z)).replace('{x}', String(id.x)).replace('{y}', String(id.y)), r = await fetch(url);
      if (!r.ok) throw new Error('No tile');
      const tile = readTile(id, new Uint8Array(await r.arrayBuffer()));
      have.set(key, tile); failed.delete(key);
      while (have.size > KEEP) have.delete(have.keys().next().value!);
      return tile;
    } catch { failed.set(key, Date.now()); return null; } finally { coming.delete(key); }
  })();
  coming.set(key, job);
  return job;
}
