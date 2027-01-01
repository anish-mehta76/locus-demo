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
# Listed brands that also turn up with "Restaurant", a slogan or a branch name after them, and a few the list lacks.
prefixes += """
54thstreetgrill 54thstreetrestaurant 54thstreetscratch abuelosmexicanrestaurant anthonyscoalfired
bajafreshmexican barcelonawinebar bertuccis betterbuzzcoffee biggbycoffee blackbeardiner blackjackpizza blimpie bobevansrest bonchon
bucadibeppo burgerim caferiofresh californiapizzakitchen capriottis carinositalian carrows charleyscheesesteak charleysgrilled
charleysphilly chevysfreshmex claimjumper cocosbakery coopershawkwinery copelandscheesecake copelandsofneworleans costavida
crownfriedchicken cupbop dangelosandwich davebusters delfriscosgrille doghausbiergarten doughzonedumpling earlofsandwich eddievsprime
famousdavesb fatburgerandb fatburgerb flemingsprime fogodechao genkoreanbbq gloriajean goldencorral goldenkrust goodcentsdeli
goodtimesburger greatsteakpotato greatsteakandpotato guthrieschicken happyjoespizza hardrockcafe heinebrotherscoffee honeybakedham
islandsfine islandsrestaurant itsagrindcoffee jalexandersrest jimnnicks lasalsafresh lennysgrill lennyssub
louisianafamousfriedchicken lucillessmokehouse mariecallender mazziositalian mazziospizza mccormickschmick mellowmushroom
mightyquinns modernmarketeatery mochinut nestletollhouse nestletollhousecafe nobleromans nothingbundtcake
oldchicagopizza onthebordermexican perkinsamericanfood perkinsfamilyrestaurant perkinsrestaurant pfchang piccadillycafeteria pieology
pizzapatron pollocampero portillos potbellysandwich pretzelmaker pterrys rasushibar ribcrib rockyrococo rosatispizza
shakeyspizza shakeysusa showmars smokeybones strawhatpizza tacopalenque thekickincrab thetoastedyolk twistersburgers
victoricosmexican villageinnpancake villageinnrestaurant villaitaliankitchen westernsizzlin whichwich yoshinoya zpizza
""".split()
prefix = re.compile(r"^(?:" + "|".join(prefixes) + ")")
# Small regional chains whose names plenty of unrelated places share. Elsewhere, the name alone says nothing.
only_in = {name: set(states.split()) for name, states in {
    'amatos': 'ME NH VT MA', 'bumpers': 'MS', 'eltorito': 'CA AZ NV', 'jacks': 'AL GA MS TN', 'lucilles': 'CA AZ NV',
    'twisters': 'NM CO', 'valentinos': 'NE KS IA SD MN',
}.items()}
# Independents whose names happen to contain a brand's.
independent = re.compile(r'^hamburgerking|^wendyshouse')

# Co-branded counters and franchisee names can put the brand after the operator.
embedded = re.compile(r'starbucks|mcdonalds|dunkindonuts|burgerking|tacobell|pizzahut|chickfila|pandaexpress|chipotlemexicangrill|krispykreme|panerabread|jackinthebox|dominospizza|subwaysandwich|macdonalds|innoutburger|dairyqueen|wendysrestaurant|littlecaesars|baskinrobbins|timhortons|krispykrunchy|jerseymikes|tropicalsmoothiecafe')

def chain(name, state=None):
    if independent.search(key(name)): return False
    if embedded.search(key(name)): return True
    name = re.split(r'(?i)\bd[./]?b[./]?a\b', name)[-1].strip()
    n = key(re.split(r'\s+(?:#|– |— |- |@ |\()', name, maxsplit=1)[0])
    if state and n in only_in: return state in only_in[n]
    return n in brands or bool(prefix.match(n)) or (n.startswith('subway') and 'station' not in n)

