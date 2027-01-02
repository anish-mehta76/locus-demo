"""Takes out chains and companies' registered names ("Dc Auto Tags Llc"), and tidies the real restaurants listed under theirs.
  python3 chains.py <public/data> [list]    (`list` prints the changes and writes nothing)"""
import json, re, sys, unicodedata
from pathlib import Path
from collections import Counter
from catalog import Catalog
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

# The ending a company has on paper: "Inc", "L.L.C.", "Corp".
LEGAL = re.compile(r'(?i)[\s,.]+(?:l\.?\s?l\.?\s?c|inc|corp|corporation|incorporated|ltd|llp|l\.l\.p|limited liability company)\.?,?$')
FOOD = re.compile(r"(?i)rest[aur]+[an]+t|caf[eé]|caff[eè]|gourmet|boba|\bpita|coffee|kitchen|grill|\bbar\b|pizz|deli\b|diner|baker|bagel|bistro|burger|taco|taqueria|sushi|ramen|noodle|wings?\b|chicken|bbq|b\.b\.q|barbe|steak|seafood|\bfish\b|crab|lobster|shrimp|oyster|crawfish|sandwich|\bsubs?\b|donut|doughnut|\bteas?\b|juice|creamer|gelat|cuisine|eatery|cantina|trattoria|osteria|ristorante|cucina|\bpho|wok\b|\btapas\b|pastries|butcher|buffet|breakfast|brunch|lunch|supper|soups?\b|salad|gyro|kabob|kebab|curry|dumpling|dim sum|tavern|taphouse|alehouse|\bpub\b|gastropub|brew|espresso|smokehouse|cocina|comida|mariscos|panaderia|parrilla|pupus|churras|rotisserie|creole|cajun|vegan|empanada|burrito|tortilla|waffle|pancake|crepe|hibachi|teriyaki|thai|chinese|mexican|italian|indian|japanese|korean|greek|vietnam|halal|poke\b|soul food|smoothie|sweets|dessert|ice cream|water ice|italian ices?|custard|yogurt|pastry|patisserie|cupcake|\bribs?\b|hot dogs?|\bpollo\b|tandoori|biryani|shawarma|falafel|ceviche|arepa|(?:chinese|mexican|soul|thai|indian|fast|asian|spanish|caribbean|filipino|ethiopian|korean|halal|vegan|comfort) food$")
# A company that owns or supplies restaurants. Nobody can have dinner at "Lucas Restaurant Group".
BEHIND = re.compile(r"(?i)\b(?:restaurants? (?:no|corp|co|company|companies|business|brands?|supply|equipment|services?|solutions|ventures?|partners(?:hip)?)|groups?|grp|holdings?|enterprises?|ventures?|investments?|investors|mana?gement|mgmt|properties|associates|consult\w*|services?|systems|operat\w+|hospitality|concepts|distribut\w+|trading|industries|international|development|capital|franchis\w*|foods|companies|equipment|supply|restaurants|caterers|catering|concessions?|wholesale|imports?|exports?|entertainment|worldwide|north america|usa|of america|acquisition|leasing|realty|vending|staffing|sons|brands|products?|beverages?|school|academy|design|make-?overs|wax|dining|interest|subways?|sdi)\b|^[\d\W]*(?:the )?(?:restaurant|pizza|pizzeria|deli|cafe|diner|bar|grill|food|foods|sushi|coffee|bakery)[\d\W]*$|\d{3,}|\b(?:f ?& ?b|qsr)\b|\bfood$")
# Names that sound like a place to eat without saying so, such as "El Sur" or "Chen's Garden". Only believed when nobody else is at that address.
PLACE = re.compile(r"(?i)^(?:el|los|casa|tres|dos|mi|don|do\u00f1a|cafe|chez|la(?!s? (?:jolla|vegas))|trattoria|taste of|little) \w|'?s (?:place|house|garden|corner|table|oven|joint|shack|hut|palace|hideaway)$|\b(?:dogs|garden|palace|spice|saffron|bread|tequila|vino|cheese|noodles|over easy|hearth|oven)$")
BUSINESS = re.compile(r"(?i)wireless|mobile|dental|dds|insur|agency|\bauto|tire|clean|laundry|construct|build|school|academy|fitness|nutrition|salon|beauty|hair|nail|music|audio|medical|health|clinic|liquor|store|mart\b|marketing|farms?\b|\bgas\b|\blaw\b|tech|media|studio|production|games|storage|deliver|transport|freight|landscap|nursery|records|cloth|jewel|floor|paint|electric|plumb|solar|energy|security|travel|tours|photo|print|sport|golf|club|hotel|\binn\b|rent|home|property|estate|plaza|street|avenue|\bave\b|\bst\b|road|cultural|church|center|institute|league|global|digital|logistic|cargo|pet\b|vet|toy|gift|art\b|arts\b|dance|learn|child|daycare|corporation|company|llc|\binc\b")
def tidy_name(name):
    """What's over the door: "L&amp M Sub's, Llc" is "L&M Sub's", and "Cir Rancho Inc Dba Carino's" is "Carino's"."""
    name = re.sub(r'&amp;?\s?|&#x26;?\s?', '& ', re.sub(r'\s?&#0?39;?\s?', "'", name))
    name = re.sub(r"\b(\w) ?& ?(\w)\b(?!\w|')", lambda m: f'{m[1]}&{m[2]}'.upper(), name)
    name = re.sub(r"(?<=\w)'S\b", "'s", name)
    parts = re.split(r'(?i)[\s,]+d[./]?b[./]?a\b[.:]?\s*', name)
    name = parts[-1].strip() if len(parts[-1].strip()) > 2 else name
    while LEGAL.search(name): name = LEGAL.sub('', name).strip(' ,.-')
    return re.sub(r'\s+', ' ', name).strip(' ,-')
