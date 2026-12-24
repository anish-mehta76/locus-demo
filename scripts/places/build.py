"""Turns raw Overture Maps extracts (pull.py, pull_areas.py) into the small files the app loads: public/data/.
Run from the folder that holds raw/:  python build.py <output folder>"""
import json, math, re, sys, time
from collections import defaultdict
import numpy as np, pandas as pd, pyarrow.parquet as pq, shapely
from scipy.spatial import cKDTree
OUT = sys.argv[1]; HERE = __file__.rsplit('/', 1)[0]; T0 = time.time(); log = lambda *a: print(f'{time.time()-T0:5.1f}s', *a, flush=True)
K = {}  # taxonomy -> (category, kind)
def k(cat, **kinds):
    for kind, names in kinds.items():
        for n in names.split(): K[n] = (cat, kind.replace('_', ' '))
R = lambda s: ' '.join(x + '_restaurant' for x in s.split())
k('food', pizza='pizza_restaurant', tacos=R('mexican taco salvadoran'), noodles=R('chinese ramen vietnamese thai asian pan_asian korean'), sushi=R('sushi japanese poke'), curry=R('indian halal pakistani nepalese'), dumplings='dim_sum_restaurant',
  dinner=R('american italian french spanish greek mediterranean middle_eastern lebanese latin_american peruvian brazilian colombian venezuelan cuban african ethiopian filipino persian turkish german polish') + ' restaurant bistro tapas_bar gastropub', seafood='seafood_restaurant', steak='steakhouse barbecue_restaurant', burger='burger_restaurant hot_dog_restaurant', sandwich='sandwich_shop delicatessen bagel_shop',
  brunch='diner breakfast_and_brunch_restaurant pancake_house', soul_food='soul_food southern_american_restaurant cajun_and_creole_restaurant caribbean_restaurant jamaican_restaurant comfort_food_restaurant', veggie='vegan_restaurant vegetarian_restaurant', coffee='coffee_shop cafe coffee_roastery tea_room', bakery='bakery donut_shop', dessert='ice_cream_shop dessert_shop chocolatier cupcake_shop')
k('drinks', bar='bar cocktail_bar dive_bar lounge pub speakeasy hotel_bar gay_bar irish_pub nightlife_venue', wine_bar='wine_bar winery', brewery='brewery beer_bar beer_garden distillery', club='dance_club')
k('museums', museum='museum history_museum art_museum science_museum childrens_museum modern_art_museum', gallery='art_gallery', cultural_center='cultural_center', zoo='zoo aquarium')
k('landmarks', landmark='monument sculpture_statue public_plaza lighthouse observatory castle', market_hall='food_court')
k('parks', park='park state_park national_park', garden='botanical_garden', trail='hiking_trail nature_reserve', beach='beach')
k('movies', cinema='movie_theater drive_in_theater')
k('stage', music='music_venue jazz_and_blues_venue', theater='theatre_venue performing_arts_venue', comedy='comedy_club', opera_house='opera_house')
k('shopping', books='bookstore comic_books_store', records='vinyl_record_store music_and_dvd_store', vintage='second_hand_clothing_store antique_store', market='farmers_market flea_market market', boutique='fashion_boutique', gifts='gift_shop')
k('_station', station='train_station')
MIX = {'food': .42, 'drinks': .13, 'museums': .1, 'parks': .1, 'stage': .08, 'shopping': .1, 'landmarks': .04, 'movies': .03}

div = pq.read_table('raw/div.parquet').to_pandas().rename(columns={'names.primary': 'n', 'bbox.xmin': 'x', 'bbox.ymin': 'y'})
us = div[div.country == 'US']
BORO = {'Brooklyn', 'Queens', 'Manhattan', 'The Bronx', 'Staten Island'}
loc = us[(us.subtype == 'locality') & us.population.notna() & us.region.notna() & ~((us.region == 'US-NY') & us.n.isin(BORO))].sort_values('population', ascending=False).drop_duplicates(['n', 'region'])
loc = loc[~loc.n.str.contains(r'Township|Charter|County|Town of|CDP|Unorganized', na=True)]
pick = pd.concat([loc[loc.population > 50000], loc.groupby('region').head(3)]).drop_duplicates('id').sort_values('population', ascending=False).reset_index(drop=True)
area = pq.read_table('raw/area.parquet').to_pandas()
geom = {i: g for i, g in zip(area.division_id, area.geometry)}
pick = pick[pick.id.isin(geom)].reset_index(drop=True)
polys = [shapely.make_valid(shapely.from_wkb(geom[i])) for i in pick.id]
log(len(pick), 'cities in', pick.region.nunique(), 'states')

