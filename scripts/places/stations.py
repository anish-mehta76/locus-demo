"""Where a day can start: the main train stations, transit centers and airports of every city, written to `s` in its file.
Stations come from OpenStreetMap, how big each one is from Wikidata, airports from OurAirports (public domain).
  python3 stations.py <public/data> pull <raw>     downloads the sources once into <raw>
  python3 stations.py <public/data> <raw> [list]   picks the stations (`list` prints them and writes nothing)
Plans keep a start's name and pin, not its number, so the order can change. Needs numpy and shapely."""
import csv, json, math, re, sys, time, urllib.parse, urllib.request
from collections import defaultdict
from pathlib import Path

UA = {'User-Agent': 'city-guide-data-build/1.0'}
# Names people use, where the sources have something longer. None leaves a place out.
CALLED = {'BOS': 'Logan Airport', 'JFK': 'JFK Airport', 'LGA': 'LaGuardia Airport', 'EWR': 'Newark Airport', 'ORD': 'O’Hare Airport', 'MDW': 'Midway Airport', 'LAX': 'Los Angeles Airport', 'BUR': 'Burbank Airport',
  'SFO': 'San Francisco Airport', 'OAK': 'Oakland Airport', 'SJC': 'San José Airport', 'DCA': 'Reagan National Airport', 'IAD': 'Dulles Airport', 'BWI': 'Baltimore/Washington Airport', 'ATL': 'Atlanta Airport',
  'IAH': 'Bush Intercontinental Airport', 'HOU': 'Hobby Airport', 'DFW': 'Dallas Fort Worth Airport', 'DAL': 'Love Field', 'MSP': 'Minneapolis–Saint Paul Airport', 'MKE': 'Milwaukee Airport', 'SDF': 'Louisville Airport',
  'MSY': 'New Orleans Airport', 'SEA': 'Seattle–Tacoma Airport', 'PHX': 'Phoenix Sky Harbor Airport', 'LAS': 'Las Vegas Airport', 'SNA': 'John Wayne Airport', 'BOI': 'Boise Airport', 'ABQ': 'Albuquerque Sunport',
  'PBI': 'Palm Beach Airport', 'FLL': 'Fort Lauderdale Airport', 'PIE': 'St. Petersburg–Clearwater Airport', 'CVG': 'Cincinnati/Northern Kentucky Airport', 'PVD': 'Providence Airport', 'MCI': 'Kansas City Airport',
  'RSW': 'Southwest Florida Airport', 'ROC': 'Rochester Airport', 'MEM': 'Memphis Airport', 'CLT': 'Charlotte Airport', 'DTW': 'Detroit Airport', 'CMH': 'Columbus Airport', 'CLE': 'Cleveland Airport', 'BNA': 'Nashville Airport', 'AUS': 'Austin Airport',
  'OMA': 'Omaha Airport', 'OKC': 'Oklahoma City Airport', 'TUS': 'Tucson Airport', 'ISP': 'Long Island MacArthur Airport', 'HPN': 'Westchester County Airport', 'SWF': 'Stewart Airport', 'HNL': 'Honolulu Airport', 'TRI': 'Tri-Cities Airport', 'MSO': 'Missoula Airport'}
