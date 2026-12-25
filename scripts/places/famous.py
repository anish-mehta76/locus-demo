"""Marks the places people come to a city to see, in every city outside the New York area (metro.py does those), and adds the ones that
were missing. How famous is how many languages have a Wikipedia article on it. Places already in the app are never moved or renamed, so
anything saved stays saved. Safe to run again. Run after borders.py.
  python famous.py <public/data>    (reads raw/famous.json from famous_pull.py)"""
import glob, json, math, re, sys, unicodedata
from collections import Counter, defaultdict
import numpy as np, shapely
from outlines_shapes import area
OUT = sys.argv[1]; raw = json.load(open('raw/famous.json')); types = raw['types']
STOP = {'the', 'of', 'and', 'at', 'in', 'a', 'inc', 'llc', 'co', 'national', 'memorial'}
def words(s): return re.sub(r'[^a-z0-9 ]', ' ', unicodedata.normalize('NFKD', re.sub(r"['’.]", '', s.lower())).encode('ascii', 'ignore').decode()).split()
GONE = re.compile(r'destroyed|demolished|defunct|^former|abandoned|proposed|unfinished|closed|shipwreck|airport|aviation|air base|accident|crime|battle|event|festival|housing|apartment|embassy|consulate|power station|\bschool|universit|college|campus|hospital|jail|radio station|television|metro station|railway line|tram|neighborhood|human settlement|^city|city in|team|newspaper|condominium|roller coaster|river|creek|watershed|submarine$|street circuit|film|award')
# These rule out an office tower, but not a museum that happens to be run by a nonprofit.
DULL = re.compile(r'road|street$|district|town$|company|business|organi[sz]ation|partnership|hotel|casino|resort|military|headquarters|mall|shopping cent|prison|railway station|train station|private|agency')
# Sights whose type doesn't say so: a bell, a street, a courthouse turned museum.
ICONS = {'Liberty Bell': ('landmarks', 'landmark'), 'Independence Hall': ('landmarks', 'historic site'), 'Pike Place Market': ('landmarks', 'market hall'), 'Reading Terminal Market': ('landmarks', 'market hall'), 'Lexington Market': ('landmarks', 'market hall'), 'Faneuil Hall': ('landmarks', 'market hall'), 'Las Vegas Strip': ('landmarks', 'landmark'), 'Fremont Street Experience': ('landmarks', 'landmark'), 'Bellagio (resort)': ('landmarks', 'landmark'), 'Fountains of Bellagio': ('landmarks', 'landmark'), 'Lombard Street (San Francisco)': ('landmarks', 'landmark'), "Fisherman's Wharf, San Francisco": ('landmarks', 'landmark'), 'Pier 39': ('landmarks', 'landmark'), 'Alcatraz Island': ('landmarks', 'historic site'), 'Golden Gate Bridge': ('landmarks', 'bridge'), 'Griffith Observatory': ('landmarks', 'landmark'), 'Eastern State Penitentiary': ('landmarks', 'historic site'), 'Alamo Mission': ('landmarks', 'historic site'), 'Alamo Mission in San Antonio': ('landmarks', 'historic site'), 'Bourbon Street': ('landmarks', 'landmark'), 'Beale Street': ('landmarks', 'landmark'), 'Preservation Hall': ('stage', 'music'), 'Graceland': ('landmarks', 'historic site'), 'Ryman Auditorium': ('stage', 'music'), 'Kennedy Center': ('stage', 'music'), 'Red Rocks Amphitheatre': ('stage', 'music'), 'Union Station (Denver)': ('landmarks', 'landmark'), 'Denver Union Station': ('landmarks', 'landmark'), 'Fenway Park': ('landmarks', 'stadium'), 'Oriole Park at Camden Yards': ('landmarks', 'stadium'), 'Inner Harbor': ('landmarks', 'landmark'), 'Fort McHenry': ('landmarks', 'historic site'), 'Gateway Arch': ('landmarks', 'landmark'), 'The Pentagon': None, 'Library of Congress': ('landmarks', 'landmark'), 'Supreme Court Building': ('landmarks', 'landmark'), 'Arlington National Cemetery': ('landmarks', 'landmark'), 'Forsyth Park': ('parks', 'park'), 'San Antonio River Walk': ('landmarks', 'landmark'), 'Ferry Building': ('landmarks', 'market hall'), 'San Francisco Ferry Building': ('landmarks', 'market hall'), 'Washington Monument (Baltimore)': ('landmarks', 'landmark'), 'Sphere (venue)': ('stage', 'music')}
SKIP = {'Playboy Mansion', 'White House Rose Garden', 'Rose Garden', 'Oval Office', 'Victorious Youth', 'Statue of Freedom', 'Hawthorne Works', 'Living Computers: Museum + Labs', 'Cinerama Dome', 'The Pentagon', 'Lockheed Martin X-55', 'ARCO Arena', 'Fort Pontchartrain du Détroit', 'USS Hazard', 'Sons of the American Revolution',
  'Aon Center', 'Smithsonian Institution', 'Psychiatry: An Industry of Death', 'Carnegie Museums of Pittsburgh', 'Mullin Automotive Museum', 'Fort Brown', 'Windsor Sculpture Park', 'Vincent Thomas Bridge', 'American Alliance of Museums',
  'Statue of Liberty National Monument', 'Liberty Bell (Portland, Oregon)', "People's Park (Berkeley)", "People's Park", 'One Museum Park', 'The Art Institute of Seattle', 'Art Institute of Seattle', 'Hard Rock Hotel and Casino (Las Vegas)', 'Hard Rock Hotel and Casino', 'Contemporary Jewish Museum', 'Chase Promenade', 'Buseck Center for Meteorite Studies', 'Death and the Sculptor'}
