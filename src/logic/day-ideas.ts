import { LEARN } from '@/config/rules';
import { tagOf } from '@/config/tags';
import { cityData, hood } from '@/data';
import type { LatLng, Place, TravelMode } from '@/types';
import type { Game } from './games';
import { plainFact } from './describe';
import { km } from './geo';
import { hoursSource } from './hours';
import { strongAreas } from './itinerary';
import { areaPoint, placePoint, type Found } from './place-search';
import { placeScore, reasonFor, type ScoreInput } from './score';

/**
 * Suggestions shown before anyone types: where a day could start or end, and what not to miss.
 * Scoring all of New York takes most of a second on a fast computer, so places are first sorted by a rough guess that
 * costs almost nothing, and only the most promising few hundred get the real score.
 */
export type Day = { weekday: number; start: number; end: number; travel?: TravelMode };
export type Idea = Found & { /** It rests on something this person told us, so the reason may say so. */ personal: boolean };

const LIKES = { category: 62, kind: 0.3 };
const leans = (i: ScoreInput, p: Place) => i.mode !== 'local' && (i.kinds?.[p.kind] ?? 0) >= 0 && ((i.kinds?.[p.kind] ?? 0) >= LIKES.kind || i.taste[p.category] >= LIKES.category);
/** Whether there's enough to go on to call anything theirs. */
export const knowsTaste = (i: ScoreInput) => i.mode !== 'local' && (Object.values(i.taste).some((n) => n >= LIKES.category) || Object.entries(i.kinds ?? {}).some(([k, n]) => !k.startsWith('cuisine:') && n >= LIKES.kind));
const rough = (i: ScoreInput, p: Place) => (i.mode === 'local' ? 0 : i.taste[p.category] - 50 + (i.kinds?.[p.kind] ?? 0) * LEARN.kindPoints) + p.fame * 14 + (i.swipes[p.id] === 'like' ? 40 : i.swipes[p.id] === 'dislike' ? -200 : 0);
/** The best few by the rough guess, with no neighborhood or kind taking every spot. */
function shortlist(places: Place[], worth: (p: Place) => number, perHood: number, perKind: number, most: number) {
  const hoods = new Map<string, number>(), kinds = new Map<string, number>(), out: Place[] = [];
  for (const { p } of places.map((p) => ({ p, w: worth(p) })).sort((a, b) => b.w - a.w)) {
    const k = `${p.hoodId}|${p.kind}`, h = hoods.get(p.hoodId) ?? 0, n = kinds.get(k) ?? 0;
    if (h >= perHood || n >= perKind) continue;
    hoods.set(p.hoodId, h + 1); kinds.set(k, n + 1); out.push(p);
    if (out.length >= most) break;
  }
  return out;
}
/** Close enough to walk to. Checks the box around it first, since this runs over a whole city. */
const nearTo = (at: LatLng, within: number) => (p: LatLng) => Math.abs(p.lat - at.lat) * 111 <= within && Math.abs(p.lng - at.lng) * 85 <= within * 1.6 && km(at, p) <= within;

