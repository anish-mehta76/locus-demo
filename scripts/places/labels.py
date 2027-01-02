"""Corrects labels that a place's own name contradicts, and takes out businesses nobody visits on a day out. The source files some
places under the wrong heading: a piano tuner as a record shop, a pizzeria as a dinner spot. Only acts when the name is clear, and
never touches well-known places. Ids come from the name and the pin, so everything saved stays saved. Safe to run again.
  python labels.py <public/data> [list]    (`list` prints the changes and writes nothing)"""
import re, sys
from collections import Counter
from catalog import Catalog
rx = lambda s: re.compile(s, re.I)
EAT = 'food', 'drinks'
# Said anywhere in the name, these are never somewhere to spend an afternoon.
NOT_A_STOP = rx(r'\bultrasound|\bremediation\b|\bpiano.*\b(tun(ing|er)|service|repair|mov(ing|ers?))\b|\b(organ|instruments?|guitar) (service|repair)\b|\btuning (&|and) repair|\bgutter|\bcleaning (service|co)|\bdiagnostic|\bneuro (diag|surg|log)|\bair force base|\bplumbing\b|\broofing\b|\bhvac\b|\bself storage|\bstorage unit|\battorneys? at law|\blaw (firm|office)|\bpest control|\bauto (repair|body|sales|parts)|\bfuneral (home|parlor|service)|\bdentist|\borthodont|\bstaffing\b|\bpayroll|\bbail bonds|\btitle loan|\bwindow tint|\blandscaping\b|\bpowerwash|\bpressure wash|\blocksmith|\btowing\b|\bmortgage (co|company|broker|loan)|\bphysical therapy|\bchiropract|\burgent care|\bdermatolog|\bpediatric|\bmonument (co|company|works)\b')
# Shops and services under a heading that means something else to a visitor.
WRONG_HERE = {
  'beach': rx(r'\bopera\b|\blong beach, california$|\bjewel(ers?|ry)\b|\b(studio|cafe|cantina|golf|resort|outlets?|station|boats|tourism|marina(?! del rey)|regal|official|shower|casa costa)\b|^city of\b|^beach (walk|and hodges)$'),
  'park': rx(r'\bapartments?\b|\bresort$|\bclinic$|^(?!.*calisthenics).*\bgym$|\b(technology|business|industrial|office|medical) park\b|^metrorail|\bmiller lite\b|\bpark service$'),
  'museum': rx(r'\bweddings?\b|^(?!.*museum).*\btechnology$|\bphotography$|\bart services$|^innovators academy$|\bplay cafe$|^(?!.*museum).*\bstorage$|\bsports book$|\bfestival$'),
  'garden': rx(r'\b(landscape|grass) nursery\b|^dine at\b'),
  'market hall': rx(r'\bmaintenance\b|\btobacco$|\bbreak room$|\bemployee\b|\bkaiser permanente\b|^doordash|\bshopping center$'),
  'music shop': rx(r'\b(piano|drum) services$'),
  'zoo': rx(r'\baquariums? (service|maintenance|design|install|suppl|concept|care)|custom aquarium|aquarium.*\b(service|maintenance|installations?)\b|\b(pond|corals?|reef (dreams|supply|shop)|fish (tank|gallery|store|reef)|tropical fish|pets?|pet store|aquatics?|aquatic designs)\b(?!.*\b(zoo|sanctuary)\b)|house cleaning|risk placement|\becovillas$|^botanica\b|^jellyfish art$|\bblooming studio$|\bgallery\b|\bballroom\b|^pleasure emporium$|secretgifts|^zoo labs$|\bclubhouse\b|\bgrill$|\bmarine (design|displays)\b|\btrapping\b|\bhunters$|\btanks$|\baquariums?( \w+)? (specialties|technologies|company|society|shine|plus)$|^aquarium technologies$|^tropical aquarium specialties$|\brose society$|\bzoological society$'),
  'records': rx(r'^(?!.*\b(records?|cds?|vinyl|music)\b).*\b(videos?|dvds?|blockbuster|studios?|productions?|academy)\b|\b(music|muzik|recording|piano) studios?\b|\bpiano (technician|rebuild\w*)|\bdistribution center|\bflooring$|\bauto designs$|\bcar audio\b|\bspeaker repair$|\btechnical service$|\brepair shop$|\bdesign sales\b'),
  'landmark': rx(r'\b(vfw|ice occasions|(monuments?|memorials?|granite) (co|company|design|inc)|headstones?|engraving|shopping (center|plaza))\b|\b(apartments?|hotel|granite|marble)$|\bmedical\b.*\bplaza\b|\bweather service$|\b(investigations|surveying|recruiter|service center)\b|\bwindows$|^environmental protection agency$|\bcustoms and border\b|\bquality control plant$|\bvault co\b|\bbar$|\bmemorial services$'),
  'books': rx(r'\b(marine terminal|publication society|publishers?|publishing|distribut\w+|audiobooks|gift card)\b|^(?!.*\b(books?|and)\b)[^&]*\bpress$|\bbookkeeping\b|\bexam pharmacy$|\bministries$|\btire news$|^comic service$|^faxon auto\b'),
  'gifts': rx(r'\b(coins? (&|and) (bullion|currency)|bullion|race cars|trophy|trophies|engraving)\b|\byoga$|\bgym$|\bbarbershop\b|\bliquors$|\bpharmacy$|\bfurniture$|\bfirearms\b|\b(hospital|medical center) gift shops?\b|\bgift shops? at .*hospital$|\bhealth (and|&) wellness\b'),
  'market': rx(r'\b(vitamins|discount city|auctions?|technologies|associates|food mart|liquors?|tobacco|nutrition)\b|\bappliance repair$|\bapartments$|\banimal hospital$|\brestaurant supply$|\bprocess service$|\bmanufacturing company$|\bfood bank$|\bhealth works$'),
  'cinema': rx(r'^(?!.*\b(amc|regal)\b).*\bfestival$|\b(blockbuster|copperworks|dentistry)\b|\bhome services$|\bsign company$|\baudio video installations$|\bjunk co$|\bphoto\b|\belectronic co\b|\baquarium\b|\bcabaret$|\btraining facility$|\bdance company$|\brace track$|\bcomputer entertainment\b'),
  'theater': rx(r'^(?!.*\b(theat(er|re)|players|pavilion|amphitheat\w+|improv|opera|bag&baggage)\b).*\b(workshops?|academy|studios?|school|classes|lessons|for children|productions?|entertainment|agency|classroom|dance (company|center|centre))\b|\bcostumes\b|\bconsultants$|\b(casting|talent)\b|\bhome staging$|\bbar and grill$|\bcheer(force| company)\b|\bwrestling$|\bautographs$|\bplayroom\b'),
  'music': rx(r'^(?!.*\b(hall|theat(er|re)|club|lounge|bar|cafe|venue|center|centre|roadhouse|records)\b).*\b(entertainment|productions?|light show|dj|djs|academy|lessons|event rentals?|recording)\b|\bweddings$|\btravel (&|and) tourism$|\bpiano services$|^stagecraft industries$|^arena music$'),
  'gallery': rx(r'^(?!.*\b(gallery|galleries|museum|center|centre)\b).*\b(framing|frames?|framecraft|classes|coach|photography|photographers?|sign-art|print shop|graphics|web design|interiors?|neuro)\b|\btattoos?\b|\b(yoga|therapy)\b|\bfurniture$|\bart services$|\bconsultant$|\blaw\b|\binn$|\bart supply$|\bmedical$'),
  'cultural center': rx(r'\b(for students|silicon valley|extra market)\b|^yoga\b|\bhotel$'),
  'vintage': rx(r'^(?!.*\b(antiques?|shoppe|warehouse|building)\b).*\b(furniture store|upholstery|uphlstry|refinishing|appraisals?|on line|liquidators?|barn wood|flooring|pawn|estate sales?)\b|\bincome tax$|\bgun works$|\bhair club$|\bauto battery$|^furniture medic$|^goodwill industries\b'),
  'boutique': rx(r'\b(cards|tailors?|alterations|uniforms?|tuxedos?|embroidery|screen print\w*|bridal|design group|dry clean\w*|hair|lash(es)?|nails?|med ?spa|skin ?care|wigs?)\b'),
}
# A name that lists two things ("Bagels & Coffee") could go either way, so it stays where it is.
BOTH = rx(r'&|\+|\b(and|y|n|e)\b|/')
EITHER = 'noodles', 'records', 'music shop'
# What the name says it is. First match wins, and only for places now under one of the headings listed.
SAYS = [
  ({'club', 'theater', 'music', 'bar'}, r'\bcomedy (club|cellar|lounge|theat(er|re)|store|zone|bar)\b', 'comedy'),
  ({'records'}, r"^(?!.*\b(records?|vinyl|cds?|studios?|repair|service|distribution|technician|rebuild\w*|tuning)\b).*\b(guitars?|pianos?|pianoland|accordions?|violins?|fiddlershop|drums?|percussion|strings|instruments?|musical|amps?|keyboards?|woodwinds?|(music|musician.?s) (store|shop|center|centre|company|co|stand|outlet|exchange|supply|& lessons))\b", 'music shop'),
  ({'vintage', 'books', 'gifts', 'music'}, r'^(?!.*\b(books?|comics?|cafe|studios?|antiques?|criminal)\b).*\b(vinyl|records|record (store|shop|exchange|parlou?r)|records retail store ny)$', 'records'),
  ({'market', 'boutique'}, r'^(?!.*\b(market\w*|mixer|exchange|flea|expo|fair|roundup)\b).*\b(antiques?|consignment|thrift|vintage)\b', 'vintage'),
  ({'landmark', 'garden'}, r'^(?!.*(\b(gardens?|semper|theater|tower|memorial|monument|plaza|statue|arch|gate|office|business|industrial|condo\w*|sculpture|observatory|art|trotting|at)\b|,)).+ park$', 'park'),
  ({'park'}, r'\b(trail|trailhead|bike path|nature path)$', 'trail'),
  ({'music', 'landmark', 'park'}, r'^(?!.*\b(music|theat(er|re)|club|stadium park|esports|event|memorial|forest hills)\b).*\b(arena|stadium|coliseum|ballpark)$', 'stadium'),
  ({'park'}, r'^(?!.*\b(park|long beach$)\b).*\bbeach$', 'beach'),
  ({'park'}, r'\b(community garden|arboretum)$', 'garden'),
  ({'theater'}, r'\bamphitheat(er|re)$', 'music'),
  ({'market hall'}, r'\b(restaurant|cafe|café|grill)$', 'dinner'),
  ({'zoo', 'museum', 'landmark'}, r'\b(botanical gardens?|botanic gardens?|rose gardens?|arboretum|japanese garden)$', 'garden'),
  ({'bar', 'wine bar', 'dinner'}, r'\b(brewing( co\.?| company)?|brewery|brewpub|distillery|distilling( co\.?| company)?)$', 'brewery'),
  ({'bar', 'brewery', 'dinner'}, r'^(?!.*\b(bistro|kitchen|restaurant|ristorante|cucina|grill|cafe|eatery|trattoria|steak\w*|homebrew\w*)\b).*\b(wine bar|winery|vineyards?)$', 'wine bar'),
  ({'dinner', 'market hall', 'sandwich', 'brunch'}, r'^(?!.*\b(burgers?|pasta|steaks?|subs?|grille?|chicken|restaurant|ristorante|kitchen|trattoria|italian|deli|bakery|ice cream|gelato)\b).*\b(pizza|pizzas|pizzeria|pizza (co|company|kitchen|bar|house|shop|place))$', 'pizza'),
  ({'dinner', 'market hall', 'brunch', 'dessert', 'burger', 'sandwich'}, r'^(?!.*\b(burgers?|bakery|tapas|products|market|grocery|ice cream|waffle)\b).*\b(tacos?|taqueria|taco shop|mexican (restaurant|grill|food|kitchen|cuisine))$', 'tacos'),
  ({'sushi', 'dinner', 'market hall'}, r'^(?!.*(\b(sushi|izakaya|hibachi|italian)\b|poke)).*\b(ramen|pho|noodles?|noodle (house|bar|shop))\b', 'noodles'),
  ({'sushi'}, r'^(?!.*\b(sushi|izakaya|hibachi)\b).*\b(bbq|barbecue|yakiniku)$', 'noodles'),
  ({'dinner', 'market hall', 'noodles'}, r'^(?!.*\b(thai|noodles?|pho|ramen|korean|chinese|asian|kitchen|steak|burger)\b).*\bsushi( bar| house)?$', 'sushi'),
  ({'dinner', 'sushi', 'soul food', 'market hall'}, r'^(?!.*\b(sushi|noodles?|pho|ramen|thai|hot ?pots?|soul|seafood|pizza|tofu|chinese|burgers?|korean|mongolian)\b).*\b(steakhouse|steak house|bbq|bar-?b-?q(ue)?|barbecue)$', 'steak'),
  ({'dinner', 'market hall', 'brunch'}, r'^(?!.*\b(steak|bbq|kitchen|cafe|sushi)\b).*\b(burgers?|burger (co|company|bar|joint|house|shack))$', 'burger'),
  ({'dinner', 'noodles', 'coffee', 'sandwich', 'tacos'}, r"^(?!.*\b(cafe|coffee|deli|bagels?|restaurant|grill|pizza|bar|kitchen|market|banh mi)\b).*\b(bakery|panaderia|donuts?|doughnuts?)$", 'bakery'),
  ({'dinner', 'coffee', 'burger', 'seafood', 'soul food', 'brunch', 'market hall'}, r'^(?!.*\b(cafe|coffee|restaurant|grill|pizz\w+|bakery|burgers?|bbq|donuts?|cr[eê]pe)\b).*\b(ice cream|gelato|gelateria|frozen yogurt)$', 'dessert'),
  ({'dinner', 'market hall', 'dessert'}, r'^(?!.*\b(kitchen|restaurant|brunch|food|grill|wine|beer|deli|dessert)\b).*\b(coffee|coffee (co|company|house|shop|roasters|bar)|espresso( bar)?)$', 'coffee'),
]
SAYS = [(a, rx(b), c) for a, b, c in SAYS]
CATEGORY = {'music shop': 'shopping', 'stadium': 'landmarks'}

