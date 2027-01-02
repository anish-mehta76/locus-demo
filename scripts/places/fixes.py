"""Hand corrections from fixes.json, put back after every rebuild: pins that were wrong, kinds a rule can't work out, rows that aren't
places to go, and venues the source lacks. Each entry in `add` says where its pin was checked. Safe to run again. Run after labels.py.
  python3 fixes.py <public/data>"""
import json, re, sys
from collections import Counter
from pathlib import Path
from catalog import Catalog
from ids import pid

FIXES = json.loads(Path(__file__).with_name('fixes.json').read_text())
def hood(d, name):
    """The neighborhood by name. They can change in a rebuild, so a missing one stops here and not in the app."""
    at = next((i for i, h in enumerate(d['h']) if h[0] == name), None)
    if at is None: raise SystemExit(f'No neighborhood called {name}: pick another in fixes.json')
    return at

def apply(catalog):
    done = Counter()
    for city, rows in FIXES['pin'].items():
        d = catalog.cities[city]
        for name, (lat, lng, where, address) in rows.items():
            for p in d['p']:
                if p[0] == name and (p[2], p[3]) != (lat, lng):
                    catalog.rehood(city, p, hood(d, where)); catalog.change(city, p, at=(lat, lng)); p[5] = address; done['pinned again'] += 1
    for city, rows in FIXES['renamed'].items():  # a place that changed its name, and moved or set new hours with it
        d = catalog.cities[city]
        for name, new in rows.items():
            for p in d['p']:
                if p[0] != name: continue
                catalog.rehood(city, p, hood(d, new['hood'])); catalog.change(city, p, name=new['name'], at=(new['lat'], new['lng'])); p[5] = new['address']
                p[6:] = [p[6] if len(p) > 6 else 0, new['hours']]; done['renamed'] += 1
    for city, rows in FIXES['kind'].items():
        for p in catalog.cities[city]['p'] + catalog.cities[city].get('r', []):
            if p[0] in rows and p[1] != (k := catalog.kind_ix(*rows[p[0]])): p[1] = k; catalog.touched.add(city); done['another kind'] += 1
    anywhere = re.compile(FIXES['out_anywhere'], re.I)
    for city, d in catalog.cities.items():
        names, shut = set(FIXES['out'].get(city, [])), set(FIXES['gone'].get(city, []))
        for part in 'pr':
            rows = [j for j, p in enumerate(d.get(part, [])) if p[0] in shut or p[0] in names and not (catalog.kind(p)[0] in ('food', 'drinks')) or catalog.kind(p)[1] == 'stadium' and anywhere.search(p[0])]
            done['taken out'] += len(rows); catalog.take_out(city, part, rows)
    for v in FIXES['add']:
        d = catalog.cities[v['city']]
        if any(p[0] == v['name'] and catalog.kind(p)[1] == v['kind'][1] for part in 'pr' for p in d.get(part, [])): continue
        row = [v['name'], catalog.kind_ix(*v['kind']), v['lat'], v['lng'], hood(d, v['hood']), v['address']]
        # In town it's one of the sights. Further out it's only worth the trip for a game, so it doesn't count toward knowing a neighborhood.
        if v.get('fame'): catalog.add(v['city'], 'p', [*row, v['fame']])
        else: catalog.add(v['city'], 'r', [*row, ''])
        done['added'] += 1
    return done

if __name__ == '__main__':
    catalog = Catalog(sys.argv[1]); print(dict(apply(catalog)), file=sys.stderr); catalog.save()
