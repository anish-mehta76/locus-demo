"""Better pins mean new ids. Matches places in the old data to the same places in the new data, so saved
check-ins, rankings and home neighborhoods carry over. Adds to <new>/moved.json; never drops an old entry.
  python3 moved.py <old public/data> <new public/data>"""
import json, math, os, re, sys, unicodedata
OLD, NEW = sys.argv[1:3]

def hash01(s):  # same as src/data/hash.ts
    u, b, M = 2166136261, s.encode('utf-16-le'), 0xffffffff
    for i in range(0, len(b), 2): u = ((u ^ (b[i] | b[i + 1] << 8)) * 16777619) & M
    u = ((u ^ (u >> 15)) * 2246822507) & M
    u = ((u ^ (u >> 13)) * 3266489909) & M
    return (u ^ (u >> 16)) / 4294967296
def num(x): return str(int(x)) if x == int(x) else repr(x)
def base36(n):
    s = ''
    while n: s, n = '0123456789abcdefghijklmnopqrstuvwxyz'[n % 36] + s, n // 36
    return s or '0'
def pid(c, p): return f'{c}~{base36(math.floor(hash01(p[0] + num(p[2]) + num(p[3])) * 36 ** 6))}'
def slug(s):
    s = re.sub(r'[\u0300-\u036f’\']', '', unicodedata.normalize('NFD', s.lower()))
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s))
def hoods(c, f):
    taken, out = set(), []
    for h in f['h']:
        k = slug(h[0])
        if k in taken: k += '-' + slug(h[3] or 'b')
        taken.add(k); out.append((f'{c}:{k}', h[1], h[2]))
    return out
def words(n): return frozenset(w for w in slug(n).split('-') if w not in ('the', 'of', 'and', 'at', 'new', 'york', 'nyc', 'restaurant', 'inc', 'llc'))
def km(a, b, c, d): return math.hypot(a - c, (b - d) * math.cos(math.radians(a))) * 111.2

old, new = (json.load(open(f'{d}/NY.json')) for d in (OLD, NEW)); town = json.load(open(f'{NEW}/index.json')).get('moved', {})
path = f'{NEW}/moved.json'; have = json.load(open(path)) if os.path.exists(path) else {'places': {}, 'hoods': {}}
fresh = {c: [(pid(c, p), words(p[0]), p[2], p[3]) for p in new[c]['p']] for c in {*town.values(), 'new-york-ny'}}
kept = lost = 0
for c in {*town, 'new-york-ny'} & set(old):
    to = town.get(c, c); ids = {x[0] for x in fresh[to]}
    for p in old[c]['p']:
        i, w = pid(c, p), words(p[0])
        if i in ids: kept += 1; continue
        near = [(km(p[2], p[3], a, b), j) for j, v, a, b in fresh[to] if w and v and (w <= v or v <= w) and abs(a - p[2]) < .01 and abs(b - p[3]) < .013]
        if near and min(near)[0] < .5: have['places'][i] = min(near)[1]
        else: lost += 1
    if c != to:
        H = hoods(to, new[to])
        for i, a, b in hoods(c, old[c]): have['hoods'][i] = min(H, key=lambda h: km(a, b, h[1], h[2]))[0]
# An entry from an earlier update may point at a place that has moved again.
for i, j in have['places'].items(): have['places'][i] = have['places'].get(j, j)
json.dump(have, open(path, 'w'), separators=(',', ':'), sort_keys=True)
print(kept, 'unchanged,', len(have['places']), 'carried over,', lost, 'no longer listed,', len(have['hoods']), 'neighborhoods')