_f = pq.read_table('raw/fame.parquet').to_pandas(); FAME = set(_f.id[_f.wiki])
# Neighborhoods, by the city they belong to.
city_ix = {i: j for j, i in enumerate(pick.id)}
hoods = defaultdict(list)
for r in us[us.subtype.isin(['neighborhood', 'microhood', 'macrohood'])].itertuples():
    if not isinstance(r.n, str) or r.n in BORO or re.search(r'Community Board|Census|District \d|Historic District|Homeowner|Subdivision|Apartments|Mobile|Trailer|Estates$|\d{3}|Triangle( |$)(?!Park)|Plaza|Houses$|Veterans Square|^Urban Plaza|Beastie|Duffy Square|Bartel|Junction$|Monument|Loop Gate|Paseo|^The Hole$|Theatre District$', r.n): continue
    chain = [z for h in r.hierarchies for z in h]
    j = next((city_ix[z['division_id']] for z in chain if z['division_id'] in city_ix), None)
    if j is None: continue
    boro = next((z['name'] for z in chain if z['name'] in BORO), None)
    hoods[j].append((r.n, r.y, r.x, boro, r.id, r.subtype))
log(sum(map(len, hoods.values())), 'neighborhoods')

t = pq.read_table('raw/pl.parquet', columns=['names.primary', 'taxonomy.primary', 'confidence', 'bbox.xmin', 'bbox.ymin', 'websites', 'socials', 'brand.names.primary', 'operating_status', 'addresses'])
import pyarrow as pa, pyarrow.compute as pc
t = t.filter(pc.and_(pc.is_in(t['taxonomy.primary'], pa.array(list(K))), pc.and_(pc.is_null(t['brand.names.primary']), pc.not_equal(pc.fill_null(t['operating_status'], 'open'), 'permanently_closed'))))
p = pd.DataFrame({'n': t['names.primary'].to_pandas(), 'k': t['taxonomy.primary'].to_pandas(), 'c': t['confidence'].to_pandas(), 'x': t['bbox.xmin'].to_pandas(), 'y': t['bbox.ymin'].to_pandas(),
  'w': pc.fill_null(pc.list_value_length(t['websites']), 0).to_pandas(), 's': pc.fill_null(pc.list_value_length(t['socials']), 0).to_pandas()})
log(len(p), 'candidate places')
n = p.n.fillna('')
seen = n.str.lower().map(n.str.lower().value_counts())
JUNK = r"(?i)\b(LLC|Inc|Corp|Catering|Closed|Franchise|Parking|Playground|Restroom|Entrance|Field|Office|Dept|Department|Wholesale|Smoke|Vape|Hookah|Strip|Gentlemen|Adult|Escort|Cannabis|Liquor|Memorial Day|Pool|Dog Park|Truck|Rental|Wedding|Studio Apartments|Starbucks|Dunkin|McDonald|Subway|Walmart|Costco|Target|7-Eleven|Church|School|PTA|Salon|Tours|Advisors?|Realty|Dental|Management|Capital|Partners|Consulting|Solutions|Condos?|Residences|Townhomes|Suites|Properties|Insurance|Chiropractic|Marketing|Association|Foundation)\b"
bar = p.k.isin(['park', 'bar', 'restaurant']) & (p.w == 0) & (p.k != 'park')
site = p.k.map(lambda z: K[z][1] in ('museum', 'gallery', 'cultural center', 'music', 'theater', 'comedy', 'club', 'cinema')) & (p.w == 0)
ok = ~site & (seen <= 8) & n.str.len().between(3, 38) & ~n.str.contains(JUNK) & ~n.str.contains(r'[|@#*/]|\.com|https?:|\s-\s|\w-\s') & ~bar
ok &= n.map(lambda s: sum(c.isascii() for c in s) >= len(s) * .8)
PARK = r"(?i)\b(Park|Gardens?|Common|Green|Greenway|Square|Trail|Trailhead|Path|Beach|Preserve|Reserve|Reservation|Refuge|Sanctuary|Woods|Forest|Lake|Pond|Island|Nature|Wildlife|Arboretum|Canyon|Hills?|Point|Cove|Bay|Falls|Creek|River|Riverwalk|Riverfront|Waterfront|Esplanade|Promenade|Meadows?|Grove|Overlook|Conservatory|Conservation|High Line|Walk|Loop)\b"
green = p.k.map(lambda z: K[z][0] == 'parks')
ok &= ~green | n.str.contains(PARK)
# A beach or trail named after another town is usually pinned in the wrong place.
towns = set(us.n[(us.subtype == 'locality') & (us.population > 5000)].dropna().str.lower())
ok &= ~(green & n.str.lower().isin(towns)) & ~(p.k.isin(['beach', 'hiking_trail']) & (p.w == 0) & (p.c < .95))
ok |= (p.k == 'train_station') & (n.str.len() < 34)
addr = t['addresses'].combine_chunks()
p = p[ok].copy()
p['q'] = p.c + .35 * (p.w > 0) + .12 * p.s.clip(upper=2) - .08 * p.k.isin(['restaurant', 'gift_shop', 'art_gallery', 'winery'])
log(len(p), 'after clean-up')
pts = shapely.points(p.x.values, p.y.values)
tree = shapely.STRtree(polys); pi, ci = tree.query(pts, predicate='within')
home = np.full(len(p), -1); order = np.argsort(pick.population.values[ci])  # bigger city wins ties
home[pi[order]] = ci[order]; p['city'] = home; p['row'] = p.index
p = p[p.city >= 0]
log(len(p), 'inside a city')

