"""Remove chain dining from the base and supplemental catalogs after import.
Run independently with python3 scripts/places/chains.py public/data.
"""
import json, re, sys, unicodedata
from pathlib import Path
from collections import Counter
from ids import pid

def key(name):
    ascii_name = unicodedata.normalize('NFKD', name.casefold())
    return re.sub('[^a-z0-9]', '', ascii_name)

brands = set(Path(__file__).with_name('chain-names.txt').read_text().split())
# These distinctive brands often add a store number, airport or mall name.
prefixes = """
7brewcoffee applebees arbys baskinrobbins blazepizza bojangles
bostonmarket buffalowildwings burgerking carlsjr cheesecakefactory chickfila
chilisgrill chipotlemexicangrill coldstonecreamery culvers dairyqueen daveshotchicken
deltaco dennysrestaurant dominos dunkin dutchbros einsteinbros
elpolloloco firehousesub firehousesubs fiveguys freddysfrozencustard hardees
hungryhowies ihop innoutburger jackinthebox jerseymikes jimmyjohns
jollibee kfc krispykreme krispykrunchy littlecaesars marcospizza
mcalistersdeli mcdonalds noodlescompany olivegarden outbacksteakhouse pandaexpress
panerabread papajohns papamurphy peetscoffee pizzahut popeyes
pretamanger qdoba quiznos raisingcanes scooterscoffee shakeshack
sonicdrivein starbucks subway[0-9] subwayexpress subwayrestaurant subwaysandwiches
sweetgreen tacobell tacojohns thecheesecakefactory timhortons tropicalsmoothiecafe
wafflehouse wendys whataburger whitecastle wingstop wingstreet
zaxbys
""".split()
prefix = re.compile(r"^(?:" + "|".join(prefixes) + ")")

# Co-branded counters and franchisee names can put the brand after the operator.
embedded = re.compile(r'starbucks|mcdonalds|dunkindonuts|burgerking|tacobell|pizzahut|chickfila|pandaexpress|chipotlemexicangrill|krispykreme|panerabread|jackinthebox|dominospizza|subwaysandwich|macdonalds|innoutburger|dairyqueen|wendysrestaurant|littlecaesars|baskinrobbins|timhortons|krispykrunchy|jerseymikes|tropicalsmoothiecafe')

def chain(name):
    if embedded.search(key(name)): return True
    name = re.split(r'(?i)\bd[./]?b[./]?a\b', name)[-1].strip()
    n = key(re.split(r'\s+(?:#|– |— |- |@ |\()', name, 1)[0])
    return n in brands or bool(prefix.match(n)) or (n.startswith('subway') and 'station' not in n)

def clean_links(root, deleted):
    if not deleted: return
    moved = root / 'moved.json'
    for file in [moved, *root.glob('about-*.json')]:
        if not file.exists(): continue
        data = json.loads(file.read_text())
        field = 'places' if file == moved else 'p'
        links = data[field]
        kept = {k:v for k,v in links.items() if (v if file == moved else k) not in deleted}
        if len(links) != len(kept):
            data[field] = kept
            file.write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')))

def prune(index, cities, root):
    deleted = set()
    removed = Counter()
    for row in index['cities']:
        d = cities[row[0]]
        labels = d.get('cuisines', {})
        remapped = {}
        for part in ('p','r'):
            if part not in d: continue
            kept = []
            for j,p in enumerate(d[part]):
                if index['kinds'][p[1]][0] in ('food','drinks') and chain(p[0]):
                    removed[part] += 1
                    row[7] -= 1
                    if part == 'p':
                        deleted.add(pid(row[0], p))
                        d['h'][p[4]][4] -= 1
                    continue
                if part == 'p':
                    label = labels.get(j) or labels.get(str(j))
                    if label: remapped[len(kept)] = label
                kept.append(p)
            d[part] = kept
        if remapped: d['cuisines'] = remapped
        else: d.pop('cuisines',None)
    clean_links(root, deleted)
    return removed

if __name__ == '__main__':
    root = Path(sys.argv[1])
    index = json.loads((root/'index.json').read_text())
    states = {s:json.loads((root/(s+'.json')).read_text()) for s in {c[2] for c in index['cities']}}
    removed = prune(index, {c:d for state in states.values() for c,d in state.items()}, root)
    print('Removed',sum(removed.values()), dict(removed))
    if removed:
        for s, data in {**states, 'index':index}.items():
            (root/(s+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')))