const MORNING = ['coffee', 'bakery', 'brunch', 'park', 'garden', 'market', 'market hall', 'trail', 'beach', 'museum', 'aquarium', 'zoo', 'books', 'landmark', 'historic site', 'bridge', 'sandwich', 'gallery', 'walk'];
const DAY_ONLY = ['museum', 'gallery', 'aquarium', 'zoo', 'historic site', 'cultural center', 'park', 'garden', 'trail', 'beach', 'landmark', 'bridge', 'coffee', 'bakery', 'stadium', 'walk', 'bike ride'];
/** Something to begin with, or something to finish on. A day that ends at four finishes like any other afternoon. */
function suits(p: Place, role: 'start' | 'end', d: Day) {
  if (p.kind === 'stadium' || p.closedDays.includes(d.weekday)) return false;
  if (role === 'start') return p.open <= d.start + 60 && p.close >= d.start + 60 && (d.start >= 960 || MORNING.includes(p.kind));
  return p.open <= d.end - 60 && p.close >= d.end - 30 && (d.end < 1080 || !DAY_ONLY.includes(p.kind));
}
const WORDS: Record<string, string> = {
  coffee: 'coffee', bakery: 'bakeries', dessert: 'desserts', books: 'bookshops', records: 'record shops', 'music shop': 'music shops', vintage: 'vintage shops', market: 'markets', boutique: 'shops', gifts: 'shops', 'department store': 'shops', 'market hall': 'food halls',
  museum: 'museums', gallery: 'galleries', 'cultural center': 'arts centers', aquarium: 'aquariums', zoo: 'zoos', landmark: 'landmarks', bridge: 'bridges', 'historic site': 'historic sites', park: 'parks', garden: 'gardens', trail: 'trails', beach: 'beaches',
  bar: 'bars', 'wine bar': 'wine bars', brewery: 'breweries', club: 'clubs', music: 'live music', theater: 'theaters', comedy: 'comedy', 'opera house': 'opera', cinema: 'movies', walk: 'walks', 'bike ride': 'bike rides', 'shopping street': 'shops', brunch: 'brunch', pizza: 'pizza', sushi: 'sushi', tacos: 'tacos', 'amusement park': 'rides',
};
/** Already covered by "places to eat", so not said twice. */
const EATING = ['brunch', 'pizza', 'sushi', 'tacos'];
const wordFor = (p: Place) => WORDS[p.kind] ?? (p.category === 'food' ? 'places to eat' : null);
/** "Close to coffee and bookshops you’d like", or a plain fact when we don't know what they like. */
function areaReason(i: ScoreInput, at: LatLng, suited: Place[], known: Place[]): { line: string; personal: boolean } {
  const near = suited.filter(nearTo(at, 0.7)), liked = new Map<string, { n: number; lean: number }>();
  for (const p of near) {
    const w = leans(i, p) && wordFor(p);
    if (!w) continue;
    const had = liked.get(w) ?? { n: 0, lean: 0 };
    liked.set(w, { n: had.n + 1, lean: Math.max(had.lean, (i.kinds?.[p.kind] ?? 0) * 40 + i.taste[p.category] - 50) });
  }
  // One bookshop isn't "bookshops".
  const top = [...liked].filter(([, x]) => x.n >= 2).sort((a, b) => b[1].lean + Math.min(8, b[1].n) * 2 - a[1].lean - Math.min(8, a[1].n) * 2).map(([w]) => w).filter((w, _, all) => !(EATING.includes(w) && all.includes('places to eat'))).slice(0, 2);
  if (top.length) return { line: `Close to ${top.join(' and ')} you’d like`, personal: true };
  const sight = known.map((p) => ({ p, d: km(at, p) })).filter((x) => x.d <= 0.9).sort((a, b) => b.p.fame - b.d * 1.5 - a.p.fame + a.d * 1.5)[0];
  return { line: sight ? `Close to ${sight.p.name}` : near.length >= 8 ? 'Plenty to choose from close by' : near[0] ? `Close to ${near[0].name}` : 'Neighborhood', personal: false };
}
const STATION = /\b(station|terminal|union|central|transit cent(er|re))\b/i;
const FAR: Record<TravelMode, number> = { walk: 4, transit: 12, car: 30 };

/** Three to five places to start or end a day, spread out, each with a reason that's true. */
export function placeIdeas(cityId: string, role: 'start' | 'end', i: ScoreInput, d: Day, { hoodIds, near, limit = 4 }: { /** Only look in these neighborhoods. */ hoodIds?: string[]; /** The other end of the day, when it's been chosen. */ near?: LatLng; limit?: number } = {}): Idea[] {
  const data = cityData(cityId);
  if (!data) return [];
  const only = hoodIds?.length ? new Set(hoodIds) : null, reach = near && nearTo(near, FAR[d.travel ?? 'transit']);
  let hoods = data.hoods.filter((h) => !only || only.has(h.id));
  if (reach && hoods.filter(reach).length >= 2) hoods = hoods.filter(reach);
  const inside = new Set(hoods.map((h) => h.id)), suited = data.places.filter((p) => suits(p, role, d)), known = data.places.filter((p) => p.fame >= 2 && p.kind !== 'stadium' && !p.path);
  // With nothing to go on, well known beats a made-up preference.
  const mine = knowsTaste(i), pool = mine
    ? [...new Set([...known.filter((p) => inside.has(p.hoodId)), ...shortlist(suited.filter((p) => inside.has(p.hoodId)), (p) => rough(i, p) + (leans(i, p) ? 20 : 0), 8, 4, 320)])]
    : [...known.filter((p) => inside.has(p.hoodId)), ...shortlist(suited.filter((p) => inside.has(p.hoodId)), (p) => p.fame, 5, 5, 600)].filter((p, k, all) => all.indexOf(p) === k);
  const scores = new Map(pool.map((p) => [p.id, mine ? placeScore(i, p) + (leans(i, p) ? 25 : 0) + p.fame * 12 : p.fame ? p.fame * 30 : 1])), rate = (p: Place) => scores.get(p.id)!;
  const out: Idea[] = [], spots: LatLng[] = [];
  const stations = d.travel === 'car' ? [] : data.starts.filter((s) => STATION.test(s.name));
  const room = Math.max(1, limit - (stations.length ? 1 : 0));
  for (const h of strongAreas(pool, hoods, rate, room * 4)) {
    if (out.length >= room) break;
    const best = pool.filter((p) => p.hoodId === h.id);
    if (!best.length) continue;
    // The middle of what's good there, not the middle of the shape, which can be a pond or a rail yard.
    const heart = best.map((p) => { const close = nearTo(p, 0.6); return { p, w: best.reduce((n, x) => n + (close(x) ? rate(x) : 0), 0) }; }).sort((a, b) => b.w - a.w)[0].p;
    if (spots.some((s) => km(s, heart) < 0.9)) continue;
    spots.push(heart);
    out.push({ point: { ...areaPoint(h), lat: heart.lat, lng: heart.lng }, title: h.name, icon: 'area', ...areaReason(i, heart, suited, known) });
  }
  const from = spots[0] ?? data.city, station = stations.map((s) => ({ s, d: Math.min(...(spots.length ? spots : [from]).map((x) => km(s, x))) })).sort((a, b) => a.d - b.d)[0];
  if (station && station.d <= 3) out.push({ point: station.s, title: station.s.name, line: role === 'start' ? 'A station, easy to arrive at' : 'A station, easy to get home from', icon: 'station', personal: false });
  // A small town may only have one neighborhood, so fill up with single places.
  for (const p of [...pool].sort((a, b) => rate(b) - rate(a))) {
    if (out.length >= Math.min(3, limit)) break;
    if (p.path || out.some((x) => x.place?.kind === p.kind)) continue;
    const personal = leans(i, p);
    out.push({ point: placePoint(p), title: p.name, line: personal ? reasonFor(i, p) : p.fame >= 2 ? 'One of the best-known places here' : hood(p.hoodId).name, icon: 'place', place: p, personal });
  }
  return out;
}

