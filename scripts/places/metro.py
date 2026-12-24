"""A deeper build for New York City, Westchester and Long Island. Three sources check each other:
  Overture Maps   everyday places
  OpenStreetMap   confirms a place is where Overture says, and supplies real opening hours
  Wikidata        well-known places, how widely known they are, and whether they closed
Landmarks, museums and parks need OpenStreetMap or Wikidata to back them up: Overture alone often has several
pins for the same landmark, most of them wrong. Walks and rides come from walks.json.
python metro.py <folder with raw/> <public/data>   (raw/ is filled by metro_pull.py)"""
import json, math, re, sys, unicodedata, warnings
from collections import Counter, defaultdict
from types import SimpleNamespace
import numpy as np, pandas as pd, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq, shapely
from scipy.spatial import cKDTree
from hours import parse
from kinds import JUNK, K, PARK, tidy
warnings.filterwarnings('ignore', 'This pattern')
RAW, OUT = sys.argv[1] + '/raw', sys.argv[2]; HERE = __file__.rsplit('/', 1)[0]
NYC, WCH, LI = 'new-york-ny', 'westchester-ny', 'long-island-ny'
LAT = math.cos(math.radians(40.8)); xy = lambda lat, lng: np.c_[np.asarray(lng) * LAT, np.asarray(lat)] * 111.2
OPEN_AIR = ('landmarks', 'parks', 'museums')