# The one dish a name is about, whatever the source filed it under: a "Joe's Pizza" listed with the burger places.
# Names with two dishes, a cuisine or an "and" are left alone.
DISH = {
  'pizza': (r'pizzas?|pizzeria', 'Pizza'), 'burger': (r'(ham|cheese)?burgers?', 'Burger'), 'tacos': (r'tacos?|taqueria|burritos?', 'Mexican'), 'sushi': (r'sushi', 'Sushi'),
  'steak': (r'bbq|b\.b\.q\.?|bar-?b-?q(ue)?|barbecue|barbeque|steakhouse|smokehouse', ''), 'sandwich': (r'deli|delicatessen|subs|sandwich(es)?|hoagies|bagels?', ''), 'bakery': (r'bakery|donuts?|doughnuts?|panaderia', ''),
  'dessert': (r'ice cream|gelato|gelateria|frozen yogurt|cupcakes?', ''), 'seafood': (r'seafood', 'Seafood'), 'brunch': (r'pancakes?|waffles?|breakfast|brunch', 'Breakfast and Brunch'), 'curry': (r'(?<!american )(?<!west )indian (restaurant|cuisine|kitchen|grill)|tandoori', 'Indian')}
DISHES = {k: rx(rf'\b({v})\b') for k, (v, _) in DISH.items()}
# These kinds say what's served, so a name can contradict them. Ones that go by cuisine (noodles, tacos, soul food) or diet don't count.
BY_DISH = {'dinner', 'pizza', 'burger', 'sandwich', 'steak', 'seafood', 'brunch', 'bakery', 'dessert', 'coffee', 'bar'}
MORE = rx(r'\b(pasta|italian|trattoria|ristorante|grille?|wings?|chicken|gyros?|ka?e?bab|kabobs?|halal|chinese|thai|korean|japanese|hibachi|teriyaki|asian|vegan|vegetarian|mexican|greek|mediterranean|cuban|caribbean|jamaican|brazilian|persian|ethiopian|mongolian|french|german|brew\w*|caf[eé]|coffee|steaks?|crab|oyster|lobster|market|grocery|wine|cantina|pub|tavern|lounge|catering|buffet|fries|hot ?dogs?|ribs|noodles?|ramen|pho|curry|diner|food|express|more|plus|wholesale|office|truck|boba|tea|juice|smoothies?|supply)\b|[+/|,:;]| - ')
LABELS = {'Burger', 'Pizza', 'Fast Food', 'Hot Dog', 'Sandwich', 'Barbecue', 'Seafood', 'Breakfast and Brunch', 'Chicken'}
def dish(name, kind, cuisine=''):
    """(kind, cuisine) when the name is plainly about one dish and the kind is another, or None."""
    if kind not in BY_DISH or BOTH.search(name) or MORE.search(re.sub(r'(?i)\bindian (restaurant|cuisine|kitchen|grill)\b', '', name)): return None
    said = [k for k, v in DISHES.items() if v.search(name)]
    if len(said) != 1 or said[0] == kind: return None
    new = said[0]
    if kind in ('coffee', 'bar') and new not in ('pizza', 'burger', 'sushi', 'tacos') or kind == 'bakery' and new in ('sandwich', 'brunch', 'dessert') or {kind, new} <= {'dessert', 'bakery', 'brunch'}: return None
    # "Mexican" at a burger place is a fact about it. "Burger" at a pizzeria is the same mistake twice.
    return new, DISH[new][1] if cuisine in LABELS else cuisine

