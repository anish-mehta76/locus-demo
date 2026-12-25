"""Real shapes for every neighborhood, so maps have borders worth looking at. Each neighborhood is built from small official
pieces that already follow streets, rivers and coastlines, and every piece joins the neighborhood it is closest to.
  New York City            census blocks, kept inside the city's own neighborhood tabulation areas; its parks come along too
  Westchester, Long Island census blocks, kept inside each village or hamlet
  everywhere else          census block groups, cut to the city limits
Run last: it adds "b" (shapes) and "g" (parks) to each state's file, and moves places to the neighborhood they are really in.
  python borders.py <folder with the downloads listed in README> <public/data> [state codes] [new: only cities without shapes]"""
import collections, glob, json, os, sys
import numpy as np, shapefile, shapely
from shapely.geometry import shape
from scipy.spatial import cKDTree
SRC, OUT = (sys.argv + ['', ''])[1:3]
AREA = {'westchester-ny': ['36119'], 'long-island-ny': ['36059', '36103']}
FIPS = dict(zip('01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56'.split(), 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()))
def read(name): return shapefile.Reader(f'{SRC}/{name}.zip')
def poly(g): return shapely.set_precision(shapely.make_valid(g), 1e-6)

def assign(units, groups, hoods, lat, wards=None):
    """Which neighborhood each piece belongs to. Neighborhoods compete only with others in the same group, where there are any.
    With wards (boroughs), a neighborhood in the same ward but outside the group still wins if it is much closer."""
    k = np.cos(np.radians(lat)); H = np.array([[h[2], h[1]] for h in hoods]); P = shapely.points(H); tree = shapely.STRtree(units)
    inside = collections.defaultdict(list)
    for h, u in zip(*tree.query(P, 'intersects')): inside[u].append(int(h))
    home = {}
    for h in range(len(H)):  # a point in the water or a park still belongs to the closest piece
        home[h] = next((u for u in inside if h in inside[u]), None)
        if home[h] is None: home[h] = int(tree.nearest(P[h])); inside[home[h]].append(h)
    rivals = collections.defaultdict(list)
    for h, u in home.items(): rivals[groups[u]].append(h)
    near = {g: (cKDTree(H[i] * [k, 1]), i) for g, i in [*((g, i) for g, i in rivals.items() if g is not None), (None, list(range(len(H))))]}
    C = shapely.get_coordinates(shapely.centroid(units)) * [k, 1]; parts = [[] for _ in H]; whole = {}
    for u, geom in enumerate(units):
        mine = sorted(set(inside.get(u, [])))
        if len(mine) > 1:  # one piece, several neighborhoods: split it down the middle
            v = shapely.voronoi_polygons(shapely.MultiPoint(H[mine]), extend_to=geom)
            for cell in v.geoms:
                h = next(h for h in mine if cell.intersects(P[h])); parts[h].append(poly(geom.intersection(cell)))
        elif mine: parts[mine[0]].append(geom)
        else:
            g = groups[u]
            if g is not None and g not in near:  # a named area we have no neighborhood for joins its neighbor whole
                if g not in whole: whole[g] = int(near[None][0].query(np.mean([C[i] for i in range(len(units)) if groups[i] == g], axis=0))[1])
                parts[whole[g]].append(geom); continue
            t, ix = near[g if g in near else None]; d, i = t.query(C[u]); h = ix[int(i)]
            if wards and g in near:
                far, j = near[None][0].query(C[u]); j = int(j)
                if far < d * .65 and wards[j] == wards[h]: h = j
            parts[h].append(geom)
    return [shapely.union_all(p, grid_size=1e-6) if p else shapely.Polygon() for p in parts]

def solid(g): return shapely.MultiPolygon([p for p in shapely.get_parts(g) if p.geom_type == 'Polygon'] if g.geom_type != 'Polygon' else [g])
def pack(g):
    out, polys = [], [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 0]
    if not polys: return []
    big = max(p.area for p in polys)
    for p in sorted(polys, key=lambda p: -p.area):
        if p.area < big * .004: continue  # specks
        for r in [p.exterior, *(i for i in p.interiors if shapely.Polygon(i).area > big * .004)]:
            c = np.round(np.array(r.coords)[:-1] * 1e5).astype(int)
            if len(c) > 2: out.append([int(v) for v in np.vstack([c[:1], np.diff(c, axis=0)]).ravel()])
    return out

def shapes(shp, hoods, tol): return [solid(g) for g in shapely.coverage_simplify([shapely.set_precision(solid(g), 1e-6) for g in shp], tol)]

