import { beforeAll, describe, expect, it } from 'vitest';
import { CITIES, hoodsOf, loadCity, searchCities } from '@/data';

/** The top 100 national universities (U.S. News 2027, 108 with ties) and the city or town to look in for each. */
const COLLEGES: Record<string, string> = {
  MIT: 'cambridge-ma', Princeton: 'princeton-nj', Harvard: 'cambridge-ma', Yale: 'new-haven-ct', Caltech: 'pasadena-ca', Stanford: 'palo-alto-ca', Penn: 'philadelphia-pa', Duke: 'durham-nc',
  'Johns Hopkins': 'baltimore-md', Northwestern: 'evanston-il', Chicago: 'chicago-il', Columbia: 'new-york-ny', Dartmouth: 'hanover-nh', 'Carnegie Mellon': 'pittsburgh-pa', Cornell: 'ithaca-ny',
  Brown: 'providence-ri', Rice: 'houston-tx', Vanderbilt: 'nashville-tn', 'Washington University': 'university-city-mo', Berkeley: 'berkeley-ca', UCLA: 'los-angeles-ca', 'Notre Dame': 'south-bend-in',
  Emory: 'decatur-ga', Georgetown: 'washington-dc', Michigan: 'ann-arbor-mi', Virginia: 'charlottesville-va', 'North Carolina': 'chapel-hill-nc', USC: 'los-angeles-ca', 'Georgia Tech': 'atlanta-ga',
  'UC San Diego': 'san-diego-ca', 'Boston College': 'newton-ma', NYU: 'new-york-ny', Tufts: 'medford-ma', 'Boston University': 'boston-ma', 'UC Davis': 'davis-ca', 'UC Irvine': 'irvine-ca',
  Florida: 'gainesville-fl', Illinois: 'urbana-il', Texas: 'austin-tx', Wisconsin: 'madison-wi', 'Wake Forest': 'winston-salem-nc', Northeastern: 'boston-ma', Villanova: 'radnor-pa',
  'Case Western': 'cleveland-oh', Lehigh: 'bethlehem-pa', 'Ohio State': 'columbus-oh', Rutgers: 'new-brunswick-nj', 'UC Santa Barbara': 'isla-vista-ca', Maryland: 'college-park-md',
  Rochester: 'rochester-ny', Washington: 'seattle-wa', Georgia: 'athens-ga', 'Virginia Tech': 'blacksburg-va', 'William & Mary': 'williamsburg-va', 'Penn State': 'state-college-pa',
  Purdue: 'west-lafayette-in', 'Santa Clara': 'santa-clara-ca', Miami: 'coral-gables-fl', Brandeis: 'waltham-ma', 'Florida State': 'tallahassee-fl', 'George Washington': 'washington-dc',
  Stevens: 'hoboken-nj', 'Stony Brook': 'long-island-ny', 'Texas A&M': 'college-station-tx', Tulane: 'new-orleans-la', 'UMass Amherst': 'amherst-ma', Minnesota: 'minneapolis-mn', Pittsburgh: 'pittsburgh-pa',
  'Michigan State': 'east-lansing-mi', RPI: 'troy-ny', 'UC Merced': 'merced-ca', Syracuse: 'syracuse-ny', Binghamton: 'binghamton-ny', Howard: 'washington-dc', Indiana: 'bloomington-in',
  'NC State': 'raleigh-nc', 'Rutgers–Newark': 'newark-nj', UConn: 'storrs-ct', WPI: 'worcester-ma', Clemson: 'clemson-sc', 'Colorado Mines': 'golden-co', Drexel: 'philadelphia-pa', Pepperdine: 'malibu-ca',
  'UC Riverside': 'riverside-ca', Fordham: 'new-york-ny', NJIT: 'newark-nj', SMU: 'university-park-tx', Buffalo: 'amherst-ny', Delaware: 'newark-de', Baylor: 'waco-tx', Gonzaga: 'spokane-wa',
  Marquette: 'milwaukee-wi', TCU: 'fort-worth-tx', Yeshiva: 'new-york-ny', American: 'washington-dc', RIT: 'rochester-ny', 'Rutgers–Camden': 'camden-nj', UIC: 'chicago-il', Missouri: 'columbia-mo',
  Auburn: 'auburn-al', Chapman: 'orange-ca', Creighton: 'omaha-ne', Elon: 'elon-nc', FIU: 'miami-fl', 'Saint Louis University': 'saint-louis-mo', Iowa: 'iowa-city-ia', 'San Diego': 'san-diego-ca', 'South Florida': 'tampa-fl',
};
const towns = [...new Set(Object.values(COLLEGES))].filter((id) => CITIES.some((c) => c.id === id));
beforeAll(async () => { await Promise.all(towns.map(loadCity)); }, 60000);

describe('college towns', () => {
  it('has a town for every top 100 university', () => {
    expect(Object.keys(COLLEGES)).toHaveLength(108);
    expect(Object.entries(COLLEGES).filter(([, id]) => !towns.includes(id))).toEqual([]);
  });
  it('has enough in each one to plan a day, with borders to draw', async () => {
    for (const d of await Promise.all(towns.map(loadCity))) {
      expect.soft(d.places.length, d.city.name).toBeGreaterThanOrEqual(12);
      expect.soft(d.places.filter((p) => p.category === 'food').length, `${d.city.name} food`).toBeGreaterThanOrEqual(3);
      expect.soft(d.shapes?.filter((s) => s.length).length, `${d.city.name} shapes`).toBe(d.hoods.length);
      expect.soft(new Set(d.places.map((p) => p.id)).size, `${d.city.name} ids`).toBe(d.places.length);
    }
  });
  it('knows Stony Brook is on Long Island', () => expect(hoodsOf('long-island-ny').map((h) => h.name)).toContain('Stony Brook'));
  it('finds the towns by the names people use', () => {
    for (const [q, id] of [['Princeton', 'princeton-nj'], ['Ithaca', 'ithaca-ny'], ['State College', 'state-college-pa'], ['Villanova', 'radnor-pa']]) expect.soft(searchCities(q)[0]?.id, q).toBe(id);
  });
});
