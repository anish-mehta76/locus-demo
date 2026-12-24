import { CATEGORIES, type Category, type City, type Hood, type Place, type Rating, type Taste, type User } from '@/types';
import { PLACE_SEED } from './places.seed';

export const CITIES: City[] = [
  { id: 'queens', name: 'Queens', region: 'New York', lat: 40.722, lng: -73.845, startPoints: [
    { id: 'q-station', name: '71st Avenue station', lat: 40.7215, lng: -73.8445 }, { id: 'q-park', name: 'Corona Plaza', lat: 40.7498, lng: -73.8627 }] },
  { id: 'chicago', name: 'Chicago', region: 'Illinois', lat: 41.882, lng: -87.66, startPoints: [
    { id: 'c-union', name: 'Union Station', lat: 41.8787, lng: -87.6403 }, { id: 'c-damen', name: 'Damen Blue Line', lat: 41.9098, lng: -87.6776 }] },
  { id: 'shanghai', name: 'Shanghai', region: 'China', lat: 31.227, lng: 121.47, startPoints: [
    { id: 's-square', name: 'People’s Square', lat: 31.2323, lng: 121.4737 }, { id: 's-temple', name: 'Jing’an Temple metro', lat: 31.2236, lng: 121.4451 }] },
];

export const HOODS: Hood[] = [
  { id: 'forest-hills', cityId: 'queens', name: 'Forest Hills', lat: 40.7196, lng: -73.8448, radiusKm: 1, line: 'Tudor houses, tennis ghosts, very good bread.' },
  { id: 'corona', cityId: 'queens', name: 'Corona', lat: 40.747, lng: -73.8601, radiusKm: 1, line: 'Tacos till late and a park the size of a town.' },
  { id: 'richmond-hill', cityId: 'queens', name: 'Richmond Hill', lat: 40.6975, lng: -73.8309, radiusKm: 1, line: 'Roti, rum and Victorian porches.' },
  { id: 'pilsen', cityId: 'chicago', name: 'Pilsen', lat: 41.8565, lng: -87.6565, radiusKm: 1, line: 'Murals, mole and a quarry with a view.' },
  { id: 'west-loop', cityId: 'chicago', name: 'West Loop', lat: 41.8825, lng: -87.6485, radiusKm: 1, line: 'Old meat lockers, new menus.' },
  { id: 'wicker-park', cityId: 'chicago', name: 'Wicker Park', lat: 41.909, lng: -87.677, radiusKm: 1, line: 'Six corners, three record shops.' },
  { id: 'jingan', cityId: 'shanghai', name: 'Jing’an', lat: 31.2286, lng: 121.445, radiusKm: 1, line: 'Gold temple, hidden bars.' },
  { id: 'bund', cityId: 'shanghai', name: 'The Bund', lat: 31.2375, lng: 121.4855, radiusKm: 0.9, line: 'Old banks facing the river.' },
  { id: 'french-concession', cityId: 'shanghai', name: 'French Concession', lat: 31.2085, lng: 121.452, radiusKm: 1, line: 'Plane trees and lane houses.' },
  { id: 'lujiazui', cityId: 'shanghai', name: 'Lujiazui', lat: 31.235, lng: 121.508, radiusKm: 0.9, line: 'The tall side of the river.' },
];

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Stable 0-1 number for a string, so demo data never changes between runs. */
export function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const PLACES: Place[] = HOODS.flatMap((hood) =>
  PLACE_SEED[hood.id].map(([name, category, kind, price, hours, minutes, blurb], i, all) => {
    const [span, days] = hours.split('!');
    const [open, close] = span.split('-').map((h) => Math.round(Number(h) * 60));
    const angle = i * 2.39996 + hood.lat * 100;
    const r = hood.radiusKm * 0.82 * Math.sqrt((i + 0.6) / all.length);
    return {
      id: `${hood.id}--${slug(name)}`, name, category, kind, price, open, close, minutes, blurb, demo: true as const,
      closedDays: days ? days.split(',').map(Number) : [], hoodId: hood.id, cityId: hood.cityId,
      lat: hood.lat + (r * Math.sin(angle)) / 110.57,
      lng: hood.lng + (r * Math.cos(angle)) / (111.32 * Math.cos((hood.lat * Math.PI) / 180)),
    };
  }),
);

const taste = (t: Partial<Taste>): Taste => ({ ...(Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste), ...t });
const named = (id: string, name: string, homeHood: string, privacy: User['privacy'], bio: string, t: Partial<Taste>): User => ({
  id, name, username: id.replace('u-', ''), homeHood, cityId: HOODS.find((h) => h.id === homeHood)!.cityId, privacy, bio, taste: taste(t), demo: true,
});