TAKEN_DOWN = re.compile(r'Confederate|Robert E\. Lee|Jefferson Davis|Stonewall Jackson|J\. ?E\. ?B\. Stuart')
RULES = [(r'\bzoo\b|aquarium', ('museums', 'zoo'), 5), (r'botanical garden|arboretum|japanese garden', ('parks', 'garden'), 4), (r'planetarium|museum$|art museum|^museum|history museum|science museum|museum of', ('museums', 'museum'), 6),
  (r'opera house', ('stage', 'opera house'), 6), (r'concert hall|music venue|performing arts center|amphitheat', ('stage', 'music'), 7), (r'theatre building|^theater$|^theatre$', ('stage', 'theater'), 7), (r'movie palace', ('stage', 'theater'), 7),
  (r'amusement park|ferris wheel', ('landmarks', 'amusement park'), 10), (r'stadium|baseball venue|baseball park|^arena$|indoor arena|american football field|soccer venue', ('landmarks', 'stadium'), 14),
  (r'\bbeach\b', ('parks', 'beach'), 5), (r'nature reserve|wildlife refuge', ('parks', 'trail'), 6), (r'(urban|public|municipal|city|state|national|national historical|theme|waterfront) park$|^park$|^garden$|public garden|national historic site', ('parks', 'park'), 6),
  (r'market hall|public market|food hall|^market$|farmers. market', ('landmarks', 'market hall'), 5),
  (r'monument|memorial|statue|sculpture|fountain|^square|town square|plaza|observation|museum ship|triumphal|promenade|boardwalk|^pier$|installation art|^sign$|landmark sign', ('landmarks', 'landmark'), 6),
  (r'lighthouse|^fort$|fortification|historic house|mansion|^castle', ('landmarks', 'historic site'), 9), (r'bridge', ('landmarks', 'bridge'), 16),
  (r'cathedral|observation tower|capitol|^tower$|basilica|city hall|church building|public library|^library|funicular|cable car|tourist attraction', ('landmarks', 'landmark'), 15), (r'skyscraper', ('landmarks', 'landmark'), 45)]
SURE = 16  # rules before this one say what a place is, whoever runs it
FOODS = re.compile(r'restaurant|pizzeria|delicatessen|bakery|coffeehouse|^caf|steakhouse|diner$|tavern|^bar$|gay bar|brewery|nightclub|bookstore|bookshop|record shop|cinema|movie theater|comedy club|jazz club')
index = json.load(open(f'{OUT}/index.json')); kinds = [tuple(k) for k in index['kinds']]; SEE = ('landmarks', 'parks', 'museums', 'stage')
best = {}
for rows in raw['boxes'].values():
    for r in rows: best[r[0]] = r