LEGAL = re.compile(r'(?i)[\s,](?:l\.?l\.?c|inc|corp|ltd)\.?$')
FOOD = re.compile(r"(?i)restaur|caf[eé]|caff[eè]|gourmet|boba|\bpita|coffee|kitchen|grill|\bbar\b|pizz|deli\b|diner|bakery|bagel|bistro|food|burger|taco|taqueria|sushi|ramen|noodle|wing|chicken|bbq|b\.b\.q|barbe|steak|seafood|fish|crab|lobster|shrimp|oyster|sandwich|\bsubs?\b|donut|doughnut|\bteas?\b|juice|creamer|gelato|cuisine|eatery|cantina|trattoria|osteria|pho\b|wok\b|buffet|breakfast|brunch|lunch|dinner|dining|soup|salad|gyro|kabob|kebab|curry|dumpling|catering|tavern|\bpub\b|brew|espresso|smokehouse|cocina|comida|mariscos|panaderia|parrilla|pupus|churras|rotisserie|creole|cajun|vegan|empanada|burrito|tortilla|waffle|pancake|crepe|\beat|hibachi|teriyaki|thai|chinese|mexican|italian|indian|japanese|korean|greek|vietnam|halal|poke\b|soul|smoothie|sweets|dessert")
def paperwork(name, cuisine=''):
    """A company as it's registered, like "Dc Auto Tags Llc", with nothing to say it's somewhere to eat."""
    return not cuisine and bool(LEGAL.search(name)) and not FOOD.search(name)

def retire(root, rows, links):
    """Keeps what the app needs to show a removed place to anyone who had saved it. See src/data/index.ts."""
    file = root.parent.parent / 'src/data/retired.json'
    data = json.loads(file.read_text()) if file.exists() else {'places': {}, 'moved': {}}
    if rows is not None: data['places'] = rows
    data['moved'].update(links)
    row = lambda p: json.dumps(p, ensure_ascii=False, separators=(',',':'))
    body = ',\n'.join(json.dumps(c) + ':[' + ',\n'.join(map(row, ps)) + ']' for c, ps in sorted(data['places'].items()) if ps)
    file.write_text('{"places":{\n' + body + '\n},"moved":' + json.dumps(data['moved']) + '}\n')
def retired(root):
    file = root.parent.parent / 'src/data/retired.json'
    return json.loads(file.read_text())['places'] if file.exists() else {}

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
            if file == moved: retire(root, None, {k:v for k,v in links.items() if k not in kept})
            data[field] = kept
            file.write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')))

def prune(index, cities, root):
    deleted = set()
    removed = Counter()
    gone = retired(root)
    for row in index['cities']:
        d = cities[row[0]]
        # A rule that has since been corrected gives its places back.
        back = [p for p in gone.get(row[0], []) if not chain(p[0], row[2])]
        if back:
            gone[row[0]] = [p for p in gone[row[0]] if p not in back]
            d['p'] += back
            row[7] += len(back)
            for p in back: d['h'][p[4]][4] += 1
            removed['given back'] += len(back)
        labels = d.get('cuisines', {})
        remapped = {}
        for part in ('p','r'):
            if part not in d: continue
            kept = []
            for j,p in enumerate(d[part]):
                if index['kinds'][p[1]][0] in ('food','drinks') and (chain(p[0], row[2]) or (part == 'r' and paperwork(p[0], p[6]))):
                    removed[part if chain(p[0], row[2]) else 'paperwork'] += 1
                    row[7] -= 1
                    if part == 'p':
                        deleted.add(pid(row[0], p))
                        gone.setdefault(row[0], []).append(p)
                        d['h'][p[4]][4] -= 1
                    continue
                if part == 'p':
                    label = labels.get(j) or labels.get(str(j))
                    if label: remapped[len(kept)] = label
                kept.append(p)
            d[part] = kept
        if remapped: d['cuisines'] = remapped
        else: d.pop('cuisines',None)
    if deleted or removed['given back']: retire(root, gone, {})
    clean_links(root, deleted)
    return removed

if __name__ == '__main__':
    root = Path(sys.argv[1])
    index = json.loads((root/'index.json').read_text())
    states = {s:json.loads((root/(s+'.json')).read_text()) for s in {c[2] for c in index['cities']}}
    removed = prune(index, {c:d for state in states.values() for c,d in state.items()}, root)
    print('Removed',sum(n for k,n in removed.items() if k != 'given back'), dict(removed))
    if removed:
        for s, data in {**states, 'index':index}.items():
            (root/(s+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')))
