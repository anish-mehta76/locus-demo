"""Corrects labels that a place's own name contradicts, and takes out businesses nobody visits on a day out. The source files some
places under the wrong heading: a piano tuner as a record shop, a pizzeria as a dinner spot. Only acts when the name is clear, and
never touches well-known places. Ids come from the name and the pin, so everything saved stays saved. Safe to run again. Run last.
  python labels.py <public/data> [list]    (`list` prints the changes and writes nothing)"""
import glob, json, re, sys
from collections import Counter
from ids import pid
rx = lambda s: re.compile(s, re.I)
EAT = 'food', 'drinks'
# Said anywhere in the name, these are never somewhere to spend an afternoon.
NOT_A_STOP = rx(r'\bultrasound|\bremediation\b|\bpiano.*\b(tun(ing|er)|service|repair|mov(ing|ers?))\b|\b(organ|instruments?|guitar) (service|repair)\b|\btuning (&|and) repair|\bgutter|\bcleaning (service|co)|\bdiagnostic|\bneuro (diag|surg|log)|\bair force base|\bplumbing\b|\broofing\b|\bhvac\b|\bself storage|\bstorage unit|\battorneys? at law|\blaw (firm|office)|\bpest control|\bauto (repair|body|sales|parts)|\bfuneral (home|parlor|service)|\bdentist|\borthodont|\bstaffing\b|\bpayroll|\bbail bonds|\btitle loan|\bwindow tint|\blandscaping\b|\bpowerwash|\bpressure wash|\blocksmith|\btowing\b|\bmortgage (co|company|broker|loan)|\bphysical therapy|\bchiropract|\burgent care|\bdermatolog|\bpediatric|\bmonument (co|company|works)\b')
# Shops and services under a heading that means something else to a visitor.
WRONG_HERE = {
  'zoo': rx(r'\baquariums? (service|maintenance|design|install|suppl|concept|care)|custom aquarium|aquarium.*\b(service|maintenance|installations?)\b|\b(pond|corals?|reef (dreams|supply|shop)|fish (tank|gallery|store|reef)|tropical fish|pets?|pet store|aquatics?|aquatic designs)\b(?!.*\b(zoo|sanctuary)\b)|house cleaning'),
  'records': rx(r'^(?!.*\b(records?|cds?|vinyl|music)\b).*\b(videos?|dvds?|blockbuster|studios?|productions?|academy)\b|\b(music|muzik|recording|piano) studios?\b|\bpiano (technician|rebuild\w*)|\bdistribution center'),
  'landmark': rx(r'\b(vfw|ice occasions|(monuments?|memorials?|granite) (co|company|design|inc)|headstones?|engraving|shopping (center|plaza))\b'),
  'books': rx(r'\b(marine terminal|publication society|publishers?|publishing|distribut\w+|audiobooks|gift card)\b|^(?!.*\b(books?|and)\b)[^&]*\bpress$'),
  'gifts': rx(r'\b(coins? (&|and) (bullion|currency)|bullion|race cars|trophy|trophies|engraving)\b'),
  'market': rx(r'\b(vitamins|discount city|auctions?|technologies|associates|food mart|liquors?|tobacco|nutrition)\b'),
  'cinema': rx(r'^(?!.*\b(amc|regal)\b).*\bfestival$|\b(blockbuster|copperworks|dentistry)\b'),
  'theater': rx(r'^(?!.*\b(theat(er|re)|players|pavilion|amphitheat\w+|improv|opera|bag&baggage)\b).*\b(workshops?|academy|studios?|school|classes|lessons|for children|productions?|entertainment|agency|classroom|dance (company|center|centre))\b'),
  'music': rx(r'^(?!.*\b(hall|theat(er|re)|club|lounge|bar|cafe|venue|center|centre|roadhouse|records)\b).*\b(entertainment|productions?|light show|dj|djs|academy|lessons|event rentals?|recording)\b'),
  'gallery': rx(r'^(?!.*\b(gallery|galleries|museum|center|centre)\b).*\b(framing|frames?|framecraft|classes|coach|photography|photographers?|sign-art|print shop|graphics|web design|interiors?|neuro)\b'),
  'cultural center': rx(r'\b(for students|silicon valley|extra market)\b'),
  'vintage': rx(r'^(?!.*\b(antiques?|shoppe|warehouse|building)\b).*\b(furniture store|upholstery|uphlstry|refinishing|appraisals?|on line|liquidators?|barn wood|flooring|pawn|estate sales?)\b'),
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
CATEGORY = {'music shop': 'shopping'}
def verdict(name, cat, kind):
    """None to leave it, False to take it out, or the kind it should be."""
    if cat != 'walks' and NOT_A_STOP.search(name) and not (cat in EAT and not re.search('ultrasound|remediation', name, re.I)): return False
    for held, says, new in SAYS:
        if kind in held and says.search(name) and (new in EITHER or not BOTH.search(name)): return new
    if kind in WRONG_HERE and WRONG_HERE[kind].search(name): return False
    return None
if __name__ == '__main__':
    OUT, DRY = sys.argv[1], 'list' in sys.argv[2:]
    index = json.load(open(f'{OUT}/index.json')); kinds = [tuple(k) for k in index['kinds']]
    for k, c in CATEGORY.items():
        if (c, k) not in kinds: kinds.append((c, k))
    at = {k: i for i, (_, k) in enumerate(kinds)}; done, gone, fewer = Counter(), Counter(), Counter(); ids = set()
    for f in sorted(glob.glob(f'{OUT}/[A-Z][A-Z].json')):
        state = json.load(open(f)); touched = False
        for cid, c in state.items():
            keep = []; left = Counter(p[4] for p in c['p'])
            for p in c['p']:
                cat, kind = kinds[p[1]]; v = None if len(p) > 6 and p[6] else verdict(p[0], cat, kind)
                if v is False and left[p[4]] > 3:  # never empty a neighborhood
                    left[p[4]] -= 1; c['h'][p[4]][4] -= 1; gone[kind] += 1; fewer[cid] += 1; touched = True
                    if DRY: print('OUT', kind, p[0], sep='\t')
                    continue
                if v and v != kind:
                    p[1] = at[v]; done[f'{kind} > {v}'] += 1; touched = True
                    if DRY: print('NOW', f'{kind} > {v}', p[0], sep='\t')
                keep.append(p)
            c['p'] = keep; ids |= {pid(cid, p) for p in keep}
        if touched and not DRY: open(f, 'w').write(json.dumps(state, ensure_ascii=False, separators=(',', ':')))
    if not DRY:
        # An old id has nowhere to lead once its place is out.
        moved = json.load(open(f'{OUT}/moved.json')); moved['places'] = {a: b for a, b in moved['places'].items() if b in ids}
        json.dump(moved, open(f'{OUT}/moved.json', 'w'), ensure_ascii=False, separators=(',', ':'))
        index['kinds'] = kinds
        for c in index['cities']: c[7] -= fewer[c[0]]
        json.dump(index, open(f'{OUT}/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print(sum(done.values()), 'relabeled,', sum(gone.values()), 'taken out', file=sys.stderr)
    print(done.most_common(), gone.most_common(), sep='\n', file=sys.stderr)
