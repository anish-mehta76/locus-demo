"""Well-known places in every city outside the New York area, from Wikidata: raw/famous.json. Picks up where it left off if stopped.
  python famous_pull.py <public/data>      (raw/boxes.json from cities.py is included when it's there)"""
import glob, json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor as T
import numpy as np
OUT, T0 = sys.argv[1], time.time(); AGENT = {'User-Agent': 'city-guide-data-build/1.0'}
Q = '''SELECT ?i ?c ?n (GROUP_CONCAT(DISTINCT ?t;separator="|") AS ?ty) (SAMPLE(?e) AS ?end) (SAMPLE(?en) AS ?wiki) WHERE {
SERVICE wikibase:box {?i wdt:P625 ?c. bd:serviceParam wikibase:cornerSouthWest "Point(%f %f)"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(%f %f)"^^geo:wktLiteral.}
?i wikibase:sitelinks ?n. FILTER(?n>=4) ?en schema:about ?i; schema:isPartOf <https://en.wikipedia.org/>. ?i wdt:P31 ?t. OPTIONAL{?i wdt:P576|wdt:P3999|wdt:P582 ?e}} GROUP BY ?i ?c ?n'''
def q(s):
    for k in range(6):
        try:
            r = urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': s}).encode(), headers={'Accept': 'application/json', **AGENT})
            return json.load(urllib.request.urlopen(r, timeout=70))['results']['bindings']
        except Exception as e: err = e; time.sleep(int(getattr(e, 'headers', None) and e.headers.get('Retry-After') or 3 + 6 * k))
    raise err
boxes = {}
for f in glob.glob(f'{OUT}/??.json'):
    for cid, c in json.load(open(f)).items():
        if cid in ('new-york-ny', 'westchester-ny', 'long-island-ny') or not c['p']: continue
        a = np.array([[p[3], p[2]] for p in c['p']]); lo, hi = np.percentile(a, 2, 0) - .015, np.percentile(a, 98, 0) + .015; boxes[cid] = [*lo, *hi]
if os.path.exists('raw/boxes.json'):
    for b in json.load(open('raw/boxes.json')): boxes['box' + ','.join(map(str, b))] = b
path = 'raw/famous.json'; done = json.load(open(path)) if os.path.exists(path) else {'boxes': {}, 'types': {}}
todo = [k for k in boxes if k not in done['boxes']]; print(len(boxes), 'areas,', len(todo), 'to ask for', flush=True)
def go(k):
    g = lambda x, a: x.get(a, {}).get('value')
    return k, [[g(x, 'i').split('/')[-1], urllib.parse.unquote(g(x, 'wiki').split('/wiki/')[1]).replace('_', ' '), g(x, 'c'), int(g(x, 'n')), [t.split('/')[-1] for t in g(x, 'ty').split('|')], bool(g(x, 'end'))] for x in q(Q % tuple(boxes[k]))]
with T(5) as e:
    for i, (k, r) in enumerate(e.map(go, todo)):
        done['boxes'][k] = r
        if i % 50 == 49: json.dump(done, open(path, 'w')); print(i + 1, round(time.time() - T0), flush=True)
json.dump(done, open(path, 'w'))
ts = sorted({t for r in done['boxes'].values() for x in r for t in x[4]} - set(done['types']))
def lab(c): return q('SELECT ?t ?tLabel WHERE {VALUES ?t {%s} SERVICE wikibase:label {bd:serviceParam wikibase:language "en".}}' % ' '.join('wd:' + x for x in c))
with T(4) as e:
    for r in e.map(lab, [ts[i:i + 300] for i in range(0, len(ts), 300)]):
        for x in r: done['types'][x['t']['value'].split('/')[-1]] = x['tLabel']['value']
json.dump(done, open(path, 'w')); print(sum(map(len, done['boxes'].values())), 'entries,', len(done['types']), 'types', round(time.time() - T0))