def newyork(c):
    nta = [(shape(f['geometry']), f['properties']) for f in json.load(open(f'{SRC}/nta.json'))['features']]
    code = {p['nta2020']: p for _, p in nta}
    units, groups = [], []
    for f in json.load(open(f'{SRC}/nycb.json'))['features']:
        n = f['properties'].get('nta2020') or f['properties'].get('ntacode')
        units.append(poly(shape(f['geometry']))); groups.append(n)
    if not any(groups):  # older copies of the block file don't name the area
        t = shapely.STRtree([g for g, _ in nta]); ids = [p['nta2020'] for _, p in nta]
        groups = [None] * len(units)
        for u, i in zip(*t.query(shapely.point_on_surface(units), 'intersects')): groups[u] = ids[i]
    open_ = {k for k, p in code.items() if p['ntatype'] in ('9', '7')}; other = {k for k, p in code.items() if p['ntatype'] in ('5', '6', '8')}
    land = [i for i, g in enumerate(groups) if g not in open_]
    shp = assign([units[i] for i in land], [groups[i] for i in land], c['h'], 40.7, [h[3] for h in c['h']])
    parks = [(code[k], poly(shapely.union_all([units[i] for i, g in enumerate(groups) if g == k], grid_size=1e-6))) for k in sorted(open_)]
    every = shapes([*shp, *(g for _, g in parks)], None, .00016)  # together, so a park and the streets around it share an edge
    return every[:len(shp)], [[p['ntaname'].split('-')[0].split(' (')[0], *pack(g)] for (p, _), g in zip(parks, every[len(shp):]) if g.area > 1.5e-5]

def counties(cid, c):
    pl = read('place'); P = [poly(shape(s.__geo_interface__)) for s in pl.shapes()]; T = shapely.STRtree(P); units = []
    shore = [poly(shape(s.shape.__geo_interface__)) for s in read('county').iterShapeRecords() if s.record['GEOID'] in AREA[cid]]
    for f in AREA[cid]:
        for s in read('b' + f).iterShapeRecords():
            if s.record['ALAND20'] > 0: units.append(poly(shape(s.shape.__geo_interface__)))
    groups = [None] * len(units)
    for u, i in zip(*T.query(shapely.point_on_surface(units), 'intersects')): groups[u] = int(i)
    shp = assign(units, groups, c['h'], 40.9); shore = shapely.union_all(shore, grid_size=1e-6)
    return shapes([poly(g.intersection(shore)) for g in shp], None, .0004), []

if __name__ == '__main__':
    only = [a for a in sys.argv[3:] if a != 'new']; fresh = 'new' in sys.argv; total = moved = blank = 0; bg = None
    for path in sorted(glob.glob(f'{OUT}/??.json')):
        st = os.path.basename(path)[:2]
        if only and st not in only: continue
        data = json.load(open(path))
        if fresh and all(c.get('b') for c in data.values()): continue
        if bg is None:
            r = read('usbg'); bg = collections.defaultdict(list)
            for i, rec in enumerate(r.iterRecords(fields=['STATEFP', 'ALAND'])):
                if rec['ALAND'] > 0 and rec['STATEFP'] in FIPS: bg[FIPS[rec['STATEFP']]].append(i)
        geo = tree = None
        for cid, c in data.items():
            if fresh and c.get('b'): continue
            parks = []
            if cid == 'new-york-ny': shp, parks = newyork(c)
            elif cid in AREA: shp, parks = counties(cid, c)
            else:
                if geo is None: geo = [poly(shape(r.shape(i).__geo_interface__)) for i in bg[st]]; tree = shapely.STRtree(geo)
                rings = [shapely.make_valid(shapely.Polygon(np.array(o).reshape(-1, 2) / 1e4)) for o in c['o'] if len(o) > 5]
                lim = poly(shapely.union_all(rings)) if rings else shapely.box(*(np.array([[h[2], h[1]] for h in c['h']]).min(0) - .02), *(np.array([[h[2], h[1]] for h in c['h']]).max(0) + .02))
                cut = [g for g in (solid(poly(geo[i].intersection(lim))) for i in tree.query(lim, 'intersects')) if g.area > 1e-8]
                if not cut: c.pop('b', None); blank += len(c['h']); continue
                shp = shapes(assign(cut, [None] * len(cut), c['h'], c['h'][0][1]), None, .00022)
            c['b'] = [pack(g) for g in shp]; c.pop('g', None)
            if parks: c['g'] = parks
            blank += sum(not b for b in c['b']); total += len(shp)
            if not c['p']: continue
            t = shapely.STRtree(shp); left = collections.Counter(p[4] for p in c['p'])
            for i, h in zip(*t.query(shapely.points([[p[3], p[2]] for p in c['p']]), 'intersects')):
                p, h = c['p'][i], int(h)
                if p[4] != h and left[p[4]] > 1: left[p[4]] -= 1; left[h] += 1; p[4] = h; moved += 1
            walks = collections.Counter(w[2] for w in c.get('w', []))
            for i, h in enumerate(c['h']): h[4] = left[i] + walks[i]
        json.dump(data, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(total, 'neighborhood shapes,', blank, 'without one,', moved, 'places moved to the neighborhood they are in')
