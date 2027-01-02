"""The finished files in public/data, for the scripts that correct them: read them, change or take out rows, and write them back with
every count, cuisine tag and old id still right.

  python3 catalog.py <old public/data> <new public/data>    after a rebuild: keeps whatever the old files had and the new ones lack under `x`

A row that's taken out isn't forgotten. It goes under `x` in its city's file, where src/data/index.ts can find it by id for anyone who
saved it, and nothing else looks. A row that only changed its name or pin gets a new id, so the old one goes in moved.json."""
import json, sys
from collections import Counter
from pathlib import Path
from ids import pid

def write(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    temp.replace(path)

class Catalog:
    def __init__(self, root):
        self.root = Path(root)
        self.index = json.loads((self.root / 'index.json').read_text())
        self.kinds = [tuple(k) for k in self.index['kinds']]
        self.state_of = {c[0]: c[2] for c in self.index['cities']}
        self.states = {s: json.loads((self.root / f'{s}.json').read_text()) for s in sorted(set(self.state_of.values()))}
        self.cities = {c: d for s in self.states.values() for c, d in s.items()}
        self.moved = {}
        self.touched = set()

    def kind(self, p): return self.kinds[p[1]]
    def kind_ix(self, category, kind):
        if (category, kind) not in self.kinds: self.kinds.append((category, kind))
        return self.kinds.index((category, kind))

    def take_out(self, city, part, rows, instead=None):
        """`rows` are positions in p or r. `instead` gives a place that stands in for one: its id takes over."""
        if not rows: return
        d, rows, instead = self.cities[city], set(rows), instead or {}
        self.touched.add(city)
        gone = d.setdefault('x', [])
        for j in rows:
            p = d[part][j]
            if j in instead: self.moved[pid(city, p)] = instead[j]
            else: gone.append(p[:5])
            if part == 'p': d['h'][p[4]][4] -= 1
        if part == 'p' and d.get('cuisines'):  # these go by position
            new = {old: i for i, old in enumerate(j for j in range(len(d['p'])) if j not in rows)}
            d['cuisines'] = {str(new[int(j)]): v for j, v in d['cuisines'].items() if int(j) in new}
            if not d['cuisines']: del d['cuisines']
        d[part] = [p for j, p in enumerate(d[part]) if j not in rows]
        if part == 'r' and not d['r']: del d['r']

    def change(self, city, p, name=None, at=None):
        """A better name or pin, and the new id that comes with it."""
        was = pid(city, p); self.touched.add(city)
        if name: p[0] = name
        if at: p[2], p[3] = at
        self.moved[was] = pid(city, p)

    def add(self, city, part, row):
        """At the end, so nothing that goes by position shifts."""
        d = self.cities[city]; d.setdefault(part, []).append(row); self.touched.add(city)
        if part == 'p': d['h'][row[4]][4] += 1

    def rehood(self, city, p, hood):
        h = self.cities[city]['h']; h[p[4]][4] -= 1; h[hood][4] += 1; p[4] = hood; self.touched.add(city)

    def save(self):
        links = json.loads((self.root / 'moved.json').read_text())
        links['places'].update(self.moved)
        known = {}
        def live(i):
            c = i.split('~')[0]
            if c not in known: known[c] = {pid(c, p) for part in 'pr' for p in self.cities[c].get(part, [])} if c in self.cities else set()
            return i in known[c]
        for a in list(links['places']):  # follow a place that moved twice to where it is now
            b, seen = links['places'][a], {a}
            while not live(b) and b in links['places'] and b not in seen: seen.add(b); b = links['places'][b]
            links['places'][a] = b
        links['places'] = {a: b for a, b in links['places'].items() if a != b and not live(a)}
        write(self.root / 'moved.json', links)
        for c in self.touched:
            d = self.cities[c]; rows = {pid(c, p): p for p in d.get('x', [])}
            rows = [p for i, p in rows.items() if not live(i) and i not in links['places']]
            if rows: d['x'] = sorted(rows, key=lambda p: (p[0], p[2], p[3]))
            else: d.pop('x', None)
        for row in self.index['cities']:
            if row[0] in self.touched: d = self.cities[row[0]]; row[7] = sum(h[4] for h in d['h']) + len(d.get('r', []))
        for s in {self.state_of[c] for c in self.touched}: write(self.root / f'{s}.json', self.states[s])
        self.index['kinds'] = self.kinds
        write(self.root / 'index.json', self.index)
        for path in self.root.glob('about-*.json'):
            c = path.stem[6:]
            if c not in self.touched: continue
            about = json.loads(path.read_text()); was = about['p']; out = {pid(c, p) for p in self.cities[c].get('x', [])}
            about['p'] = {self.moved.get(i, i): v for i, v in was.items() if i not in out}
            if about['p'] != was: write(path, about)

def keep_old(old, new):
    """A rebuild writes the city files afresh. Anything in the old ones that isn't there any more, and hasn't moved, is still saved by someone."""
    moved = json.loads((new.root / 'moved.json').read_text())['places']; kept = 0
    for c, d in new.cities.items():
        if c not in old.cities: continue
        was, names = old.cities[c], [h[0] for h in d['h']]
        have = {pid(c, p) for part in 'prx' for p in d.get(part, [])}
        for p in (p for part in 'prx' for p in was.get(part, [])):
            if pid(c, p) in have or pid(c, p) in moved: continue
            at = names.index(was['h'][p[4]][0]) if was['h'][p[4]][0] in names else min(range(len(names)), key=lambda i: (d['h'][i][1] - p[2]) ** 2 + (d['h'][i][2] - p[3]) ** 2)
            d.setdefault('x', []).append([p[0], new.kind_ix(*old.kind(p)), p[2], p[3], at]); new.touched.add(c); kept += 1
    return kept

if __name__ == '__main__':
    old, new = Catalog(sys.argv[1]), Catalog(sys.argv[2])
    print(keep_old(old, new), 'rows kept for people who saved them'); new.save()