export const NAMED_USERS: User[] = [
  named('u-bob', 'Bob', 'forest-hills', 'friends', 'Plans trips around lunch.', { food: 97, drinks: 62, museums: 22, landmarks: 28, shopping: 30, movies: 40 }),
  named('u-mei', 'Mei', 'jingan', 'friends', 'Will read every wall label.', { museums: 95, stage: 88, landmarks: 70, food: 55, drinks: 20, shopping: 35 }),
  named('u-priya', 'Priya', 'pilsen', 'everyone', 'Knows the door guy.', { drinks: 96, stage: 90, food: 60, parks: 25, museums: 38 }),
  named('u-dante', 'Dante', 'corona', 'friends', 'Outside until it’s dark.', { parks: 96, landmarks: 75, shopping: 66, drinks: 30, museums: 35, movies: 25 }),
  named('u-ruth', 'Ruth', 'richmond-hill', 'me', 'Keeps ratings to themself.', { museums: 85, shopping: 80, food: 45 }),
  named('u-theo', 'Theo', 'west-loop', 'friends', 'Ten movies a month.', { movies: 98, food: 60, shopping: 55, parks: 30 }),
  named('u-lena', 'Lena', 'wicker-park', 'everyone', 'Record shops first.', { shopping: 95, stage: 82, drinks: 65 }),
];

const LOCALS_PER_HOOD = 9;
export const CROWD: User[] = HOODS.flatMap((h) =>
  Array.from({ length: LOCALS_PER_HOOD }, (_, i): User => {
    const id = `demo-${h.id}-${i + 1}`;
    return {
      id, name: `Demo ${h.name} local ${i + 1}`, username: id, homeHood: h.id, cityId: h.cityId, demo: true,
      privacy: hash01(id + 'p') < 0.25 ? 'me' : hash01(id + 'p') < 0.6 ? 'friends' : 'everyone',
      taste: Object.fromEntries(CATEGORIES.map((c) => [c, Math.round(25 + 60 * hash01(id + c))])) as Taste,
    };
  }),
);
export const USERS = [...NAMED_USERS, ...CROWD];

const TIPS: Partial<Record<Category, string[]>> = {
  food: ['Go before noon or after two.', 'Sit at the counter. It’s faster and better.', 'Skip the menu, ask what’s fresh.'],
  drinks: ['Weeknights only. Trust me.', 'First stool on the left has the best view of the bar.'],
  museums: ['Start upstairs, everyone starts downstairs.', 'An hour is enough. Two if it rains.'],
  landmarks: ['Come at dusk when the lights go on.', 'Two minutes to see, twenty to enjoy.'],
  parks: ['Use the north entrance, it’s quieter.', 'Bring a snack. Bring two.'],
  movies: ['Back row, center. Popcorn’s free on refill.'],
  stage: ['Tickets at the door are cheaper.', 'Stay for the second half.'],
  shopping: ['Prices drop on weekdays after five.', 'Check the back room.'],
};

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const RATINGS: Rating[] = PLACES.flatMap((p) => {
  const localQuality = 6.2 + 3.1 * hash01(p.id + 'lq');
  // Visitors over-rate landmarks and under-rate everyday spots.
  const visitorQuality = localQuality * 0.35 + 0.65 * (6 + 2.4 * hash01(p.id + 'vq') + (p.category === 'landmarks' ? 1.4 : p.price <= 1 ? -0.5 : 0.5));
  return USERS.flatMap((u): Rating[] => {
    const local = u.homeHood === p.hoodId;
    const isNamed = u.id.startsWith('u-');
    const roll = hash01(u.id + p.id);
    const chance = isNamed ? (u.taste[p.category] > 80 ? 0.85 : u.cityId === p.cityId ? 0.55 : 0.3) : local ? 0.75 : u.cityId === p.cityId ? 0.25 : 0.06;
    if (roll > chance) return [];
    const lean = (u.taste[p.category] - 50) / (isNamed ? 16 : 40);
    const noise = (hash01(p.id + u.id + 'n') - 0.5) * (isNamed ? 2 : 1.6);
    const score = Math.round(clamp((local ? localQuality : visitorQuality) * (isNamed ? 0.9 : 1) + lean + noise, 1.5, 9.8) * 10) / 10;
    const tips = TIPS[p.category]!;
    const tip = u.privacy !== 'me' && hash01(u.id + p.id + 't') < (local ? 0.16 : 0.04) ? tips[Math.floor(hash01(p.id + u.id + 'k') * tips.length)] : undefined;
    return [{ userId: u.id, placeId: p.id, score, tip }];
  });
});
export type { Category };
