import { SAMPLE_PEOPLE } from '@/config/rules';
import { CATEGORIES, type Place, type Rating, type Taste, type User } from '@/types';
import { hash01 } from './hash';

/**
 * SAMPLE PEOPLE. None of them exist. They let the Locals, Friends and Person views be tried before real
 * members join. Scores on real places stay between 6 and 9.8 and never come with a written tip, so no
 * real business gets an invented complaint. `SAMPLE_PEOPLE = false` in config/rules.ts removes them all.
 */
const taste = (t: Partial<Taste>): Taste => ({ ...(Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste), ...t });
const friend = (name: string, homeHood: string, privacy: User['privacy'], bio: string, t: Partial<Taste>): User => ({ id: `u-${name.toLowerCase()}`, name, username: name.toLowerCase(), homeHood, cityId: homeHood.split(':')[0], privacy, bio, taste: taste(t), demo: true });
export const FRIENDS: User[] = !SAMPLE_PEOPLE ? [] : [
  friend('Bob', 'new-york-ny:forest-hills', 'friends', 'Plans trips around lunch.', { food: 97, drinks: 62, walks: 35, museums: 22, landmarks: 28, shopping: 30, movies: 40 }),
  friend('Mei', 'new-york-ny:flushing', 'friends', 'Will read every wall label.', { museums: 95, stage: 88, walks: 60, landmarks: 70, food: 55, drinks: 20, shopping: 35 }),
  friend('Priya', 'chicago-il:pilsen', 'everyone', 'Knows the door guy.', { drinks: 96, stage: 90, food: 60, parks: 25, museums: 38 }),
  friend('Dante', 'new-york-ny:astoria', 'friends', 'Outside until it’s dark.', { parks: 96, walks: 95, landmarks: 75, shopping: 66, drinks: 30, museums: 35, movies: 25 }),
  friend('Ruth', 'new-york-ny:harlem', 'me', 'Keeps rankings to themself.', { museums: 85, shopping: 80, food: 45 }),
  friend('Theo', 'chicago-il:logan-square', 'friends', 'Ten movies a month.', { movies: 98, walks: 30, food: 60, shopping: 55, parks: 30 }),
  friend('Lena', 'chicago-il:wicker-park', 'everyone', 'Record shops first.', { shopping: 95, stage: 82, drinks: 65 }),
  // Nobody's friend to begin with: these are who "People with taste like yours" can suggest.
  friend('Noor', 'new-york-ny:jackson-heights', 'everyone', 'Orders for the table.', { food: 92, walks: 74, shopping: 62, parks: 58, museums: 34, movies: 30 }),
  friend('Walt', 'new-york-ny:park-slope', 'everyone', 'Museum first, then a long lunch.', { museums: 90, landmarks: 76, food: 72, walks: 66, drinks: 28, movies: 42 }),
  friend('Ines', 'new-york-ny:bushwick', 'everyone', 'Always knows who’s playing.', { drinks: 88, stage: 92, food: 70, landmarks: 26, parks: 40 }),
  friend('Kofi', 'chicago-il:hyde-park', 'everyone', 'Walks there, walks back.', { walks: 92, parks: 90, food: 66, museums: 68, shopping: 28, drinks: 34 }),
];
const byId = new Map(FRIENDS.map((u) => [u.id, u]));
/** Crowd ids carry their neighborhood: "demo|new-york-ny:astoria|3". */
export function sampleUser(id: string): User | undefined {
  if (!byId.has(id) && id.startsWith('demo|')) {
    const [, homeHood, n] = id.split('|'), h = hash01(id + 'p');
    byId.set(id, { id, name: `Sample person ${n}`, username: id, homeHood, cityId: homeHood.split(':')[0], demo: true, privacy: h < 0.25 ? 'me' : h < 0.6 ? 'friends' : 'everyone', taste: Object.fromEntries(CATEGORIES.map((c) => [c, Math.round(25 + 60 * hash01(id + c))])) as Taste });
  }
  return byId.get(id);
}
const cache = new Map<string, Rating[]>();
export function sampleRatings(p: Place): Rating[] {
  if (!SAMPLE_PEOPLE) return [];
  const have = cache.get(p.id);
  if (have) return have;
  const quality = 6.7 + 2.7 * hash01(p.id + 'lq');
  const visitors = quality * 0.35 + 0.65 * (6.8 + 1.8 * hash01(p.id + 'vq') + (p.category === 'landmarks' ? 0.8 : 0));
  const rows: Rating[] = [];
  const add = (u: User, chance: number, base: number, lean: number) => {
    if (hash01(u.id + p.id) > chance) return;
    const s = base + (u.taste[p.category] - 50) / lean + (hash01(p.id + u.id + 'n') - 0.5) * 1.5;
    rows.push({ userId: u.id, placeId: p.id, score: Math.round(Math.max(6, Math.min(9.8, s)) * 10) / 10 });
  };
  for (let i = 1; i <= 9; i++) add(sampleUser(`demo|${p.hoodId}|${i}`)!, 0.75, quality, 40);
  for (let i = 1; i <= 12; i++) add(sampleUser(`demo|${p.cityId}:visitor|${i}`)!, 0.6, visitors, 40);
  for (const u of FRIENDS) add(u, u.taste[p.category] > 80 ? (u.cityId === p.cityId ? 0.6 : 0.35) : u.cityId === p.cityId ? 0.25 : 0.08, visitors, 26);
  cache.set(p.id, rows);
  return rows;
}
/**
 * The places on a sample friend's map. The rating views above give friends a score on thousands of places, far
 * more than one person visits, so this keeps a believable handful: shared places, then home, then around town.
 */
export function sampleBeen(u: User, places: Place[], shared: string[] = []): Rating[] {
  const both = new Set(shared), order = (p: Place) => (both.has(p.id) ? 0 : p.hoodId === u.homeHood ? 1 : 2);
  const sorted = places.map((p) => ({ p, o: order(p), h: hash01(u.id + p.id + 'been') })).sort((a, b) => a.o - b.o || a.h - b.h);
  const out: Rating[] = [], taken = [0, 0, 0], room = [8, u.cityId === places[0]?.cityId ? 8 : 0, u.cityId === places[0]?.cityId ? 10 : 6];
  for (const { p, o } of sorted) {
    if (taken[o] >= room[o]) { if (o === 2) break; continue; }
    const r = sampleRatings(p).find((x) => x.userId === u.id);
    if (r) { out.push(r); taken[o]++; }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** How much likelier a place is to be on a list, by fame 0-3. Friends share the well-known ones, as real lists do. */
const PULL = [1, 4, 60, 600];
/** Places a sample friend hasn't been to, leaning to what they like most. */
export function sampleWants(u: User, places: Place[]): string[] {
  if (!SAMPLE_PEOPLE) return [];
  const out: string[] = [];
  for (const { p } of places.filter((p) => u.taste[p.category] >= 55).map((p) => ({ p, h: hash01(u.id + p.id + 'want') / PULL[p.fame] })).sort((a, b) => a.h - b.h)) {
    if (out.length === 7) break;
    if (!sampleRatings(p).some((r) => r.userId === u.id)) out.push(p.id);
  }
  return out;
}
/** Which sample people follow each other. Made up, and the same every time. */
const followsOne = (a: User, b: User) => a.id !== b.id && hash01(`${a.id}>${b.id}`) < 0.5;
export const sampleFollowers = (u: User) => FRIENDS.filter((x) => followsOne(x, u));
export const sampleFollowing = (u: User) => FRIENDS.filter((x) => followsOne(u, x));