/** Arenas are on our map as music venues. Without a game or a show there's nothing to see, and we only know about games. */
const ARENA = /\b(arena|stadium|coliseum|colosseum|fieldhouse|amphitheat(er|re)|center|centre|garden|pavilion|dome|field)\b/i;
export const isArena = (p: Place) => p.kind === 'stadium' || (p.kind === 'music' && ARENA.test(p.name));
/** Whether a full visit fits in the day while it's open, as far as we know its hours. */
export const openFor = (p: Place, d: Day) => !p.closedDays.includes(d.weekday) && Math.max(p.open, d.start) + p.minutes <= Math.min(p.close, d.end);
export type MustIdea = { place: Place; line: string; game?: Game };
/** Places worth building a day around: a mix of kinds and areas, best first. */
export function mustIdeas(cityId: string, i: ScoreInput, { day, hoodIds, skip, games = [], limit = 12 }: { day?: Day; hoodIds?: string[]; skip?: Set<string>; /** That day's games. Without one, a stadium is never suggested. */ games?: Game[]; limit?: number } = {}): MustIdea[] {
  const data = cityData(cityId), only = hoodIds?.length ? new Set(hoodIds) : null;
  if (!data) return [];
  const worth = (p: Place) => rough(i, p) + p.fame * 8;
  const fine = data.places.filter((p) => (!only || only.has(p.hoodId)) && !skip?.has(p.id) && i.swipes[p.id] !== 'dislike' && !isArena(p) && (!day || openFor(p, day)) && (p.fame > 0 || p.more?.about || leans(i, p) || data.places.length < 60));
  const rated = shortlist(fine, worth, 14, 3, 240).map((p) => ({ p, s: placeScore(i, p) + p.fame * 9 + (leans(i, p) ? ((i.kinds?.[p.kind] ?? 0) >= LIKES.kind ? 45 : 24) : 0) })).sort((a, b) => b.s - a.s);
  const picks: Place[] = [], tags = new Map<string, number>(), areas = new Map<string, number>();
  const inWalk = (a: Place, b: Place) => !!a.waypoints?.includes(b.id) || !!b.waypoints?.includes(a.id);
  while (picks.length < limit && rated.length) {
    let top = -1, best = -Infinity;
    rated.forEach(({ p, s }, k) => {
      const v = s - (tags.get(tagOf(p)) ?? 0) * 34 - (areas.get(p.hoodId) ?? 0) * 12;
      if (v > best && !picks.some((x) => inWalk(x, p) || x.name === p.name)) { best = v; top = k; }
    });
    if (top < 0) break;
    const [{ p }] = rated.splice(top, 1);
    picks.push(p);
    tags.set(tagOf(p), (tags.get(tagOf(p)) ?? 0) + 1); areas.set(p.hoodId, (areas.get(p.hoodId) ?? 0) + 1);
  }
  const out: MustIdea[] = picks.map((place) => {
    const said = reasonFor(i, place), plain = !place.path && (said === place.blurb || said === plainFact(place, hood(place.hoodId).name)), word = wordFor(place);
    const why = (plain || /locals$/.test(said)) && leans(i, place) && word ? `You seem to like ${word}` : plain && place.fame >= 2 ? 'One of the best-known places here' : said.replace(/\.$/, '');
    // Nobody can promise a show is on.
    return { place, line: hoursSource(place) === 'unknown' && !place.demo ? `${why}. Check what’s on` : why };
  });
  const game = games.map((g) => ({ g, p: data.places.find((p) => p.id === g.venue) })).find((x) => x.p && !skip?.has(x.p.id));
  if (game?.p) out.splice(1, 0, { place: game.p, line: `${game.g.name}, that day`, game: game.g });
  return out;
}