# --- Where each area starts and ends: county shapes from the US Census (via us-atlas).
topo = json.load(open(f'{RAW}/counties.json')); (kx, ky), (tx, ty) = topo['transform']['scale'], topo['transform']['translate']
arcs = [np.cumsum(np.array(a), axis=0) * [kx, ky] + [tx, ty] for a in topo['arcs']]
def poly(g):
    line = lambda ids: np.concatenate([(arcs[i] if i >= 0 else arcs[~i][::-1])[0 if n == 0 else 1:] for n, i in enumerate(ids)])
    return shapely.make_valid(shapely.unary_union([shapely.Polygon(line(p[0]), [line(h) for h in p[1:]]) for p in (g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']])]))
county = {g['id']: poly(g) for g in topo['objects']['counties']['geometries'] if g['id'] in ('36005', '36047', '36061', '36081', '36085', '36119', '36059', '36103')}
AREA = {NYC: shapely.unary_union([county[c] for c in ('36005', '36047', '36061', '36081', '36085')]), WCH: county['36119'], LI: shapely.unary_union([county['36059'], county['36103']])}
near = {a: g.buffer(.004) for a, g in AREA.items()}  # piers and boardwalks stick out past the shoreline
def area_of(lat, lng):
    out = np.full(len(lat), None, object); pts = shapely.points(lng, lat)
    for shapes in (near, AREA):
        for a, g in shapes.items(): shapely.prepare(g); out[shapely.contains(g, pts)] = a
    return out

STOP = {'the', 'of', 'and', 'at', 'in', 'a', 'new', 'york', 'nyc', 'ny', 'city', 'restaurant', 'bar', 'cafe', 'inc', 'llc', 'est', 'co'}
def words(s): return [w for w in re.sub(r"[^a-z0-9 ]", ' ', unicodedata.normalize('NFKD', re.sub(r"['’.]", '', s.lower())).encode('ascii', 'ignore').decode()).split()]
def key(s): w = [x for x in words(s) if x not in STOP]; return frozenset(w or words(s))
def same(a, b):
    if not a or not b: return False
    n = len(a & b); return n == min(len(a), len(b)) and n / max(len(a), len(b)) >= .5 or n / len(a | b) >= .6

# --- Wikidata
FOOD = [('pizz', 'pizza'), ('sushi|japanese', 'sushi'), ('steak|barbecue|chophouse', 'steak'), ('delicatessen|sandwich|bagel|hot dog', 'sandwich'), ('hamburger', 'burger'), ('chinese|ramen|thai|korean|vietnam', 'noodles'), ('indian', 'curry'), ('mexican|taco', 'tacos'), ('seafood|oyster', 'seafood'), ('soul food', 'soul food'), ('diner$|luncheonette', 'brunch'), ('vegan|vegetarian', 'veggie'), ('bakery|patisserie', 'bakery'), ('ice cream|confectioner|soda fountain', 'dessert'), ('coffee|caf[eé]|tea ?room', 'coffee'), ('restaurant|eatery|bistro', 'dinner')]
RULES = [(r'recording studio|school|universit|college|hospital|^church congregation|radio station|television|metro station|underground station|prison', None),
  (r'\bzoo\b|aquarium', ('museums', 'zoo')), (r'museum|planetarium|presidential library', ('museums', 'museum')), (r'botanical garden|arboretum|community garden|japanese garden', ('parks', 'garden')),
  (r'comedy club', ('stage', 'comedy')), (r'opera house', ('stage', 'opera house')), (r'broadway theatre|off-broadway|theatre building|^theater$|^theatre$', ('stage', 'theater')), (r'concert hall|music venue|jazz club|performing arts center|amphitheat', ('stage', 'music')),
  (r'movie theater|cinema', ('movies', 'cinema')), (r'amusement park|carousel|ferris', ('landmarks', 'amusement park')), (r'stadium|baseball venue|^arena$|indoor arena|horse racing venue|tennis venue', ('landmarks', 'stadium')), (r'^dam$|gravity dam|masonry dam', ('landmarks', 'landmark')),
  (r'art gallery', ('museums', 'gallery')), (r'cultural center|arts cent', ('museums', 'cultural center')),
  (r'restaurant|pizzeria|delicatessen|bakery|coffeehouse|^caf|steakhouse|diner$|luncheonette|sushi-ya|ice cream', 'food'), (r'brewery', ('drinks', 'brewery')), (r'winery', ('drinks', 'wine bar')), (r'^bar$|gay bar|tavern|cocktail|^pub$|speakeasy', ('drinks', 'bar')), (r'nightclub', ('drinks', 'club')),
  (r'bookstore|book vendor|bookshop', ('shopping', 'books')), (r'record shop|record store', ('shopping', 'records')), (r'department store|shopping center|shopping mall', ('shopping', 'department store')), (r'marketplace|market hall|food hall|^market$', ('landmarks', 'market hall')),
  (r'\bbeach\b', ('parks', 'beach')), (r'nature reserve|wildlife refuge|preserve$|reservation$', ('parks', 'trail')), (r'skatepark|skate park|business park|industrial park|office park', None), (r'\bpark\b|national recreation|^garden$|public garden', ('parks', 'park')),
  (r'lighthouse|windmill|castle|^fort$|fortification|historic house|mansion|estate', ('landmarks', 'historic site')), (r'bridge', ('landmarks', 'bridge')),
  (r'monument|memorial|statue|sculpture|fountain|square|plaza|observation|installation|mural|triumphal|preserved watercraft|museum ship|promenade|boardwalk|pier', ('landmarks', 'landmark')), (r'cathedral|skyscraper|library|church building|synagogue|building|house|landmark|terminal|railway station|cemetery|tower|island|street|avenue', ('landmarks', 'landmark'))]
LEAST = {'bridge': 15, 'landmark': 3, 'historic site': 2, 'park': 2, 'stadium': 12}  # how many languages must have an article
GONE = re.compile(r'destroyed|demolished|defunct|^former|abandoned|proposed|unfinished|closed|shipwreck|airport|aviation|accident|crime|battle|event|district|neighborhood|housing (estate|development|cooperative)|apartment|public housing|hotel|embassy|consulate|power station|high school|roller coaster')
fixes = json.load(open(f'{HERE}/metro_fixes.json')); skip = set(fixes['skip'])
wiki = []
for q, r in json.load(open(f'{RAW}/wd.json')).items():
    if r['end'] or re.match(r'^Q\d+$', r['n']) or r['n'] in skip or q in skip: continue
    ty, n = [t.lower() for t in r['t']], r['s']
    if r['n'] not in fixes['keep'] and any(GONE.search(t) for t in ty): continue
    kind = next((k for pat, k in RULES if any(re.search(pat, t) for t in ty)), None)
    if r['n'] in fixes['kind']: kind = tuple(fixes['kind'][r['n']])
    if not kind: continue
    if kind == 'food': kind = ('food', next((k for pat, k in FOOD if any(re.search(pat, t) for t in ty)), 'dinner'))
    # Office towers, streets and islands only count when someone picked them by hand in metro_fixes.json.
    plain = kind == ('landmarks', 'landmark') and not any(re.search(r'monument|memorial|statue|sculpture|fountain|square|plaza|observation|museum ship|installation|dam', t) for t in ty)
    if r['n'] not in fixes['keep'] and (plain or n < LEAST.get(kind[1], 1) or 'Historic District' in r['n']): continue
    lng, lat = map(float, re.findall(r'-?[\d.]+', r['c'])); nm = re.sub(r' \((.*?)\)$|, (Central Park|New York.*|Manhattan|Brooklyn|Queens|Staten Island|Long Island|Westchester.*|The Bronx)$', '', r['n'])
    wiki.append(dict(q=q, n=fixes['rename'].get(nm, nm), cat=kind[0], kind=kind[1], lat=lat, lng=lng, s=n, a=r['addr'] or '', light=any(re.search('lighthouse|windmill', t) for t in ty)))
W = pd.DataFrame(wiki).sort_values('s', ascending=False).reset_index(drop=True); W['area'] = area_of(W.lat, W.lng); W = W[W.area.notna()].reset_index(drop=True); W['key'] = W.n.map(key)

# --- OpenStreetMap
CUISINE = [('pizza', 'pizza'), ('sushi|japanese', 'sushi'), ('mexican|taco|salvador', 'tacos'), ('dim_sum|dumpling', 'dumplings'), ('chinese|ramen|noodle|thai|korean|vietnam|asian', 'noodles'), ('indian|pakistani|halal|nepal', 'curry'), ('seafood|oyster|fish', 'seafood'), ('steak|barbecue|bbq', 'steak'), ('burger', 'burger'), ('sandwich|deli|bagel|hot_dog', 'sandwich'), ('breakfast|diner|brunch|pancake', 'brunch'), ('soul|caribbean|jamaican|southern', 'soul food'), ('vegan|vegetarian', 'veggie'), ('ice_cream|dessert', 'dessert'), ('coffee', 'coffee')]
def osm_kind(t):
    a, to, sh, le, cu = (t.get(k, '') for k in ('amenity', 'tourism', 'shop', 'leisure', 'cuisine'))
    if a in ('restaurant', 'cafe', 'ice_cream', 'food_court') or sh in ('bakery', 'pastry', 'chocolate', 'deli', 'confectionery', 'cheese'):
        if a == 'ice_cream' or sh in ('chocolate', 'confectionery'): return 'food', 'dessert'
        if sh in ('bakery', 'pastry'): return 'food', 'bakery'
        if sh in ('deli', 'cheese'): return 'food', 'sandwich'
        return 'food', next((k for p, k in CUISINE if re.search(p, cu)), 'coffee' if a == 'cafe' else 'dinner')
    if a in ('bar', 'pub', 'biergarten'): return 'drinks', 'wine bar' if 'wine' in t.get('name', '').lower() else 'bar'
    if a == 'nightclub': return 'drinks', 'club'
    if t.get('craft'): return 'drinks', 'wine bar' if t['craft'] == 'winery' else 'brewery'
    if a == 'cinema': return 'movies', 'cinema'
    if a == 'theatre': return 'stage', 'theater'
    if a == 'music_venue': return 'stage', 'music'
    if a == 'arts_centre': return 'museums', 'cultural center'
    if to in ('museum', 'gallery'): return 'museums', to
    if to in ('zoo', 'aquarium'): return 'museums', 'zoo'
    if to == 'theme_park': return 'landmarks', 'amusement park'
    if to in ('attraction', 'viewpoint'): return 'landmarks', 'landmark'
    if a == 'marketplace': return 'shopping', 'market'
    if sh: return 'shopping', {'books': 'books', 'music': 'records', 'antiques': 'vintage', 'second_hand': 'vintage'}.get(sh, 'department store')
    if t.get('natural') == 'beach' or le == 'beach_resort': return 'parks', 'beach'
    if le == 'nature_reserve': return 'parks', 'trail'
    if le in ('park', 'garden'): return 'parks', le
    if t.get('historic') in ('monument', 'castle', 'fort', 'lighthouse', 'ship', 'manor', 'house', 'building'): return 'landmarks', 'historic site'
rows = []
for f in ('nyc_w', 'nyc_m', 'nyc_e', 'wch', 'nas', 'suf'):
    for e in json.load(open(f'{RAW}/osm_{f}.json')):
        t = e['tags']; k = osm_kind(t); c = e.get('center', e)
        if not k or t.get('access') in ('private', 'no') or 'lat' not in c or t.get('disused') == 'yes': continue
        chain = 'brand' in t and k[0] not in OPEN_AIR
        rows.append((e['type'] + str(e['id']), t['name'], *k, c['lat'], c['lon'], ' '.join(x for x in (t.get('addr:housenumber'), t.get('addr:street')) if x) if t.get('addr:housenumber') else '', t.get('opening_hours'), t.get('wikidata', ''), bool(t.get('website') or t.get('contact:website')), chain))
O = pd.DataFrame(rows, columns='id n cat kind lat lng a hours wd web chain'.split()).drop_duplicates('id'); O['area'] = area_of(O.lat, O.lng); O = O[O.area.notna()].reset_index(drop=True); O['key'] = O.n.map(key)
OT = cKDTree(xy(O.lat, O.lng))

# --- Overture
t = pq.read_table(f'{RAW}/pl.parquet'); f = lambda *p: __import__('functools').reduce(pc.struct_field, p[1:], t[p[0]])
V = pd.DataFrame({'n': f('names', 'primary').to_pandas(), 'k': f('taxonomy', 'primary').to_pandas(), 'c': t['confidence'].to_pandas(), 'lng': f('bbox', 'xmin').to_pandas(), 'lat': f('bbox', 'ymin').to_pandas(), 'brand': f('brand', 'names', 'primary').to_pandas(),
  'st': t['operating_status'].to_pandas(), 'w': pc.fill_null(pc.list_value_length(t['websites']), 0).to_pandas(), 's': pc.fill_null(pc.list_value_length(t['socials']), 0).to_pandas(), 'row': np.arange(t.num_rows)})
shut = V[V.st.eq('permanently_closed') & V.n.notna()]
V = V[V.n.notna() & V.k.isin(set(K) - {'train_station'}) & V.st.fillna('open').eq('open') & (V.c >= .75)].copy()
V['cat'] = V.k.map(lambda z: K[z][0]); V['kind'] = V.k.map(lambda z: K[z][1])
V['area'] = area_of(V.lat, V.lng); V = V[V.area.notna()]
# One famous restaurant can be its own "brand", so only real chains go: many branches in this region alone.
branches = V.brand.map(V.brand.value_counts()).fillna(1); names = V.n.str.lower().map(V.n.str.lower().value_counts())
V['key'] = V.n.map(key); V0 = V.reset_index(drop=True)
bad = V.n.str.contains(JUNK.replace('Field|', '').replace('Tours|', '').replace('Foundation', 'Foundations')) | V.n.str.contains(r'[|@#*/]|\.com|https?:|\s-\s|\w-\s') | ~V.n.str.len().between(3, 38) | (branches > 9) | (names > 9)
V = V[~bad & ~((V.cat == 'parks') & ~V.n.str.contains(PARK))].reset_index(drop=True)
print(len(W), 'well known,', len(O), 'OpenStreetMap,', len(V), 'Overture', flush=True)

VT, V0T, group = cKDTree(xy(V.lat, V.lng)), cKDTree(xy(V0.lat, V0.lng)), lambda c: 'eat' if c in ('food', 'drinks') else 'see' if c in OPEN_AIR else c
def find(tree, table, r, km, any_kind=False):
    """The closest row of `table` with the same name, within `km`."""
    ids = tree.query_ball_point(xy([r.lat], [r.lng])[0], km); hit = [i for i in ids if same(r.key, table.key[i]) and (any_kind or group(table.cat[i]) == group(r.cat))]
    return min(hit, key=lambda i: math.hypot((table.lat[i] - r.lat), (table.lng[i] - r.lng) * LAT)) if hit else None
addresses = t['addresses']; street = lambda row: next((a.get('freeform') or '' for a in (addresses[int(row)].as_py() or [])[:1]), '')

# --- Put them together, best known first
final, used_v, used_o, by_wd = [], set(), set(), {w: i for i, w in enumerate(O.wd) if w}
SHUT = defaultdict(list)
for r in shut.itertuples(): SHUT[key(r.n)].append((r.lat, r.lng))
closed = lambda r: any(math.hypot(a - r.lat, (b - r.lng) * LAT) * 111 < .15 for a, b in SHUT.get(r.key, []))
for r in W.itertuples():
    o = by_wd.get(r.q); o = find(OT, O, r, .25, True) if o is None else o; v = find(VT, V, r, .2, True)
    big = r.cat in OPEN_AIR or r.kind in ('opera house',) or r.s >= 12 or r.n in fixes['keep']
    if not big and o is None and (v is None or closed(r)): continue  # nobody else has heard of it, so it has probably closed
    # Plenty of old houses with an article are private homes. Keep the ones that welcome visitors.
    if r.kind == 'historic site' and not r.light and r.n not in fixes['keep'] and v is None and not (o is not None and (O.web[o] or O.hours[o] or O.cat[o] == 'museums')): continue
    if r.cat == 'museums' and r.s < 12 and o is None and v is None: continue
    # A famous restaurant, bar or cinema that OpenStreetMap no longer shows has usually closed.
    if r.cat in ('food', 'drinks', 'movies') and (o is None or O.cat[o] not in ('food', 'drinks', 'movies', 'stage')) and r.n not in fixes['keep']: print('  probably closed:', r.n); continue
    if any(same(r.key, z['key']) and math.hypot(z['lat'] - r.lat, (z['lng'] - r.lng) * LAT) * 111 < .5 for z in final): continue
    lat, lng = (O.lat[o], O.lng[o]) if o is not None and r.cat not in ('parks',) else (r.lat, r.lng)
    if o is not None: used_o.add(o)
    if v is not None: used_v.add(v)
    kind = r.kind if r.kind != 'dinner' or o is None or O.cat[o] != 'food' else O.kind[o]
    final.append(dict(n=r.n, cat=r.cat, kind=kind, lat=lat, lng=lng, a=(O.a[o] if o is not None else '') or (street(V.row[v]) if v is not None else '') or r.a, area=r.area, key=r.key, q=9, fame=3 if r.s >= 25 else 2 if r.s >= 8 else 1, h=parse(O.hours[o]) if o is not None else None, ok=True))
# Favorites everyone in town would name. Their spot and address still come from the sources above.
for n, cat, kind, lat, lng, fame in fixes['add']:
    r = SimpleNamespace(n=n, cat=cat, kind=kind, lat=lat, lng=lng, key=key(n))
    old = next((z for z in final if same(r.key, z['key']) and math.hypot(z['lat'] - lat, (z['lng'] - lng) * LAT) * 111 < .6), None)
    if old: old.update(fame=max(fame, old['fame']), n=n, cat=cat, kind=kind); continue
    o, v = find(OT, O, r, .6), find(V0T, V0, r, .6)
    if o is not None: used_o.add(o)
    if v is not None: used_v |= {i for i in VT.query_ball_point(xy([V0.lat[v]], [V0.lng[v]])[0], .15) if same(r.key, V.key[i])}
    if o is None and v is None:
        if cat not in OPEN_AIR: print('  not found in any source, left out:', n); continue
        a = area_of([lat], [lng])[0]  # a ferry or a beach isn't a business, so no listing is no surprise
        final.append(dict(n=n, cat=cat, kind=kind, lat=lat, lng=lng, a='', area=a, key=r.key, q=9, fame=fame, h=None, ok=True)); print('  placed by hand:', n, a); continue
    T, j = (O, o) if o is not None else (V0, v)
    final.append(dict(n=n, cat=cat, kind=kind, lat=T.lat[j], lng=T.lng[j], a=(O.a[o] if o is not None else '') or (street(V0.row[v]) if v is not None else ''), area=T.area[j], key=r.key, q=9, fame=fame, h=parse(O.hours[o]) if o is not None else None, ok=True))
famous = [(z['key'], z['lat'], z['lng']) for z in final if z['cat'] not in ('food', 'drinks') and len(z['key']) >= 1 and z['fame'] >= 1]
fam_index = defaultdict(list)
for k_, a, b in famous:
    for w in k_: fam_index[w].append((k_, a, b))
def shadow(r):
    """A second pin for something well known, in the wrong place or on top of the right one."""
    if group(r.cat) not in ('see', 'stage'): return False
    return any(k_ <= r.key and (len(k_) > 1 or len(r.key) == 1) for w in r.key for k_, _, _ in fam_index.get(w, []))
near_o = [find(OT, O, r, .15) for r in V.itertuples()]
for i, r in enumerate(V.itertuples()):
    o = near_o[i]
    if i in used_v or r.cat in OPEN_AIR and r.kind != 'gallery' and o is None or shadow(r) or o is not None and o in used_o: continue
    if o is None and (r.w == 0 and r.k in ('bar', 'restaurant') or r.w == 0 and r.cat in ('stage', 'museums') or r.kind == 'cinema' or closed(r) or re.search(r'\bUnit$|\bCamp$', r.n)): continue
    if o is not None: used_o.add(o)
    final.append(dict(n=tidy(r.n), cat=r.cat, kind=O.kind[o] if o is not None and O.cat[o] == r.cat and r.cat != 'food' else r.kind, lat=r.lat, lng=r.lng, a=street(r.row), area=r.area, key=r.key, q=r.c + .35 * (r.w > 0) + .12 * min(2, r.s) + (.6 if o is not None else 0) + (.25 if o is not None and O.hours[o] else 0) - .08 * (r.k in ('restaurant', 'gift_shop', 'art_gallery', 'winery')), fame=0, h=parse(O.hours[o]) if o is not None else None, ok=o is not None))
for i, r in enumerate(O.itertuples()):  # only on OpenStreetMap: parks above all
    if i in used_o or r.chain or shadow(r) or re.search(JUNK, r.n) or not 3 <= len(r.n) <= 38 or re.search(r'Playground|Triangle$|Sitting|Greenstreet|Malls?$|Parklet|Dog Run|Ball ?field|Median|Tot Lot|Community Garden', r.n): continue
    if r.cat not in OPEN_AIR and not (r.hours or r.web) or r.kind in ('landmark', 'historic site') and not (r.wd or r.web): continue
    final.append(dict(n=tidy(r.n), cat=r.cat, kind=r.kind, lat=r.lat, lng=r.lng, a=r.a, area=r.area, key=r.key, q=1.0 + .3 * bool(r.hours) + .3 * r.web + .4 * bool(r.wd), fame=0, h=parse(r.hours), ok=True))
P = pd.DataFrame([z for z in final if z['n'] not in skip and not re.search(r'\(histor|^Former |Historic District|Triangle$|\bUnit$|\bPOPS$|Visitor Center$', z['n'], re.I)]); print(len(P), 'to choose from;', int(P.ok.sum()), 'backed by a second source;', int(P.h.notna().sum()), 'with real hours', flush=True)

# --- Neighborhoods. New York keeps its list, so saved places and progress stay put; the other two use villages and towns.
state = json.load(open(f'{OUT}/NY.json')); index = json.load(open(f'{OUT}/index.json')); kinds = [tuple(k) for k in index['kinds']]
div = pq.read_table(f'{RAW}/div.parquet'); D = pd.DataFrame({'n': pc.struct_field(div['names'], 'primary').to_pandas(), 'sub': div['subtype'].to_pandas(), 'cls': div['class'].to_pandas(), 'pop': div['population'].to_pandas(), 'lng': pc.struct_field(div['bbox'], 'xmin').to_pandas(), 'lat': pc.struct_field(div['bbox'], 'ymin').to_pandas()})
D['n'] = D.n.str.replace(r'^(Town/)?(Village|City|Town/Village) of ', '', regex=True).replace(fixes['towns']); D['area'] = area_of(D.lat, D.lng)
def towns(a, cap, gap):
    d = D[(D.area == a) & D['sub'].isin(['locality', 'neighborhood', 'macrohood', 'microhood']) & D.n.notna() & ~D.n.fillna('').str.contains(r'Town of|Census|Subdivision|Estates$|Apartments|Mobile|\d|Reservation|Township')].drop_duplicates('n').reset_index(drop=True)
    p = P[P.area == a]; tree = cKDTree(xy(d.lat, d.lng)); dist, ix = tree.query(xy(p.lat, p.lng)); w = np.where(p.fame > 0, 4, 1); cnt = np.bincount(ix[dist < 3], weights=w[dist < 3], minlength=len(d))
    score = np.sqrt(cnt) * np.where(d['sub'] == 'locality', 1.6, 1) * np.where(d['pop'].notna(), 1.2, 1); keep, X = [], xy(d.lat, d.lng)
    for i in np.argsort(-score):
        if len(keep) >= cap or cnt[i] < 4: break
        if all(np.hypot(*(X[i] - X[j])) > gap for j in keep): keep.append(i)
    return sorted([[d.n[i], round(d.lat[i], 4), round(d.lng[i], 4), 0] for i in keep])
def boroughs(h): return [[x[0], x[1], x[2], x[3]] for x in h]
MIX = {'food': .34, 'drinks': .11, 'museums': .11, 'parks': .14, 'stage': .08, 'shopping': .13, 'landmarks': .06, 'movies': .03}
walks = json.load(open(f'{HERE}/walks.json'))
def flat(g, tol):
    out = [(q.area, [int(round(v * 1e4)) for c in q.exterior.coords[:-1] for v in c]) for q in getattr(shapely.simplify(g, tol), 'geoms', [shapely.simplify(g, tol)]) if q.geom_type == 'Polygon' and q.area > tol * tol * 12]
    return [r for _, r in sorted(out, key=lambda z: -z[0])[:14]]
def kind_ix(k):
    if k not in kinds: kinds.append(k)  # only ever added to the end: other states' files point into this list by number
    return kinds.index(k)
SPEC = {NYC: ('New York', boroughs(state[NYC]['h']), 22, state[NYC]['o'], state[NYC]['s'], 8478072, 3.0),
  WCH: ('Westchester', towns(WCH, 48, 1.6), 26, flat(AREA[WCH], .002), [['White Plains Station', 41.0330, -73.7748], ['Tarrytown Station', 41.0762, -73.8649], ['Yonkers Station', 40.9356, -73.9023]], 1004457, 5.0),
  LI: ('Long Island', towns(LI, 120, 2.2), 24, flat(AREA[LI], .003), [['Mineola Station', 40.7401, -73.6410], ['Huntington Station', 40.8526, -73.4100], ['Ronkonkoma Station', 40.8080, -73.1061]], 2921694, 8.0)}
new = []
for cid, (name, H, per, outline, starts, pop, reach) in SPEC.items():
    p = P[P.area == cid].reset_index(drop=True); dist, hood = cKDTree(xy([h[1] for h in H], [h[2] for h in H])).query(xy(p.lat, p.lng)); p['hd'] = hood
    p = p[(dist < reach) | (p.fame > 0)]; take = []  # Montauk Point is miles from anywhere, and still worth the drive
    for _, g in p.groupby('hd'):
        g = g.sort_values('q', ascending=False); got = list(g.index[g.fame > 0]); seen = {g.key[i] for i in got}; have = Counter(g.cat[i] for i in got)
        for c, share in MIX.items():
            n, kc = max(1, round(per * share)), Counter()
            for r in g[(g.cat == c) & (g.fame == 0)].itertuples():
                if have[c] >= n: break
                if r.key in seen or kc[r.kind] >= max(1, math.ceil(n / 3)) and c not in ('parks', 'movies'): continue
                kc[r.kind] += 1; have[c] += 1; seen.add(r.key); got.append(r.Index)
        take += got
    p = p.loc[take].sort_values(['fame', 'q'], ascending=False)
    p = p.assign(nk=p.n.str.lower()); p = p[~(p.duplicated(['nk', 'hd']))]
    used = sorted(set(p.hd)); ren = {h: i for i, h in enumerate(used)}; cnt = Counter(p.hd)
    X = cKDTree(xy([H[h][1] for h in used], [H[h][2] for h in used]))
    pl = [[r.n, kind_ix((r.cat, r.kind)), round(r.lat, 5), round(r.lng, 5), ren[r.hd], r.a or '', r.fame, *([r.h] if r.h else [])] for r in p.itertuples()]
    ws = []
    for w in walks:
        if w['area'] != cid: continue
        a, b = w['path'][0]; h = next((i for i, j in enumerate(used) if H[j][0] == w.get('hood')), None); h = int(X.query(xy([a], [b])[0])[1]) if h is None else h; cnt[used[h]] += 1
        ws.append([w['name'], kind_ix(('walks', w['kind'])), h, w['minutes'], w['km'], w['line'], [int(round(v * 1e5)) for pt in w['path'] for v in pt], w['fame']])
    state[cid] = {'h': [[*H[h][:4], cnt[h]] for h in used], 'p': pl, 'o': outline, 's': starts, 'w': ws}
    row = [cid, name, 'NY', round(float(np.median(p.lat)), 4), round(float(np.median(p.lng)), 4), pop, len(used), len(pl) + len(ws)]
    if cid == LI: row[3:5] = [40.79, -73.2]
    new.append(row); print(name, len(used), 'neighborhoods,', len(pl), 'places,', len(ws), 'walks and rides;', dict(Counter(p.cat)), int((p.fame > 0).sum()), 'well known,', int(p.h.notna().sum()), 'with real hours')
# The two regions replace the single towns inside them.
gone = {c[0] for c in index['cities'] if c[2] == 'NY' and c[0] not in SPEC and area_of([c[3]], [c[4]])[0] in (WCH, LI)}
for c in gone: state.pop(c, None)
index['kinds'] = [list(k) for k in kinds]; index['cities'] = sorted([c for c in index['cities'] if c[0] not in SPEC and c[0] not in gone] + new, key=lambda c: -c[5])
index['moved'] = {**index.get('moved', {}), **{c: (WCH if c in ('yonkers-ny', 'mount-vernon-ny', 'new-rochelle-ny', 'white-plains-ny', 'greenburgh-ny') else LI) for c in gone}}
index['towns'] = {a: [h[0] for h in state[a]['h']] for a in (WCH, LI)}
print('replaced', index['moved'])
for n, v in (('NY', state), ('index', index)): json.dump(v, open(f'{OUT}/{n}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
