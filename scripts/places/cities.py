"""Which cities to build, and their edges. Overture has no outline for some cities: those that are also a county (San Francisco,
Denver, Baltimore) and many places without a government of their own (Paradise, Nevada, where the Las Vegas Strip is). The Census has those.
  python cities.py <public/data>   lists the cities that aren't in the app yet and saves where they are to raw/boxes.json, for pull.py"""
import json, os, re, sys
import numpy as np, pandas as pd, pyarrow.parquet as pq, shapefile, shapely
from shapely.geometry import shape
BORO = {'Brooklyn', 'Queens', 'Manhattan', 'The Bronx', 'Staten Island'}
ALSO = {('Annapolis', 'US-MD'), ('Charlottesville', 'US-VA'), ('Hoboken', 'US-NJ')}  # small, but people go
# Small towns beside a top 100 university (U.S. News national universities, 2027). The other schools' towns are big enough to be in anyway.
COLLEGE = {('Princeton', 'US-NJ'), ('Hanover', 'US-NH'), ('Ithaca', 'US-NY'), ('University City', 'US-MO'), ('Decatur', 'US-GA'), ('Urbana', 'US-IL'), ('Radnor', 'US-PA'),  # Radnor: Villanova
  ('Goleta', 'US-CA'), ('Isla Vista', 'US-CA'), ('College Park', 'US-MD'), ('Blacksburg', 'US-VA'), ('Williamsburg', 'US-VA'), ('State College', 'US-PA'), ('West Lafayette', 'US-IN'),
  ('Coral Gables', 'US-FL'), ('Amherst', 'US-MA'), ('East Lansing', 'US-MI'), ('Binghamton', 'US-NY'), ('Storrs', 'US-CT'), ('Clemson', 'US-SC'), ('Golden', 'US-CO'), ('Malibu', 'US-CA'),
  ('University Park', 'US-TX'), ('Elon', 'US-NC')}
ALSO |= COLLEGE
plain = lambda s: re.sub(r'[^a-z]', '', re.sub(r'^st\.? ', 'saint ', s.lower()))
def tight(g):
    """Leaves out far-off specks, like the Farallon Islands, which belong to San Francisco."""
    parts = [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon']; big = max(parts, key=lambda p: p.area)
    return shapely.MultiPolygon([p for p in parts if p.distance(big) < .15 or p.area > big.area * .2])
def census(rows):
    want = {plain(r.n) for r in rows.itertuples()}; found = {}
    for s in shapefile.Reader('borders/usplace.zip').iterShapeRecords():
        if plain(s.record['NAME']) in want: found.setdefault((plain(s.record['NAME']), 'US-' + s.record['STUSPS']), []).append(s)
    out = {}
    for r in rows.itertuples():
        near = [g for g in (shapely.make_valid(shape(s.shape.__geo_interface__)) for s in found.get((plain(r.n), r.region), [])) if g.distance(shapely.Point(r.x, r.y)) < .1]
        if near: out[r.id] = tight(min(near, key=lambda g: g.distance(shapely.Point(r.x, r.y))))
    return out
def choose(us, have=None):
    """`have`: (name, state) of cities already in the app, to get only the others. New York State is left out then, except places in ALSO, since metro.py covers it."""
    loc = us[(us.subtype == 'locality') & us.population.notna() & us.region.notna() & ~((us.region == 'US-NY') & us.n.isin(BORO))].sort_values('population', ascending=False).drop_duplicates(['n', 'region'])
    loc = loc[~loc.n.str.contains(r'Township|Charter|County|Town of|CDP|Unorganized', na=True)]
    also = loc[[k in ALSO for k in zip(loc.n, loc.region)]]
    pick = pd.concat([loc[loc.population > 50000], loc.groupby('region').head(3), also]).drop_duplicates('id').sort_values('population', ascending=False)
    if have is not None: pick = pick[[(n, r[3:]) not in have and (r != 'US-NY' or (n, r) in ALSO) for n, r in zip(pick.n, pick.region)]]
    geom = {}
    if os.path.exists('raw/area.parquet'):
        a = pq.read_table('raw/area.parquet').to_pandas(); geom = {i: shapely.make_valid(shapely.from_wkb(g)) for i, g in zip(a.division_id, a.geometry) if i in set(pick.id)}
    geom |= census(pick[~pick.id.isin(geom)])
    lost = pick[~pick.id.isin(geom)]
    if len(lost): print('no outline anywhere:', ', '.join(f'{r.n} {r.region[3:]}' for r in lost.itertuples()))
    pick = pick[pick.id.isin(geom)].reset_index(drop=True)
    return pick, [geom[i] for i in pick.id]
def divisions():
    d = pq.read_table('raw/div.parquet').to_pandas().rename(columns={'names.primary': 'n', 'bbox.xmin': 'x', 'bbox.ymin': 'y'}); return d[d.country == 'US']
def having(out): return {(c[1], c[2]) for c in json.load(open(f'{out}/index.json'))['cities']}
if __name__ == '__main__':
    pick, polys = choose(divisions(), having(sys.argv[1]))
    json.dump([[round(v, 4) for v in g.bounds] for g in polys], open('raw/boxes.json', 'w'))
    print(len(pick), 'to add:', ', '.join(f'{r.n} {r.region[3:]}' for r in pick.itertuples()))