# Ones everybody starts from that the scores would leave out or put too low.
# The name in OpenStreetMap, and after "=" the one to show.
FIRST = {c: [x.strip() for x in v.split(';')] for c, v in {
  'new-york-ny': 'Grand Central Terminal; New York Penn Station=Penn Station; Atlantic Avenue–Barclays Center=Atlantic Terminal; Times Square–42nd Street; 14th Street–Union Square=Union Square Station; Fulton Street; World Trade Center; 42nd Street–Port Authority Bus Terminal=Port Authority Bus Terminal; Jamaica; Harlem–125th Street; St. George Terminal=St. George Ferry Terminal; 59th Street–Columbus Circle=Columbus Circle Station',
  'boston-ma': 'South Station; North Station; Back Bay; Park Street; Ruggles; Copley; Forest Hills',
  'chicago-il': 'Chicago Union Station=Union Station; Ogilvie Transportation Center; Clark/Lake; Millennium Station; LaSalle Street Station; Roosevelt; Belmont; Fullerton; Jefferson Park',
  'san-francisco-ca': 'San Francisco Ferry Building=Ferry Building; Salesforce Transit Center; San Francisco 4th & King Street=Caltrain Station, 4th and King; Embarcadero; Powell Street; Civic Center=Civic Center Station; 16th Street Mission; 24th Street Mission; Balboa Park',
  'los-angeles-ca': 'Los Angeles Union Station=Union Station; 7th Street/Metro Center; Hollywood/Highland; Hollywood/Vine; North Hollywood; Van Nuys; Wilshire/Western; LAX/Metro Transit Center',
  'washington-dc': 'Washington Union Station=Union Station; Metro Center; L\'Enfant Plaza; Gallery Place; Dupont Circle; Foggy Bottom–GWU',
  'philadelphia-pa': 'Philadelphia 30th Street Station=30th Street Station; Jefferson Station; Suburban Station; 15th Street; 69th Street Transportation Center; Frankford Transportation Center',
  'seattle-wa': 'Seattle King Street Station=King Street Station; Westlake; Capitol Hill; University of Washington; Northgate',
  'atlanta-ga': 'Five Points; Peachtree Center; Arts Center=Arts Center Station; Midtown; Lindbergh Center',
  'san-jose-ca': 'San Jose Diridon Transit Center=Diridon Station; Berryessa/North San José',
  'miami-fl': 'Miami Central=MiamiCentral Station; Miami Intermodal Center; Government Center',
  'minneapolis-mn': 'Warehouse District/Hennepin Avenue; Nicollet Mall; U.S. Bank Stadium', 'saint-paul-mn': 'Saint Paul Union Depot=Union Depot',
  'cleveland-oh': 'Cleveland; Tower City', 'pittsburgh-pa': 'Pittsburgh Union Station=Union Station; Steel Plaza; Station Square',
  'dallas-tx': 'Dallas Union Station=Union Station; West End; Pearl/Arts District; CityPlace/Uptown; SMU/Mockingbird',
  'houston-tx': 'Houston Station=Houston Amtrak Station; Downtown Transit Center; Central Station Main; Texas Medical Center Transit Center; Northwest Transit Center',
  'oakland-ca': 'Oakland-Jack London Square=Jack London Square Station; Oakland City Center - 12th Street=12th Street Station; 19th Street Oakland=19th Street Station; Rockridge; MacArthur; Fruitvale',
  'san-diego-ca': 'San Diego=Santa Fe Depot; Old Town Transit Center; 12th & Imperial Transit Center; San Ysidro Transit Center',
  'saint-louis-mo': 'Saint Louis Gateway; Union Station; 8th & Pine; Stadium; Central West End; Forest Park-DeBaliviere', 'charlotte-nc': 'Charlotte; Charlotte Transportation Center; 7th Street',
  'denver-co': 'Union Station; Central Park; 38th & Blake; Colorado', 'milwaukee-wi': 'Milwaukee=Milwaukee Intermodal Station',
  'westchester-ny': 'White Plains; Yonkers; New Rochelle; Tarrytown; Croton-Harmon; Mount Vernon East; Scarsdale; Peekskill',
  'long-island-ny': 'Hicksville; Ronkonkoma; Mineola; Huntington; Babylon; Long Beach; Port Washington; Garden City; Freeport',
}.items()}
AIR = {'westchester-ny': ['HPN', 'LGA'], 'long-island-ny': ['ISP', 'JFK', 'LGA']}
# Put right where OpenStreetMap has a typo or a name only the agency uses.
SHOWN = {'MATA Willian Hudson Transit Center - Bus Terminal': 'William Hudson Transit Center', 'Jason Hargove Transit Center': 'Jason Hargrove Transit Center', 'Music City Central MTA Bus Terminal': 'Music City Central'}

