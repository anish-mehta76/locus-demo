"""Everything there is to say about a place beyond its name and pin, for the three New York areas.
Write-ups come from guide/<area>.txt, written by hand:  Name | about | highlight; highlight | tip   (Name@Hood where two share a name),
then after "== hoods":  Neighborhood | one line. Cuisines, websites, phones and the like come from OpenStreetMap.
  python3 about.py <raw folder made by metro_pull.py openstreetmap> <public/data>"""
import collections, json, os, re, sys
from ids import hoods, pid, slug
RAW, OUT = sys.argv[1:3]
HERE = os.path.dirname(os.path.abspath(__file__)); AREAS = ['new-york-ny', 'westchester-ny', 'long-island-ny']
data = json.load(open(f'{OUT}/NY.json')); kinds = json.load(open(f'{OUT}/index.json'))['kinds']
SKIP = {'the', 'of', 'and', 'at', 'new', 'york', 'nyc', 'restaurant', 'inc', 'llc', 'cafe', 'bar', 'grill', 'pizza', 'pizzeria', 'park', 's'}
def words(n): return frozenset(w for w in slug(n).split('-') if w not in SKIP) or frozenset(slug(n).split('-'))
# Only cuisines worth telling someone about. "Regional", "coffee_shop" and "sandwich" say no more than the kind does.
CUISINE = {x: x.replace('_', ' ').title() for x in 'italian chinese mexican american japanese thai indian seafood french korean mediterranean greek vietnamese latin_american caribbean spanish turkish peruvian middle_eastern dominican colombian georgian irish jamaican cuban ethiopian german polish russian ukrainian brazilian argentinian lebanese israeli persian afghan pakistani nepalese tibetan malaysian indonesian filipino taiwanese cantonese portuguese british belgian moroccan egyptian african west_african ecuadorian salvadoran puerto_rican venezuelan southern soul_food cajun tex-mex uzbek burmese kosher halal sichuan hawaiian austrian hungarian romanian balkan syrian yemeni sri_lankan bangladeshi haitian trinidadian guyanese senegalese australian scandinavian'.split()}
CUISINE.update({'barbecue': 'Barbecue', 'bbq': 'Barbecue', 'ramen': 'Ramen', 'bagel': 'Bagels', 'bubble_tea': 'Bubble tea', 'ice_cream': 'Ice cream', 'diner': 'Diner', 'steak_house': 'Steakhouse', 'tapas': 'Tapas', 'dim_sum': 'Dim sum', 'szechuan': 'Sichuan', 'iranian': 'Persian', 'arab': 'Middle Eastern', 'tex-mex': 'Tex-Mex', 'hotpot': 'Hot pot', 'chicken': 'Chicken', 'donut': 'Donuts', 'oysters': 'Oysters'})

osm = collections.defaultdict(list); cell = lambda a, b: (round(a * 500), round(b * 400))
for f in sorted(os.listdir(RAW)):
    if not f.startswith('osm_'): continue
    for e in json.load(open(f'{RAW}/{f}')):
        c = e.get('center', e)
        if 'lat' in c: osm[cell(c['lat'], c['lon'])].append((c['lat'], c['lon'], words(e['tags']['name']), e['tags']))
def match(p):
    w, (y, x) = words(p[0]), cell(p[2], p[3]); best = None
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for a, b, v, t in osm.get((y + i, x + j), []):
                d = ((a - p[2]) ** 2 + ((b - p[3]) * .757) ** 2) ** .5 * 111200
                if d < 130 and (w == v or (len(w & v) and (w <= v or v <= w) and d < 60)) and (not best or (w != v, d) < best[0]): best = ((w != v, d), t)
    return best and best[1]
def facts(t, cat):
    o = {}
    if cat in ('food', 'drinks'):
        c = [CUISINE[x] for x in re.split(r'[;,]\s*', t.get('cuisine', '').lower().replace(' ', '_')) if x in CUISINE]
        if c: o['c'] = list(dict.fromkeys(c))[:3]
        for key, tag in (('o', 'outdoor_seating'), ('v', 'diet:vegan'), ('g', 'diet:vegetarian')):
            if t.get(tag) in ('yes', 'only', 'sidewalk', 'garden', 'patio', 'terrace'): o[key] = 1
        if t.get('reservation') in ('required', 'recommended'): o['r'] = 1
    if t.get('wheelchair') == 'yes': o['a'] = 1
    web = (t.get('website') or t.get('contact:website') or '').split(';')[0].strip()
    if re.fullmatch(r'https?://[\w.-]+\.[a-z]{2,}(/[^\s"<>]*)?', web, re.I) and len(web) < 160: o['w'] = re.sub(r'[?#].*$', '', web)
    tel = re.sub(r'\D', '', (t.get('phone') or t.get('contact:phone') or '').split(';')[0])
    if len(tel) == 11 and tel[0] == '1': tel = tel[1:]
    if len(tel) == 10: o['n'] = tel
    y = re.match(r'(1[6-9]\d\d)', t.get('start_date', '') or t.get('year_of_construction', ''))
    if y and cat in ('landmarks', 'museums', 'stage'): o['y'] = int(y[1])
    return o

for c in AREAS:
    f, hs = data[c], hoods(c, data[c]); out = {'p': {}, 'h': {}}; n = 0
    for p in f['p']:
        t = match(p); o = facts(t, kinds[p[1]][0]) if t else {}
        if o: out['p'][pid(c, p)] = o; n += 1
    rows = [(p[0], pid(c, p), p[4], p[6] if len(p) > 6 else 0) for p in f['p']]
    rows += [(w[0], pid(c, [w[0], 0, w[6][0] / 1e5, w[6][1] / 1e5]), w[2], 9) for w in f['w']]
    mode, wrote = 'p', 0
    for line in open(f'{HERE}/guide/{c}.txt'):
        line = line.strip()
        if line.startswith('=='): mode = 'h'; continue
        if not line: continue
        x = [s.strip().replace("'", '’') for s in line.split('|')]
        if mode == 'h':
            hit = [hs[i][0] for i, h in enumerate(f['h']) if h[0].replace("'", '’') == x[0]]
            if hit: out['h'][hit[0]] = x[1]
            else: print('no neighborhood', c, x[0])
            continue
        name, _, at = x[0].partition('@')
        hit = sorted((r for r in rows if r[0].replace("'", '’') == name and (not at or f['h'][r[2]][0] == at)), key=lambda r: -r[3])
        if not hit: print('no place', c, x[0]); continue
        out['p'].setdefault(hit[0][1], {}).update(b=x[1], h=[s.strip() for s in x[2].split(';')], t=x[3]); wrote += 1
    json.dump(out, open(f'{OUT}/about-{c}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    k = collections.Counter(a for v in out['p'].values() for a in v)
    print(c, f"{wrote} written, {n} of {len(f['p'])} matched", dict(k), os.path.getsize(f'{OUT}/about-{c}.json') // 1000, 'KB')
