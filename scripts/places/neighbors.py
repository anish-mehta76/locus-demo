"""Canada, Mexico and nearby land for the flight map, with the Great Lakes cut out. Natural Earth, public domain.
python neighbors.py <folder with ne_50m_lakes.json and ne_50m_admin_0_countries.json> <out.json>"""
import json, sys, shapely
from shapely.geometry import box, shape
src, out = sys.argv[1:]
lakes = shapely.unary_union([shape(f['geometry']) for f in json.load(open(f'{src}/ne_50m_lakes.json'))['features'] if f['properties'].get('name') in ('Lake Superior', 'Lake Michigan', 'Lake Huron', 'Lake Erie', 'Lake Ontario')]).buffer(.02)
near, rings = {'Canada', 'Mexico', 'Cuba', 'Bahamas', 'Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Jamaica', 'Haiti', 'Dominican Rep.', 'Greenland'}, []
for f in json.load(open(f'{src}/ne_50m_admin_0_countries.json'))['features']:
    if f['properties']['NAME'] not in near: continue
    g = shapely.make_valid(shape(f['geometry'])).difference(lakes)
    parts = [(shapely.intersection(g, box(-180, 5, -10, 60)).simplify(.05), .06), (shapely.intersection(g, box(-180, 60, -10, 84)).simplify(.25), 3)]
    for part, least in parts:
        for p in getattr(part, 'geoms', [part]):
            if p.geom_type != 'Polygon' or p.area < least: continue
            c = list(p.exterior.coords); c = c[::-1] if p.exterior.is_ccw else c  # d3 wants clockwise
            rings.append([[[round(x, 2), round(y, 2)] for x, y in c]])
s = json.dumps({'type': 'MultiPolygon', 'coordinates': rings}, separators=(',', ':')); open(out, 'w').write(s); print(len(rings), len(s))
