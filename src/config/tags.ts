import type { Place } from '@/types';
/** What sort of outing a place is. Shown as a colored tag on every place, and used to filter and group lists. */
export const TAGS = ['eat', 'cafe', 'drinks', 'live', 'museums', 'sights', 'aquarium', 'zoo', 'fun', 'outdoors', 'walks', 'movies', 'shopping'] as const;
export type Tag = (typeof TAGS)[number];
type Look = { many: string; one: string; /** Background and text, light then dark. */ light: [string, string]; dark: [string, string]; kinds: string[] };
export const TAG: Record<Tag, Look> = {
  eat: { many: 'Restaurants', one: 'Restaurant', light: ['#FFE3D8', '#8F2F12'], dark: ['#4A2316', '#FFB79E'], kinds: ['pizza', 'tacos', 'noodles', 'sushi', 'curry', 'dumplings', 'dinner', 'seafood', 'steak', 'burger', 'sandwich', 'brunch', 'soul food', 'veggie', 'market hall'] },
  cafe: { many: 'Coffee and sweets', one: 'Coffee and sweets', light: ['#F6E6D2', '#70450F'], dark: ['#3F2C15', '#F0C68E'], kinds: ['coffee', 'bakery', 'dessert'] },
  drinks: { many: 'Drinks', one: 'Drinks', light: ['#F3DEF1', '#7A2170'], dark: ['#41203D', '#F0AEE6'], kinds: ['bar', 'wine bar', 'brewery', 'club'] },
  live: { many: 'Shows and music', one: 'Show', light: ['#E5DFFB', '#4A2F9E'], dark: ['#2C2450', '#C4B5FA'], kinds: ['music', 'theater', 'comedy', 'opera house'] },
  museums: { many: 'Museums and art', one: 'Museum or art', light: ['#DCE8FB', '#1D4A8C'], dark: ['#1B3050', '#A9CBFA'], kinds: ['museum', 'gallery', 'cultural center'] },
  sights: { many: 'Sights', one: 'Sight', light: ['#FFEFC2', '#6B4A00'], dark: ['#3F3210', '#FFD977'], kinds: ['landmark', 'bridge', 'historic site'] },
  aquarium: { many: 'Aquariums', one: 'Aquarium', light: ['#CBF2F7', '#075563'], dark: ['#133941', '#A0E9F4'], kinds: ['aquarium'] },
  zoo: { many: 'Zoos', one: 'Zoo', light: ['#DFF3CE', '#345915'], dark: ['#243816', '#CBEEA7'], kinds: ['zoo'] },
  fun: { many: 'Family fun', one: 'Family fun', light: ['#FFDCE6', '#96204A'], dark: ['#4A1C2D', '#FFAAC4'], kinds: ['amusement park', 'stadium'] },
  outdoors: { many: 'Parks and beaches', one: 'Outdoors', light: ['#DBF3DD', '#17602F'], dark: ['#173B28', '#8BE5AE'], kinds: ['park', 'garden', 'trail', 'beach'] },
  walks: { many: 'Walks and rides', one: 'Walk or ride', light: ['#D6F2EF', '#0B5A55'], dark: ['#123B39', '#86E0D8'], kinds: ['walk', 'bike ride', 'shopping street'] },
  movies: { many: 'Movies', one: 'Movies', light: ['#E4E7EC', '#36424F'], dark: ['#2C363F', '#C6D1DB'], kinds: ['cinema'] },
  shopping: { many: 'Shopping', one: 'Shopping', light: ['#E9F5C6', '#465A05'], dark: ['#2F3A12', '#CDE97F'], kinds: ['books', 'records', 'music shop', 'vintage', 'market', 'boutique', 'gifts', 'department store'] },
};
const byKind = new Map(TAGS.flatMap((t) => TAG[t].kinds.map((k) => [k, t] as const)));
export const tagOf = (p: Pick<Place, 'kind'>): Tag => byKind.get(p.kind) ?? 'sights';

/** What the moment calls for. Worked out from the kind of place, its price and its hours. */
export const MOODS = ['date', 'kids', 'rain', 'group', 'late', 'outside', 'free'] as const;
export type Mood = (typeof MOODS)[number];
export const MOOD_LABEL: Record<Mood, string> = { date: 'Date night', kids: 'With kids', rain: 'Rainy day', group: 'Big group', late: 'Late night', outside: 'Outdoor seating', free: 'Free' };
const FITS: Partial<Record<Mood, string[]>> = {
  date: ['wine bar', 'sushi', 'steak', 'music', 'opera house', 'theater', 'garden', 'comedy'],
  kids: ['zoo', 'aquarium', 'amusement park', 'beach', 'park', 'dessert', 'cinema', 'pizza', 'stadium'],
  rain: ['aquarium', 'museum', 'gallery', 'cultural center', 'cinema', 'books', 'records', 'department store', 'market hall', 'theater', 'coffee'],
  group: ['brewery', 'dumplings', 'market hall', 'bar', 'stadium', 'beach', 'park'],
};
export function moodsOf(p: Place): Mood[] {
  return MOODS.filter((m) => (m === 'late' ? p.close >= 24 * 60 && !(p.open === 0 && p.close === 1440) : m === 'outside' ? !!p.more?.outdoor : m === 'free' ? p.price === 0 : FITS[m]!.includes(p.kind) || (m === 'date' && p.kind === 'dinner' && p.price >= 3)));
}
