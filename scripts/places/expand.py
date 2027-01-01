"""Expand the existing Locus catalog with Overture restaurants and sports venues.
Run after the base build: python scripts/places/expand.py public/data raw/pl.parquet
Also accepts a directory of flattened Overture Parquet extracts. Requires pyarrow, shapely 2 and numpy.
Keeps baseline IDs, neighborhood links, and curated entries, with no per-cuisine or neighborhood limit.
"""
import json, math, re, sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq
import shapely as geo

from ids import pid, slug
from labels import verdict, NOT_A_STOP
from kinds import K, tidy
from chains import chain, paperwork, prune

out, source = map(Path, sys.argv[1:3])
index = json.loads((out / 'index.json').read_text())
kinds = {tuple(k): i for i, k in enumerate(index['kinds'])}
states = {s: json.loads((out / (s + '.json')).read_text()) for s in sorted({c[2] for c in index['cities']})}
cities = {c: d for state in states.values() for c, d in state.items()}
# One spatial index over the exact same boundary rings used on the map.
polys, keys = [], []
for city, data in cities.items():
    for h, rings in enumerate(data['b']):
        for ring in rings:
            if len(ring) >= 6:
                polys.append(geo.Polygon(np.cumsum(np.array(ring).reshape(-1, 2), axis=0) / 1e5))
                keys.append((city, h))
tree = geo.STRtree(polys)
extra = defaultdict(list)
food_types = {k for k, (cat, kind) in K.items() if cat == 'food' and kind not in ('dessert','bakery')}
columns = ['names.primary','taxonomy.primary','confidence','operating_status','addresses.list.element.freeform','bbox.xmin','bbox.ymin']
def read_rows(path):
    for batch in pq.ParquetFile(path).iter_batches(columns=columns):
        import pyarrow as pa
        t = pa.Table.from_batches([batch]).flatten().flatten()
        typ = t['taxonomy.primary']
        use = pc.or_(pc.is_in(typ, value_set=pa.array(list(food_types))), pc.match_substring_regex(typ, r'_restaurant$|_stadium$|^stadium_arena$|^sports_arena$'))
        t = t.filter(pc.and_(use, pc.greater_equal(t['confidence'], .75)))
        t = t.filter(pc.equal(t['operating_status'], 'open'))
        if not len(t): continue
        x, y = np.round(t['bbox.xmin'].to_numpy().astype(float), 5), np.round(t['bbox.ymin'].to_numpy().astype(float), 5)
        rows, shapes = tree.query(geo.points(x, y), predicate='within')
        names, types, addresses, scores = (t[col].to_pylist() for col in ['names.primary','taxonomy.primary','addresses','confidence'])
        used = set()
        for j, shape in zip(rows, shapes):
            if j in used or not names[j]: continue
            used.add(j)
            city, h = keys[shape]
            name = tidy(names[j]).strip()
            address = ((addresses[j] or [{}])[0] or {}).get('freeform') or ''
            kind = types[j]
            stadium = kind.endswith('_stadium') or kind in ('stadium_arena', 'sports_arena')
            address = ' '.join(address.split())
            if NOT_A_STOP.search(name) or re.search('upholstery|funeral home|aquarium service', name, re.I): continue
            if not stadium and chain(name, city.rsplit('-', 1)[1].upper()): continue
            if stadium and (not address or 'novacare' in address.lower()): continue
            if not name or re.search(r'\b(permanently closed|parking lot|ticket office|concession stand)\b', name, re.I): continue
            if stadium and (scores[j] < .85 or re.search(r'(?i)game at|high school|original home|suite|parking|concession|youth|practice|bleachers| vs | vip |experience center|security gate|station|novacare', name)): continue
            if stadium and not re.search(r'\b(?:stadium|field|park|ballpark|coliseum|arena|dome|garden|pavilion|center|centre|bowl|speedway|complex|grounds)\b', name, re.I): continue
            label = ''
            if stadium:
                if city == 'philadelphia-pa' and name == 'Wells Fargo Center': name = 'Xfinity Mobile Arena'
                category = ('landmarks','stadium')
            else:
                category = K.get(kind, ('food','dinner'))
                if kind.endswith('_restaurant'):
                    label = kind[:-11].replace('_',' ').title().replace(' And ', ' and ')
                    if label in ('Dim Sum','Cantonese','Sichuan','Shanghainese','Fujian','Hunan','Szechuan'): label = 'Chinese'
                    if label in ('South Indian','North Indian'): label = 'Indian'
                    if label == 'Texmex': label = 'Tex-Mex'
                    if label in ('Theme','Pop Up','Live and Raw Food','Wok'): label = ''
            if not stadium and paperwork(name, label): continue
            corrected = verdict(name, *category)
            if corrected is False: continue
            if corrected and (category[0], corrected) in kinds: category = (category[0], corrected)
            if category == ('food','dinner') and re.search(' pizzeria$',name,re.I): category = ('food','pizza')
            if category == ('food','sushi') and re.search(' ramen$',name,re.I): category = ('food','noodles')
            extra[city].append((scores[j], [name,kinds[category],float(y[j]),float(x[j]),h,address,label]))

for path in sorted(source.glob('*.parquet')) if source.is_dir() else [source]:
    read_rows(path)

def key(name):
    return slug(re.sub(r'^the ', '', name.lower())).replace('-', '') or name.casefold()

def save(path, obj):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')))
    temp.replace(path)

counts = {}
for row in index['cities']:
    city = row[0]
    d = cities[city]
    existing = defaultdict(list)
    ids = set()
    for j, p in enumerate(d['p']):
        existing[key(p[0])].append((p, j))
        ids.add(pid(city, p))
    for p in d.get('w', []):
        ids.add(pid(city, [p[0], 0, p[6][0]/1e5, p[6][1]/1e5]))
    additions, labels = [], {}
    for score, p in sorted(extra[city], key=lambda pair: (-pair[0],pair[1])):
        matches = existing[key(p[0])]
        if index['kinds'][p[1]][1] == 'stadium' and any(index['kinds'][q[1]][1] == 'stadium' for q, _ in matches): continue
        other = next(((q,j) for q,j in matches if (q[2]-p[2])**2 + ((q[3]-p[3])*math.cos(math.radians(p[2])))**2 < .001**2 or (p[5] and q[5].casefold()==p[5].casefold())), None)
        if other:
            q,j = other
            if j is not None and p[6] and index['kinds'][q[1]][0]=='food': labels.setdefault(j, p[6])
            continue
        ident = pid(city,p)
        if ident in ids: continue
        ids.add(ident)
        matches.append((p,None))
        additions.append(p)
    row[7] += len(additions) - len(d.get('r', []))
    if additions: d['r'] = additions
    else: d.pop('r', None)
    if labels: d['cuisines'] = labels
    else: d.pop('cuisines', None)
    counts[city] = len(additions)
prune(index, cities, out)
for state, data in states.items(): save(out / (state+'.json'), data)
save(out / 'index.json', index)
print('Added',sum(counts.values()),'in',sum(bool(n) for n in counts.values()),'cities. Top:',sorted(counts.items(),key=lambda x:-x[1])[:8])