# Rows whose own name says the place has gone.
SHUT = rx(r"\b(perm\.?|permanently|temporar(il)?y|now|sadly|location) closed\b|^closed\b(?!.*\bdoor)|[-–(] ?closed\b|\bpizza closed$|^no longer\b|^former(ly)?\b (?!.*city hall|saint\b)")
def verdict(name, cat, kind):
    """None to leave it, False to take it out, or the kind it should be."""
    if SHUT.search(name): return False
    if cat != 'walks' and NOT_A_STOP.search(name) and not (cat in EAT and not re.search('ultrasound|remediation', name, re.I)): return False
    for held, says, new in SAYS:
        if kind in held and says.search(name) and (new in EITHER or not BOTH.search(name)): return new
    if kind in WRONG_HERE and WRONG_HERE[kind].search(name): return False
    return None
if __name__ == '__main__':
    DRY = 'list' in sys.argv[2:]; catalog = Catalog(sys.argv[1]); done, gone = Counter(), Counter()
    for cid, c in catalog.cities.items():
        left = Counter(p[4] for p in c['p'])
        for part in 'pr':
            out = []
            for j, p in enumerate(c.get(part, [])):
                cat, kind = catalog.kind(p)
                if part == 'p' and len(p) > 6 and p[6] and not SHUT.search(p[0]): continue
                v = verdict(p[0], cat, kind) if part == 'p' or cat in EAT else None
                if v is False and (part == 'r' or left[p[4]] > 3):  # never empty a neighborhood
                    left[p[4]] -= part == 'p'; gone[kind] += 1; out.append(j)
                    if DRY: print('OUT', kind, p[0], cid, sep='\t')
                    continue
                v = v if v and v != kind else None
                cuisine = (p[6] if part == 'r' else c.get('cuisines', {}).get(str(j), '')) or ''
                if not v and (d := dish(p[0], kind, cuisine)):
                    v = d[0]
                    if d[1] != cuisine and part == 'r': p[6] = d[1]
                    elif d[1] != cuisine: c['cuisines'][str(j)] = d[1]
                    if part == 'p' and not d[1] and 'cuisines' in c: c['cuisines'].pop(str(j), None)
                if v:
                    p[1] = catalog.kind_ix(CATEGORY.get(v) or next(a for a, b in catalog.kinds if b == v), v); done[f'{kind} > {v}'] += 1; catalog.touched.add(cid)
                    if DRY: print('NOW', f'{kind} > {v}', p[0], cuisine, cid, sep='\t')
            catalog.take_out(cid, part, out)
    if not DRY: catalog.save()
    print(sum(done.values()), 'relabeled,', sum(gone.values()), 'taken out', file=sys.stderr)
    print(done.most_common(), gone.most_common(), sep='\n', file=sys.stderr)