def registered(name): return bool(LEGAL.search(name))
def paperwork(name, cuisine='', company=False, alone=False):
    """A company as it's registered, like "Dc Auto Tags Llc", with nothing to say it's somewhere to eat. `company` means a restaurant
    under another name is already listed at the same address, so this is most likely who owns it. `alone` means no other restaurant is there."""
    if not registered(name): return False
    trade = tidy_name(name)
    if cuisine: return bool(re.search(r'(?i)\b(?:groups?|holdings?|investments?|management|enterprises?)\b', trade))
    if company or BEHIND.search(trade): return True
    return not FOOD.search(trade) and not (alone and PLACE.search(trade) and not BUSINESS.search(trade))

def street(address):
    """A street address without its floor or suite, to tell when two rows are one front door."""
    return re.sub(r'[^a-z0-9]', '', re.sub(r'(?i)[,#].*$|\b(?:ste|suite|unit|apt|fl|floor|rm|bldg)\b.*$', '', address).lower())

COMMON = set("the and of at in on la el los las de a restaurant restaurants cafe coffee bar grill grille kitchen pizza pizzeria deli bakery diner food foods house shop company co sushi thai mexican chinese italian indian japanese korean bbq wings burger burgers chicken seafood bistro tavern pub street express fast american family fresh new city market cuisine eatery tacos taco taqueria juice tea bagel bagels ice cream donuts steakhouse steak subs sandwich sandwiches gourmet lounge great good best big little old san north south east west park main center green red golden blue king star sports".split())
def words(name): return {w for w in re.findall(r'[a-z0-9]+', name.lower().replace("'", '').replace('’', '')) if len(w) > 2 and w not in COMMON}

def prune(catalog):
    """Takes out chains and paperwork, and gives the rest of the registered names the name over the door."""
    done = Counter(); log = []
    for c in catalog.index['cities']:
        city, state = c[0], c[2]; d = catalog.cities[city]
        food = lambda p: catalog.kind(p)[0] in ('food', 'drinks')
        doors, exact, names = {}, Counter(), {}
        for part in 'pr':
            for p in d.get(part, []):
                if food(p) and not registered(p[0]) and not chain(p[0], state):
                    doors.setdefault(street(p[5]), []).append(p); exact[key(p[5])] += 1; names.setdefault(key(p[0]), []).append(p)
        doors.pop('', None); exact.pop('', None)
        for part in 'pr':
            out, instead = set(), {}
            for j, p in enumerate(d.get(part, [])):
                if not food(p):
                    if registered(p[0]): catalog.change(city, p, name=tidy_name(p[0])); done['renamed'] += 1
                    continue
                cuisine = (p[6] if part == 'r' else d.get('cuisines', {}).get(str(j), '')) or ''
                if chain(p[0], state): why = 'chain'
                elif not registered(p[0]): continue
                elif part == 'r' and paperwork(p[0], cuisine, alone=street(p[5]) not in doors): why = 'paperwork'
                else:
                    name = tidy_name(p[0]); near = lambda q: abs(q[2] - p[2]) < .0015 and abs(q[3] - p[3]) < .002 or (street(p[5]) and street(q[5]) == street(p[5]))
                    twin = next((q for q in names.get(key(name), []) if near(q)), None) or next((q for q in doors.get(street(p[5]), []) if words(q[0]) & words(name)), None)
                    if twin: why = 'listed twice'; instead[j] = pid(city, twin)
                    elif chain(name, state): why = 'chain'
                    # Past two, it's a mall or a food hall, where many share one address.
                    elif part == 'r' and paperwork(p[0], cuisine, 0 < exact[key(p[5])] < 3): why = 'owner of the place at that address'
                    elif len(key(name)) < 3: why = 'paperwork'
                    else:
                        log.append(('renamed', city, p[0], name)); done['renamed'] += 1
                        catalog.change(city, p, name=name)
                        if street(p[5]): doors.setdefault(street(p[5]), []).append(p)
                        names.setdefault(key(name), []).append(p); continue
                out.add(j); done[why] += 1; log.append((why, city, p[0], cuisine))
            catalog.take_out(city, part, out, instead)
    return done, log

if __name__ == '__main__':
    catalog = Catalog(sys.argv[1]); done, log = prune(catalog)
    if 'list' in sys.argv[2:]: print('\n'.join('\t'.join(x) for x in log))
    else: catalog.save()
    print(dict(done), file=sys.stderr)