def pull(catalog, raw):
    raw.mkdir(parents=True, exist_ok=True)
    def get(name, url, data=None):
        if (raw / name).exists(): return
        with urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=900) as r: (raw / name).write_bytes(r.read())
        time.sleep(5)
    get('ourairports.csv', 'https://davidmegginson.github.io/ourairports-data/airports.csv')
    q = '''[out:json][timeout:800];area["ISO3166-1"="US"][admin_level=2]->.u;
(nwr["railway"="station"](area.u);nwr["public_transport"="station"](area.u);nwr["amenity"~"^(bus_station|ferry_terminal)$"](area.u););out tags center;'''
    get('osm_stations.json', 'https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode())
    # Bus hubs that are only drawn as a building or as their stops.
    hub = '(Transit|Transfer|Transportation|Intermodal|Multimodal) (Center|Centre|Station|Terminal|Plaza|Hub)'
    q = f'''[out:json][timeout:550];area["ISO3166-1"="US"][admin_level=2]->.u;
(nwr["public_transport"]["name"~"{hub.replace('Transit|', 'Transit|Bus|')}",i](area.u);nwr["building"]["name"~"{hub.replace('(Transit|Transfer', '(Transit|Bus|Bus Transfer')}",i](area.u);nwr["highway"="bus_stop"]["name"~"{hub}",i](area.u););out tags center;'''
    get('osm_hubs.json', 'https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode())
    wd = lambda types, more: 'https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(f'''SELECT ?i (SAMPLE(?n) AS ?n) (MAX(?r) AS ?riders) {more[0]} WHERE {{
 VALUES ?t {{ {types} }} ?i wdt:P31/wdt:P279* ?t; wdt:P17 wd:Q30; wikibase:sitelinks ?n. OPTIONAL {{ ?i wdt:P3872 ?r }} {more[1]} }} GROUP BY ?i''')
    for name, types, more in [('wd_rail.json', 'wd:Q55488 wd:Q928830', ('', '')), ('wd_air.json', 'wd:Q1248784', ('(SAMPLE(?a) AS ?iata)', '?i wdt:P238 ?a.'))]:
        if (raw / name).exists(): continue
        get(name + '.part', wd(types, more)); rows = json.loads((raw / (name + '.part')).read_text())['results']['bindings']
        (raw / name).write_text(json.dumps([{k: v['value'] for k, v in r.items()} for r in rows])); (raw / (name + '.part')).unlink()

def km(a, b, c, d): return math.hypot(a - c, (b - d) * math.cos(math.radians(a))) * 111.2
def num(x):
    try: return float(x or 0)
    except ValueError: return 0
SAYS = re.compile(r'(?i)\b(station|terminal|cent(er|re)|hub|depot|airport|plaza|transit mall|park ?(and|&|n) ?ride|building|stop|intermodal|landing)\b')
def same(n): return re.sub(r'[^a-z0-9]|station|terminal|amtrak|^the |greyhound|bus ', '', n.lower())
def tidy(n, t):
    n = re.sub(r"\s*[\(\[].*?[\)\]]|\s+-\s+(amtrak|greyhound).*$|,? [A-Z]{2}$", '', re.split(r'\s*;\s*', n)[0], flags=re.I).strip(' -–')
    if n in SHOWN: return SHOWN[n]
    n = re.sub(r'(?i)\b(railroad|railway|amtrak|train|bus|metro-north|metrolink|light rail|lirr) station$', 'Station', n).strip()
    n = re.sub(r'(?i)^(amtrak|greyhound)\s*[-–:]?\s*', '', n)
    n = re.sub(r'(?i)^(cota|abqride|abq ride|sun metro|pace|rmtd|barta|marta|mata) (?=\w+ \w+)|,? transit station$', lambda m: ' Station' if 'station' in m[0].lower() else '', n).replace(' & ', ' & ').replace('Centre', 'Center')
    n = re.sub(r'(?i) (amtrak|transit ctr|ctr)$', lambda m: ' Transit Center' if 'ctr' in m[1].lower() else '', n)
    if not same(n): return ''
    if n.isupper() and len(n) > 5: n = n.title()
    if n[:1].islower(): n = n[0].upper() + n[1:]
    n = re.sub(r' station$', ' Station', n).strip()
    return n if SAYS.search(n) else f'{n} Station'
# Loops inside an airport or a resort, ski lifts, museum railways, freight yards and places nobody can board.
NOT_ONE = re.compile(r'(?i)\b(terminal [a-z0-9]$|terminals? \d|concourse|gates?\b|rental car|skyway|people ?mover|airtrain|skytrain|parking|garage|yard|junction|siding|interlocking|museum|zoo|historic|scenic|excursion|lift|gondola|tram\b|maintenance|calico|manitou|cog|pikes peak|spassburg|crackaxle|brooklyn village|able & ready|inc|llc|southbound|northbound|bus (bay|loop|stop|shelter|garage|barn|lane)|school|layover|platform|track \d|former|closed|abandoned|proposed|water taxi|cruise|sightseeing|disney|magic kingdom|epcot|tours?|charter|stage \d|cargo|freight|boat ramp|dock|pier \d|greyhound maintenance|flixbus|bus lines|limousine|express lines|miniature|subdivision|megabus|taxi|lot \d+)\b')
NOT_BY = re.compile(r'(?i)expresstram|otis|disney|scenic|heritage|museum|historical|tourist|busch|six flags|universal|airtrain|skylink|plane train|air[- ]?rail|zoo|cog railway|excursion|cruise|bnsf railway$|union pacific( railroad)?$|norfolk southern|csx|university.*shuttle|school district')

def gather(raw):
    load = lambda n: json.loads((raw / n).read_text())
    known = {}
    for r in load('wd_rail.json'):
        q = r['i'].rsplit('/', 1)[1]; n, riders = num(r.get('n')), num(r.get('riders'))
        known[q] = (max(n, known.get(q, (0, 0))[0]), max(riders, known.get(q, (0, 0))[1]))
    found = []
    for e in load('osm_stations.json')['elements']:
        t, at = e['tags'], e.get('center', e); name = t.get('name:en') or t.get('name')
        if not name or 'lat' not in at or t.get('aerialway') or t.get('station') in ('miniature', 'funicular', 'monorail', 'people_mover'): continue
        by = f"{t.get('network', '')};{t.get('operator', '')}"
        if NOT_ONE.search(name) or NOT_BY.search(by) or NOT_BY.search(name) or t.get('usage') == 'tourism' or t.get('access') in ('private', 'no') or t.get('disused') == 'yes' or t.get('highway') == 'bus_stop': continue
        rail = t.get('railway') == 'station' or t.get('train') == 'yes' or t.get('subway') == 'yes' or t.get('light_rail') == 'yes'
        ferry, bus = t.get('amenity') == 'ferry_terminal', t.get('amenity') == 'bus_station'
        n, riders = known.get(t.get('wikidata'), (0, 0))
        if t.get('train') == 'no' and not (t.get('subway') == 'yes' or t.get('light_rail') == 'yes' or bus): continue
        if rail and not (t.get('network') or t.get('wikidata') or t.get('subway') == 'yes'): continue
        # Plenty of bus rows are a ticket counter or a depot.
        if not rail and not ferry and not t.get('wikidata') and not re.search(r'(?i)transit|transport|transfer|inter-?modal|multi-?modal|\bhub\b|metro ?cent|bus (station|terminal)$|central|downtown|greyhound|mobility|park ?(and|&|n|-n-) ?ride', name): continue
        if not tidy(name, t): continue
        if ferry and n < 4 and not t.get('wikidata'): continue
        amtrak = 'amtrak' in by.lower() or 'amtrak' in name.lower()
        score = 6 * amtrak + (2.5 if t.get('train') == 'yes' or t.get('subway') == 'yes' else 1.5) * (rail and not amtrak) + min(n, 25) * .22 + (math.log10(riders / 1e5) * 1.3 if riders > 1e5 else 0) + .8 * (t.get('subway') == 'yes') + .5 * (rail and t.get('bus') == 'yes') + .5 * bool(t.get('wikidata'))
        if re.search(r'(?i)union station|grand central|penn(sylvania)? station|central station|inter ?modal|transportation center|(central|downtown|main).*(transit|station|terminal)|transit cent(er|re)', name): score += 2
        if re.search(r'(?i)park ?(and|&|n) ?ride|transfer', name): score -= 1
        found.append({'n': tidy(name, t), 'lat': at['lat'], 'lng': at['lon'], 'w': score, 'rail': rail, 'amtrak': bool(re.fullmatch(r'(?i)[;\s]*(amtrak[^;]*[;\s]*)+', by)), 'big': amtrak or t.get('building') == 'train_station'})
    for e in load('osm_hubs.json')['elements']:
        t, at = e['tags'], e.get('center', e); name = t['name']
        if 'lat' not in at or t.get('railway') or t.get('access') in ('private', 'no'): continue
        m = re.search(r"(?i)([^()/;,@:]*?\b(?:Transit|Bus|Transfer|Transportation|Intermodal|Multimodal) (?:Transfer |Transit )?(?:Center|Centre|Station|Terminal|Plaza|Hub))\b", name); n = m and re.sub(r'(?i)^.* (at|to|from|near|&) ', '', m[1]).strip(' -–')
        if not n or not tidy(n, t) or re.search(r'(?i) - | bus plaza$|^bus |rapid transit|depart|arriv|senior|^city of|\bexit \d', n) or NOT_ONE.search(re.sub(r'(?i)[ -]+(bay|stall|stop|gate|platform|bus bay)s? .*$', '', name)) or NOT_BY.search(f"{name};{t.get('operator', '')}"): continue
        found.append({'n': tidy(n, t), 'lat': at['lat'], 'lng': at['lon'], 'w': 1.5 + .5 * ('building' in t), 'rail': False, 'amtrak': False, 'big': False, 'hub': True})
    found.sort(key=lambda s: -s['w']); out, near = [], defaultdict(list)
    for s in found:  # one station is often several rows: the building, each line, the buses outside
        cell = (round(s['lat'], 2), round(s['lng'], 2)); k = same(s['n'])
        twin = next((o for a in (-.01, 0, .01) for b in (-.01, 0, .01) for o in near[round(cell[0] + a, 2), round(cell[1] + b, 2)]
            if (d := km(s['lat'], s['lng'], o['lat'], o['lng'])) < .12 or d < .6 and (same(o['n']) == k or k and len(k) > 4 and (k in same(o['n']) or same(o['n']) in k and len(same(o['n'])) > 4))), None)
        if twin:
            twin['also'] = twin.get('also', []) + [s['n']]; twin['w'] += min(1.5, max(0, s['w']) * .25)
            continue
        out.append(s); near[cell].append(s)
    fly = {}
    for r in load('wd_air.json'): fly[r.get('iata')] = max(fly.get(r.get('iata'), 0), num(r.get('riders')))
    air = []
    for r in csv.DictReader(open(raw / 'ourairports.csv')):
        if r['iso_country'] != 'US' or r['scheduled_service'] != 'yes' or not r['iata_code'] or r['type'] not in ('large_airport', 'medium_airport', 'small_airport'): continue
        name = CALLED.get(r['iata_code']) or re.sub(r'\s+', ' ', re.sub(r'(?i)\b(international|regional|municipal|memorial)\b|\s*[/(].*$', '', r['name'])).strip()
        if not re.search(r'(?i)airport|airpark|field|sunport|port$', name): name += ' Airport'
        air.append({'code': r['iata_code'], 'n': f"{name} ({r['iata_code']})", 'lat': float(r['latitude_deg']), 'lng': float(r['longitude_deg']), 'riders': fly.get(r['iata_code'], 0), 'size': r['type']})
    return out, air

def pick(city, d, population, stations, air, name):
    import numpy as np, shapely as geo
    shape = geo.union_all([geo.make_valid(geo.Polygon(np.cumsum(np.array(r).reshape(-1, 2), axis=0) / 1e5)) for rings in d['b'] for r in rings if len(r) >= 6])
    lat, lng = sum(h[1] for h in d['h']) / len(d['h']), sum(h[2] for h in d['h']) / len(d['h'])
    size = max(km(lat, lng, h[1], h[2]) for h in d['h']) + 1
    want = 15 if population > 5e6 else 13 if population > 2e6 else 12 if population > 1e6 else 10 if population > 6e5 else 8 if population > 3e5 else 6 if population > 1.5e5 else 5 if population > 8e4 else 4
    def away(s): return shape.distance(geo.Point(s['lng'], s['lat'])) * 100
    near = [dict(s) for s in stations if km(lat, lng, s['lat'], s['lng']) < size + 14]
    for s in near: s['away'] = away(s)
    inside = [s for s in near if s['away'] < .4]
    # Airports people fly into, not every strip with a flight: the nearest, then other big ones about as handy.
    flights = sorted((dict(a, km=km(lat, lng, a['lat'], a['lng'])) for a in air), key=lambda a: a['km'])
    flights = [a for a in flights if a['km'] < (75 if a['riders'] > 4e5 or a['size'] == 'large_airport' else 40)]
    main = [a for a in flights if a['riders'] > 2e6 or a['size'] == 'large_airport'] or [a for a in flights if a['riders'] > 2e5] or flights
    fly = [a for a in flights + air if a['code'] in AIR[city]] if city in AIR else [a for a in main if a['km'] <= main[0]['km'] + 35 and a['km'] < max(45, main[0]['km'] + 1)][:3 if population > 6e5 else 2 if population > 1e5 else 1]
    fly = list({a['code']: a for a in fly}.values())
    first = []
    for wanted in FIRST.get(city, []):
        n, _, shown = wanted.partition('=')
        s = next((s for s in near if s not in first and same(s['n']) == same(n)), None) or next((s for s in near if s not in first and any(same(a) == same(n) for a in s.get('also', []))), None)
        if s: s['n'] = shown or (n if SAYS.search(n) else f'{n} Station'); first.append(s)
        else: print('NOT FOUND', city, n, file=sys.stderr)
    near = [s for s in near if s in first or not re.search(r'(?i)airport', s['n'])]
    for s in near:
        if re.fullmatch(r'(?i)(bus |downtown )?(transit|transfer|transportation|intermodal|multimodal) (center|station|terminal|plaza|hub)|(central|greyhound|bus) (station|terminal)', s['n']) and s['away'] < .4 and not s['n'].startswith('Downtown'): s['n'] = f'{name} {s["n"]}'
        if s not in first and s['amtrak'] and same(s['n']) == same(name): s['n'] = f'{name} Amtrak Station'
    # The airport itself is on the list, so its stations needn't be.
    inside = [s for s in inside if s in first or not re.search(r'(?i)airport', s['n']) and all(km(s['lat'], s['lng'], a['lat'], a['lng']) > 1.6 for a in fly)]
    chosen = list(first)
    apart = max(.5, min(2.2, size / 9))
    def worth(s): return s['w'] + 1.3 * math.log1p(min((km(s['lat'], s['lng'], c['lat'], c['lng']) for c in chosen), default=5) / apart) - .06 * km(lat, lng, s['lat'], s['lng'])
    def best(pool, limit, least):
        while len(chosen) < limit:
            left = [s for s in pool if s not in chosen and all(same(s['n']) != same(c['n']) for c in chosen) and (not chosen or min(km(s['lat'], s['lng'], c['lat'], c['lng']) for c in chosen) > .35)]
            top = max(left, key=worth, default=None)
            if not top or worth(top) < least: return
            chosen.append(top)
    goal = max(want - len(fly), len(first))
    best([s for s in inside if not s.get('hub')], goal, 1)
    best(inside, min(goal, 6), 1)  # these fill up towns with little else
    if len(chosen) < 2:  # the next town's station beats none
        best([s for s in near if s['rail'] or s['w'] > 3], 2 if population > 5e4 else 1, 2.5)
    chosen += fly
    return [[s['n'], round(s['lat'], 5), round(s['lng'], 5)] for s in chosen]

if __name__ == '__main__':
    from catalog import Catalog
    catalog = Catalog(sys.argv[1])
    if sys.argv[2] == 'pull': pull(catalog, Path(sys.argv[3])); sys.exit()
    stations, air = gather(Path(sys.argv[2])); print(len(stations), 'stations,', len(air), 'airports', file=sys.stderr)
    for c in catalog.index['cities']:
        d = catalog.cities[c[0]]; s = pick(c[0], d, c[5], stations, air, c[1])
        if 'list' in sys.argv[3:]: print(c[0], c[5], [x[0] for x in s], sep='\t')
        else: d['s'] = s; catalog.touched.add(c[0])
    if 'list' not in sys.argv[3:]: catalog.save()
