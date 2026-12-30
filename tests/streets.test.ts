import { describe, expect, it } from 'vitest';
import { footCost, fromUnits, latAt, lngAt, tilesOver, toUnits, unitMeters, worldX, worldY, type RoadLine } from '@/data/streets';
import { estimateTravel, km, rememberWalk } from '@/logic/geo';
import { walkOver, wouldWalk } from '@/logic/street-route';

const road = (pts: [number, number][], level: RoadLine['level'] = 0, cost = 1): RoadLine => ({ pts, level, cost });
const go = (roads: RoadLine[], a: [number, number], b: [number, number]) => walkOver(roads, a, b, 60);

describe('map tiles', () => {
  it('turns coordinates into tiles and back', () => {
    const p = { lat: 40.7527, lng: -73.9772 };
    expect([Math.floor(worldX(p.lng, 14)), Math.floor(worldY(p.lat, 14))]).toEqual([4825, 6157]);
    expect(latAt(worldY(p.lat, 14), 14)).toBeCloseTo(p.lat, 8);
    expect(lngAt(worldX(p.lng, 14), 14)).toBeCloseTo(p.lng, 8);
    const q = fromUnits(toUnits(p));
    expect(km(p, q)).toBeLessThan(0.0001);
  });
  it('measures distance the way the rest of the app does', () => {
    const a = { lat: 41.88, lng: -87.63 }, b = { lat: 41.889, lng: -87.62 }, [ax, ay] = toUnits(a), [bx, by] = toUnits(b);
    expect(Math.abs((Math.hypot(ax - bx, ay - by) * unitMeters(a.lat)) / 1000 / km(a, b) - 1)).toBeLessThan(0.005);
  });
  it('covers a box, whichever corners it is given', () => {
    const a = { lat: 40.75, lng: -74.0 }, b = { lat: 40.72, lng: -73.95 };
    expect(tilesOver(a, b, 14)).toEqual(tilesOver(b, a, 14));
    expect(tilesOver(a, a, 14)).toHaveLength(1);
  });
});

describe('what can be walked', () => {
  it('leaves out highways, building sites, rails, road tunnels and private ways', () => {
    for (const p of [{ class: 'motorway' }, { class: 'trunk' }, { class: 'primary_construction' }, { class: 'rail' }, { class: 'ferry' }, { class: 'primary', brunnel: 'tunnel' }, { class: 'path', subclass: 'platform' }, { class: 'minor', access: 'no' }, { class: 'secondary', foot: 'no' }]) expect(footCost(p), JSON.stringify(p)).toBeNull();
    expect(footCost({ class: 'path', subclass: 'footway', brunnel: 'tunnel' })).toBe(1);
    expect(footCost({ class: 'minor' })).toBe(1);
  });
});

describe('walking along streets', () => {
  it('goes around the block, not through it', () => {
    const got = go([road([[0, 0], [1000, 0]]), road([[1000, 0], [1000, 1000]])], [0, 0], [1000, 1000])!;
    expect(got.length).toBeCloseTo(2000, 0);
    expect(got.pts).toContainEqual([1000, 0]);
  });
  it('finds corners the map left out', () => {
    // Two streets that cross mid-segment, with no shared point.
    const got = go([road([[0, 500], [1000, 500]]), road([[500, 0], [500, 1000]])], [0, 500], [500, 1000])!;
    expect(got.length).toBeCloseTo(1000, 0);
  });
  it('joins a street cut in two at the edge of a tile', () => {
    expect(go([road([[0, 0], [560, 0]]), road([[440, 1], [1000, 1]])], [0, 0], [1000, 0])!.length).toBeLessThan(1010);
  });
  it('does not climb from a street onto the bridge above it', () => {
    const under = road([[0, 500], [700, 500]]), over = road([[500, 100], [500, 900]], 1);
    expect(go([under, over], [0, 500], [500, 900])).toBeNull();
    // Until there is a way up.
    const ramp = road([[700, 500], [700, 900], [500, 900]]);
    expect(go([under, over, ramp], [0, 500], [500, 900])!.length).toBeCloseTo(1300, 0);
  });
  it('walks onto a bridge where it starts', () => {
    expect(go([road([[0, 0], [300, 0]]), road([[300, 0], [700, 0]], 1), road([[700, 0], [1000, 0]])], [0, 0], [1000, 0])!.length).toBeCloseTo(1000, 0);
  });
  it('skips a closer path that goes nowhere', () => {
    const got = go([road([[0, 10], [40, 10]]), road([[0, 40], [1000, 40]])], [0, 0], [1000, 40])!;
    expect(got.length).toBeLessThan(1050);
  });
  it('says so when there is no way', () => {
    expect(go([], [0, 0], [1000, 0])).toBeNull();
    expect(go([road([[0, 0], [100, 0]]), road([[900, 0], [1000, 0]])], [0, 0], [1000, 0])).toBeNull();
  });
});

describe('what the planner hears', () => {
  const a = { lat: 41.9, lng: -87.7 }, b = { lat: 41.905, lng: -87.7 }, far = { lat: 41.95, lng: -87.7 };
  it('walks short hops and rides long ones', () => {
    expect(wouldWalk(a, b, 'transit')).toBe(true);
    expect(wouldWalk(a, far, 'transit')).toBe(false);
    expect(wouldWalk(a, far, 'walk')).toBe(false); // too far to look for
  });
  it('uses street minutes once they are known, both ways, but still rides when that is quicker', () => {
    const before = estimateTravel(a, b, 'walk');
    rememberWalk(a, b, before + 4);
    expect(estimateTravel(a, b, 'walk')).toBe(before + 4);
    expect(estimateTravel(b, a, 'walk')).toBe(before + 4);
    rememberWalk(a, b, 60);
    expect(estimateTravel(a, b, 'transit')).toBeLessThan(20);
  });
});