def tidy(s):
    s = re.sub(r'\s+', ' ', s).strip()
    if s.isupper() and len(s) > 4 or s.islower(): s = ' '.join(w if len(w) < 3 and not w.islower() else w.capitalize() for w in s.split())
    return s
def ring(g, tol):
    """Simplified outline as flat lists of 1e-4 degree integers."""
    g = shapely.simplify(g, tol); out = []
    for q in getattr(g, 'geoms', [g]):
        if q.geom_type != 'Polygon' or q.area < tol * tol * 12: continue
        out.append((q.area, [int(round(v * 1e4)) for xy in q.exterior.coords[:-1] for v in xy]))
    out.sort(key=lambda z: -z[0]); return [r for _, r in out[:12]]
kinds = sorted({v for v in K.values() if v[0] != '_station'}); kix = {v: i for i, v in enumerate(kinds)}
# New York's legal boundary runs through the harbor, so draw its shoreline instead (US Atlas, Census Bureau).
NYC = shapely.from_geojson(open(f'{HERE}/nyc-land.json').read())
# Stations checked by hand where Overture has them in the wrong spot.
STATIONS = {"new-york-ny": [["Grand Central", 40.7527, -73.9772], ["Penn Station", 40.7506, -73.9935], ["Atlantic Terminal", 40.6845, -73.9775]], "chicago-il": [["Union Station", 41.8787, -87.6403], ["Clark/Lake", 41.8858, -87.6314], ["Belmont Red Line", 41.93983, -87.65334]]}
index, states, total = [], defaultdict(dict), 0
groups = dict(tuple(p.groupby('city')))
for j, c in pick.iterrows():
    g = groups.get(j)
    if g is None: continue
    pop = c.population; cap = 7700 if c.n == 'New York' else 1150 if pop > 1e6 else 420 if pop > 3e5 else 190 if pop > 1e5 else 95
    cid = re.sub(r'[^a-z0-9]+', '-', f"{c.n}-{c.region[3:]}".lower()).strip('-')
    st = g[(g.k == 'train_station') & ~g.n.str.contains(r'\(|IRT|BMT|IND |Platform|Track')]
    st = (st[st.w > 0] if (st.w > 0).sum() > 2 else st).sort_values('q', ascending=False).drop_duplicates('n')
    if len(st):  # the busiest stations: the ones with the most around them, spread out
        sx = np.c_[st.x * math.cos(math.radians(c.y)), st.y] * 111; around = 200 * st.n.str.contains('Penn Station|Union Station|Grand Central Terminal|Central Station|Transit Center').values + cKDTree(np.c_[g.x * math.cos(math.radians(c.y)), g.y] * 111).query_ball_point(sx, 1.0, return_length=True); far = []
        for i in np.argsort(-around):
            if all(np.hypot(*(sx[i] - sx[z])) > 1.5 for z in far): far.append(i)
            if len(far) == 3: break
        st = st.iloc[far]
    g = g[g.k != 'train_station'].sort_values('q', ascending=False).drop_duplicates('n')
    H = list({(h[0], h[3]): h for h in hoods.get(j, [])}.values())
    coslat = math.cos(math.radians(c.y)); XY = np.c_[g.x * coslat, g.y] * 111
    per = 22 if c.n == 'New York' else 18
    want = max(1, cap // per)
    if len(H) < 2:  # no named neighborhoods on record: use the middle and the compass
        m = np.median(XY, axis=0); d = max(1.2, np.percentile(np.hypot(*(XY - m).T), 60))
        H = [(nm, (m[1] + dy * d) / 111, (m[0] + dx * d) / 111 / coslat, None, None, None) for nm, dx, dy in (('Downtown', 0, 0), ('North side', 0, 1), ('East side', 1, 0), ('South side', 0, -1), ('West side', -1, 0))]
        want = min(want, 5)
    HX = np.array([(h[2] * coslat * 111, h[1] * 111) for h in H])
    # Keep the neighborhoods with the most going on, spaced so names don't pile up.
    dist, near = cKDTree(HX).query(XY); cnt = np.bincount(near[dist < 3], minlength=len(H)); rank = np.sqrt(cnt) * np.array([12 if h[4] in FAME else 1 for h in H]); keep = []
    gap = .3 if c.n == 'New York' else .5 if pop > 3e5 else .8
    for i in np.argsort(-rank):
        if cnt[i] < 3 and keep: continue
        if len(keep) >= want: break
        if all(np.hypot(*(HX[i] - HX[z])) > gap for z in keep): keep.append(i)
    keep.sort(key=lambda i: H[i][0]); dist, near = cKDTree(HX[keep]).query(XY)
    g = g.assign(h=near, d=dist)[dist < (2.6 if pop > 1e5 else 4)]
    cat = g.k.map(lambda z: K[z][0]); chosen = []
    size = min(per, max(8, cap // max(1, len(keep))))
    for _, grp in g.groupby('h'):
        kc = cat[grp.index]; quota = {a: max(1, round(size * b)) for a, b in MIX.items()}; got = []
        for a, b in quota.items():
            sub = grp[kc == a]; used = defaultdict(int)
            for r in sub.itertuples():  # no more than a third of a category from one kind
                kind = K[r.k][1]
                if used[kind] >= max(1, math.ceil(b / 3)): continue
                used[kind] += 1; got.append(r.Index)
                if sum(used.values()) >= b: break
        chosen += got
    g = g.loc[chosen]
    if len(g) < 12: continue
    if c.n == 'New York':  # a few areas sit under no borough on record; take the nearest one's
        named = [i for i in keep if H[i][3]]; near_b = cKDTree(HX[named])
        for i in keep:
            if not H[i][3]: H[i] = (*H[i][:3], H[named[near_b.query(HX[i])[1]]][3], *H[i][4:])
    use = sorted(set(g.h)); ren = {h: i for i, h in enumerate(use)}
    hh = []
    for h in use:
        z = H[keep[h]]
        hh.append([z[0], round(z[1], 4), round(z[2], 4), z[3] or 0, int((g.h == h).sum())])
    ad = pc.take(addr, pa.array(g.row.values)).to_pylist()
    pl = [[tidy(r.n), kix[K[r.k]], round(r.y, 5), round(r.x, 5), ren[r.h], ((a or [{}])[0] or {}).get('freeform') or ''] for r, a in zip(g.itertuples(), ad)]
    bx = polys[j].bounds; tol = max(.0008, min(.004, (bx[2] - bx[0]) / 220))
    states[c.region[3:]][cid] = {'h': hh, 'p': pl, 'o': ring(NYC, .0004) if c.n == 'New York' else ring(polys[j], tol), 's': STATIONS.get(cid) or [[tidy(r.n), round(r.y, 5), round(r.x, 5)] for r in st.head(3).itertuples()]}
    index.append([cid, c.n, c.region[3:], round(float(np.median(g.y)), 4), round(float(np.median(g.x)), 4), int(pop), len(hh), len(pl)]); total += len(pl)
size = 0
for s, v in states.items():
    b = json.dumps(v, ensure_ascii=False, separators=(',', ':')); size += len(b.encode()); open(f'{OUT}/{s}.json', 'w').write(b)
json.dump({'kinds': kinds, 'cities': index}, open(f'{OUT}/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
log(len(index), 'cities,', sum(c[6] for c in index), 'neighborhoods,', total, 'places,', round(size / 1e6, 1), 'MB')
