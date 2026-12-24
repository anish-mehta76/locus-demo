"""Outlines for the US map: every city's edge, and each state in finer detail than the map starts with. The app loads this
file once someone zooms in. Run after borders.py.
  python outlines.py <folder with county.zip> <public/data>"""
import glob, json, os, sys
import numpy as np, shapefile, shapely
from shapely.geometry import shape
from borders import FIPS, poly, solid
SRC, OUT = sys.argv[1:3]
def rings(b):
    out = []
    for r in b: out.append(np.cumsum(np.array(r).reshape(-1, 2), axis=0) / 1e5)
    return out
def area(b):
    """Rings back to shapes. A ring inside another is a hole."""
    g = shapely.Polygon()
    for r in rings(b): g = g.symmetric_difference(shapely.make_valid(shapely.Polygon(r)))
    return g
def pack(g, tiny):
    out, polys = [], [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon']
    if not polys: return out
    big = max(p.area for p in polys)
    for p in polys:
        if p.area < min(tiny, big * .5): continue
        for r in [p.exterior, *(i for i in p.interiors if shapely.Polygon(i).area > tiny)]:
            c = np.round(np.array(r.coords)[:-1] * 1e4).astype(int)
            if len(c) > 2: out.append([int(v) for v in np.vstack([c[:1], np.diff(c, axis=0)]).ravel()])
    return out
cities = {}
for path in sorted(glob.glob(f'{OUT}/??.json')):
    for cid, c in json.load(open(path)).items():
        g = shapely.union_all([area(b) for b in c['b']], grid_size=1e-5)
        g = g.buffer(2e-4).buffer(-2e-4)  # closes hairline gaps between neighborhoods
        cities[cid] = pack(g.simplify(.003), 1e-4)
by = {}
for r in shapefile.Reader(f'{SRC}/county.zip').iterShapeRecords():
    if r.record['STATEFP'] in FIPS: by.setdefault(FIPS[r.record['STATEFP']], []).append(poly(shape(r.shape.__geo_interface__)))
codes = sorted(by); whole = [solid(shapely.union_all(by[c], grid_size=1e-6)) for c in codes]
states = {c: pack(g, 1e-3 if c != 'AK' else .01) for c, g in zip(codes, shapely.coverage_simplify(whole, .008))}
json.dump({'cities': cities, 'states': states}, open(f'{OUT}/outlines.json', 'w'), separators=(',', ':'))
n = lambda d: sum(len(r) // 2 for b in d.values() for r in b)
print(len(cities), 'cities', n(cities), 'points;', len(states), 'states', n(states), 'points; empty:', [k for d in (cities, states) for k, b in d.items() if not b])
