import { CITIES, isArea, searchCities, stateName, townFor } from '@/data';
import { STATE_NAMES } from '@/data/state-names';
import type { City } from '@/types';
import { isKindWord, plain, typos } from './find';

/** Finding a city by what someone typed, and which ones to offer before they've typed anything. */
const DEMO = 'shanghai';
/** Where people most often want a day out. Not the same as the biggest: San Antonio is twice the size of Boston. */
export const POPULAR = ['new-york-ny', 'los-angeles-ca', 'chicago-il', 'san-francisco-ca', 'boston-ma', 'washington-dc', 'miami-fl', 'seattle-wa', 'philadelphia-pa', 'new-orleans-la', 'austin-tx', 'san-diego-ca'];
const byId = new Map(CITIES.map((c) => [c.id, c]));
/** What to offer before anyone types: their own city, ones they've used lately, then popular ones. Never the made-up one, unless they live in it. */
export function cityChoices(home: string | undefined, recent: string[] = [], limit = 9): City[] {
  return [...new Set([...(home ? [home] : []), ...[...new Set(recent)].filter((id) => id !== DEMO && id !== home).slice(0, 3), ...POPULAR])].flatMap((id) => byId.get(id) ?? []).slice(0, limit);
}

const spelled = (s: string) => s.replace(/^st /, 'saint ').replace(/^ft /, 'fort ').replace(/^mt /, 'mount ');
const NAMES = CITIES.map((c) => ({ c, n: spelled(plain(c.name)) })), sharing = new Map<string, number>();
NAMES.forEach(({ n }) => sharing.set(n, (sharing.get(n) ?? 0) + 1));
const STATES = Object.entries(STATE_NAMES).flatMap(([code, name]) => [[code.toLowerCase(), code], [plain(name), code]]);
/** "Portland, OR" where there are two Portlands, and plain "Boston" where there's one. */
export const cityTitle = (c: City) => (sharing.get(spelled(plain(c.name)))! > 1 ? `${c.name}, ${c.state}` : c.name);

type Hit = { c: City; /** 4 is the whole name, 3 a town inside it, 2 the start of the name, 1 something looser. */ s: number; fuzzy?: boolean };
/** "portland maine" is Portland, in Maine. */
function withState(k: string): [name: string, state?: string] {
  for (const [word, code] of STATES) if (k.length > word.length + 2 && k.endsWith(` ${word}`)) { const name = k.slice(0, -word.length - 1); if (NAMES.some((x) => x.c.state === code && x.n === name)) return [name, code]; }
  return [k];
}
const known = new Map<string, Hit[]>();
function look(q: string): Hit[] {
  const typed = spelled(plain(q)), had = known.get(typed);
  if (had || !typed) return had ?? [];
  const [k, state] = withState(typed);
  let hits = NAMES.flatMap(({ c, n }): Hit[] => {
    if (state && c.state !== state) return [];
    // Shanghai is the biggest "s" there is, and nobody typing one letter means it.
    if (c.id === DEMO && k.length < 3) return [];
    const town = isArea(c.id) ? townFor(k, c) : undefined, s = n === k ? 4 : town && plain(town) === k ? 3 : n.startsWith(k) ? 2 : town ? 1.5 : n.includes(` ${k}`) || plain(stateName(c.state)).startsWith(k) ? 1 : 0;
    return s ? [{ c, s }] : [];
  });
  // Pittsburg, California isn't the one most people are one letter short of.
  const big = hits.find((x) => x.s === 2 && plain(x.c.name).length === k.length + 1 && hits.every((y) => y.s < 4 || y.c.population * 3 < x.c.population));
  if (big && hits.some((x) => x.s === 4)) big.s = 4;
  // Nicknames: "philly", "nyc", "the strip".
  if (!hits.some((x) => x.s >= 3)) { const [c] = searchCities(k, 1); if (c && !spelled(plain(c.name)).includes(k) && !plain(stateName(c.state)).startsWith(k) && !(isArea(c.id) && townFor(k, c)) && !plain(c.name).includes(k)) hits = [{ c, s: 4 }, ...hits.filter((x) => x.c !== c)]; }
  if (!hits.length && k.length > 4 && !k.split(' ').every(isKindWord)) {
    const off = NAMES.map(({ c, n }) => ({ c, d: n.length > 4 ? typos(k, n, k.length > 6 && c.population > 2e5 ? 2 : 1) : 9 })).filter((x) => x.d < 9 && x.c.id !== DEMO), least = Math.min(...off.map((x) => x.d));
    hits = off.filter((x) => x.d === least).map(({ c }) => ({ c, s: 4, fuzzy: true }));
  }
  hits.sort((a, b) => Number(a.c.id === DEMO && a.s < 4) - Number(b.c.id === DEMO && b.s < 4) || b.s - a.s || b.c.population - a.c.population);
  if (known.size > 400) known.clear();
  known.set(typed, hits);
  return hits;
}
/** Cities for what was typed, best first. Of two with the same name, one of `here` leads. */
export function findCities(q: string, { limit = 8, here }: { limit?: number; here?: Set<string> } = {}): City[] {
  const hits = look(q);
  return (here ? [...hits].sort((a, b) => b.s - a.s || Number(a.s === 4) * (Number(here.has(b.c.id)) - Number(here.has(a.c.id)))) : hits).slice(0, limit).map((x) => x.c);
}
/** Whether this is a city's name so far: "balti". */
export const startsCity = (q: string) => look(q).some((x) => x.s >= 1.5 && !x.fuzzy);
/** The city that was named in full, or nearly: "boston", "philly", "bostn". Towns inside an area come back with it. */
export function namedCity(q: string, here?: Set<string>): { city: City; town?: string; /** It took forgiving a typo. */ fuzzy: boolean } | null {
  const hits = look(q).filter((x) => x.s >= 3), best = hits.find((x) => here?.has(x.c.id)) ?? hits[0];
  return best ? { city: best.c, town: best.s === 3 ? townFor(plain(q), best.c) : undefined, fuzzy: !!best.fuzzy } : null;
}
/** The big city a title mentions: "Chicago weekend", "Girls' trip to Philly". */
export function cityIn(title: string): City | null {
  const words = plain(title).split(' ').filter(Boolean);
  for (let n = Math.min(3, words.length); n > 0; n--) for (let i = 0; i + n <= words.length; i++) {
    const k = words.slice(i, i + n).join(' '), hit = k.length > 2 ? namedCity(k) : null;
    if (hit && !hit.fuzzy && !hit.town && hit.city.population > 2e5 && hit.city.id !== DEMO) return hit.city;
  }
  return null;
}
