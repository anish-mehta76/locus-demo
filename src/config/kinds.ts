import type { Place } from '@/types';
/** Typical details by kind of place: [opens, closes, minutes, price 0-4, closed weekdays]. Real hours come from Google Maps, one tap away. */
type Typical = [open: number, close: number, minutes: number, price: Place['price'], closed?: number[]];
const T: Record<string, Typical> = {
  pizza: [11, 23, 45, 1], tacos: [11, 22, 45, 1], noodles: [11.5, 22, 50, 2], sushi: [12, 22.5, 70, 3], curry: [11.5, 22, 55, 2], dumplings: [10, 21, 50, 2], dinner: [11.5, 23, 75, 2],
  seafood: [12, 22.5, 75, 3], steak: [12, 23, 80, 3], burger: [11, 23, 45, 1], sandwich: [9, 20, 35, 1], brunch: [8, 21, 60, 2], 'soul food': [11.5, 22, 60, 2], veggie: [11, 21.5, 55, 2],
  coffee: [7, 18, 30, 1], bakery: [7, 19, 25, 1], dessert: [12, 23, 30, 1],
  bar: [16, 26, 60, 2], 'wine bar': [16, 24, 60, 2], brewery: [13, 24, 60, 2], club: [20, 28, 90, 2],
  museum: [10, 17, 80, 2, [1]], gallery: [11, 18, 40, 0, [0, 1]], 'cultural center': [10, 18, 45, 0, [0]], zoo: [10, 17, 110, 2], aquarium: [10, 17, 110, 2],
  landmark: [0, 24, 25, 0], bridge: [0, 24, 30, 0], 'historic site': [10, 17, 50, 1, [1]], stadium: [10, 22, 60, 2], 'amusement park': [11, 22, 120, 3], 'market hall': [10, 21, 45, 1], park: [6, 22, 50, 0], garden: [9, 18, 50, 1], trail: [6, 20, 70, 0], beach: [6, 21, 75, 0],
  walk: [7, 20.5, 45, 0], 'bike ride': [7, 20, 45, 1], 'shopping street': [10, 20, 60, 0],
  cinema: [12, 24, 120, 1], music: [18.5, 25, 100, 2], theater: [18, 23, 110, 3, [1]], comedy: [18.5, 24, 90, 2], 'opera house': [18, 23, 130, 4, [1]],
  books: [10, 20, 35, 0], records: [11, 20, 35, 0], 'music shop': [11, 18, 30, 0, [0]], vintage: [11, 19, 40, 1], market: [9, 17, 45, 1], boutique: [11, 19, 30, 1], gifts: [10, 19, 25, 1], 'department store': [10, 20, 45, 0],
};
const LINES: Record<string, string> = {
  pizza: 'A slice counts as a meal here', tacos: 'Order one more than you think', noodles: 'Hot bowl, quick turn', sushi: 'Sit at the counter if you can', curry: 'Ask how hot is hot', dumplings: 'Bring someone to share with', dinner: 'A proper sit-down', seafood: 'Ask what came in today', steak: 'Come hungry', burger: 'Two hands, no plans after', sandwich: 'Good to go or stay', brunch: 'Better late in the morning', 'soul food': 'Get the sides', veggie: 'You won’t miss the meat',
  coffee: 'A good place to look at the map', bakery: 'Early is better', dessert: 'There’s always room', bar: 'One drink, maybe two', 'wine bar': 'Let them pick the glass', brewery: 'Get the small pours', club: 'Late, and later',
  museum: 'An hour or two well spent', gallery: 'Short, free, usually quiet', 'cultural center': 'See what’s on today', aquarium: 'Leave time for the exhibits', zoo: 'Go early, before the naps', landmark: 'Worth the detour', bridge: 'Better from the middle than from the car', 'historic site': 'Somebody’s house, once', stadium: 'Check who’s playing', 'amusement park': 'Rides first, fries after', 'market hall': 'Do a lap before you choose', park: 'Sit down for a minute', garden: 'Slow walking only', trail: 'Decent shoes', beach: 'Bring a towel',
  walk: 'Comfortable shoes', 'bike ride': 'Rent a bike if you didn’t bring one', 'shopping street': 'Just looking is allowed',
  cinema: 'For tired feet', music: 'Check who’s on tonight', theater: 'Check what’s playing', comedy: 'Avoid the front row', 'opera house': 'Look up', books: 'You’ll leave with one', records: 'Flip through the new arrivals', 'music shop': 'Ask before you play one', vintage: 'Try the coat on', market: 'Bring a bag', boutique: 'A quick look', gifts: 'For whoever’s feeding the cat', 'department store': 'Start at the top and work down',
};
export const details = (kind: string) => {
  const [open, close, minutes, price, closedDays = []] = T[kind] ?? T.landmark;
  return { open: Math.round(open * 60), close: Math.round(close * 60), minutes, price, closedDays, blurb: `${LINES[kind] ?? 'Have a look'}.` };
};