W = []
for q, title, c, n, ty, end in best.values():
    t = [types.get(x, x).lower() for x in ty]; name = re.sub(r' \([^)]*\)$', '', title)
    if title in SKIP or name in SKIP or TAKEN_DOWN.search(title) or (title not in ICONS and (end or any(GONE.search(x) for x in t))) or re.search(r'Historic District|^List of|Metropolitan|\bCounty\b.*(Court|Jail)|\bMedical\b|Temple \(', title): continue
    i, rule = next(((i, (k, m)) for i, (pat, k, m) in enumerate(RULES) if any(re.search(pat, x) for x in t)), (99, None))
    if re.search(r'\bMuseum\b|Institute of Art|Art Institute|Gallery of Art|Hall of Fame$', title) and (not rule or rule[0][0] != 'museums'): i, rule = 0, (('museums', 'museum'), 6)
    if re.search(r'\bAquarium$|\bZoo$', title): i, rule = 0, (('museums', 'zoo'), 5)
    if i >= SURE and any(DULL.search(x) for x in t): rule = None
    if title in ICONS: rule = (ICONS[title], 0)
    if not rule and not any(FOODS.search(x) for x in t): continue
    if rule and rule[0][0] != 'museums': name = re.sub(r', [A-Z][A-Za-z ]+$', '', name)  # "Fisherman's Wharf, San Francisco"
    lng, lat = map(float, re.findall(r'-?[\d.]+', c)[:2]); W.append((name, lat, lng, n, *(rule or (None, 0))))
print(len(best), 'known to Wikidata,', len(W), 'worth a visit'); WX = shapely.STRtree([shapely.Point(w[2], w[1]) for w in W])
marked = added = 0; top = {}
for path in sorted(glob.glob(f'{OUT}/??.json')):
    data = json.load(open(path)); changed = False
    for row in (r for r in index['cities'] if r[0] in data and r[0] not in ('new-york-ny', 'westchester-ny', 'long-island-ny')):
        c = data[row[0]]; shapes = [area(b) for b in c.get('b', [])]
        if not shapes: continue
        whole = shapely.union_all([s for s in shapes if not s.is_empty], grid_size=1e-5); k = math.cos(math.radians(row[3])); town = set(words(row[1])) | {'city', 'center', 'centre'}
        key = lambda s: frozenset([w for w in words(s) if w not in STOP and w not in town] or words(s))
        def same(a, b):
            n = len(a & b); return bool(n) and (n == min(len(a), len(b)) and n / max(len(a), len(b)) >= .6 or n / len(a | b) >= .67)
        km = lambda p, w: math.hypot(p[2] - w[1], (p[3] - w[2]) * k) * 111.2
        for p in c['p']: del p[6:]
        P = [(p, key(p[0])) for p in c['p']]; new = []; near = whole.buffer(.004)
        for i in sorted(WX.query(near, 'contains'), key=lambda i: -W[i][3]):
            w = W[i]; name, lat, lng, n, kind, least = w; nk = key(name); fame = 3 if n >= 25 else 2 if n >= 9 else 1
            hit = [p for p, pk in P if same(nk, pk) and km(p, w) < (.9 if kinds[p[1]][0] in SEE and kind else .3) and (kinds[p[1]][0] in SEE) == bool(kind)]
            if hit:
                p = min(hit, key=lambda p: km(p, w))
                if len(p) == 6: p.append(fame); marked += 1
            elif kind and n >= least and len(name) <= 42 and not any(same(nk, pk) and km(p, w) < 1.5 for p, pk in P) and len(new) < 45:
                pt = shapely.Point(lng, lat); h = min(range(len(shapes)), key=lambda j: (shapes[j].distance(pt) if not shapes[j].is_empty else 9, math.hypot(c['h'][j][1] - lat, (c['h'][j][2] - lng) * k)))
                p = [name, kinds.index(kind), round(lat, 5), round(lng, 5), h, '', fame]; new.append(p); P.append((p, nk)); c['p'].append(p); added += 1
        cnt = Counter(p[4] for p in c['p'])
        for i, h in enumerate(c['h']): h[4] = cnt[i]
        row[7] = len(c['p']); changed = True
        top[row[0]] = [f'{p[0]} ({p[6]})' for p in sorted((p for p in c['p'] if len(p) > 6), key=lambda p: -p[6])]
    if changed: json.dump(data, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(index, open(f'{OUT}/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(marked, 'marked,', added, 'added;', sum(len(v) > 0 for v in top.values()), 'cities have at least one')
json.dump(top, open('raw/famous_check.json', 'w'), indent=0)
