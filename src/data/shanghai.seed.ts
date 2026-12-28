import type { Category } from '@/types';
/** DEMO DATA. The neighborhoods are real, every place is invented. It exists to try a long flight and a city abroad. */
export const SHANGHAI: { hood: string; lat: number; lng: number; places: [name: string, category: Category, kind: string, blurb: string][] }[] = [
  { hood: 'Jing’an', lat: 31.2286, lng: 121.445, places: [
    ['Wuding Road Soup Buns', 'food', 'dumplings', 'Bite, sip, wait, then eat.'],
    ['Temple Side Noodles', 'food', 'noodles', 'Scallion oil. That is the whole dish.'],
    ['Lane 98 Cocktails', 'drinks', 'bar', 'Knock at the barbershop.'],
    ['Golden Roof Temple', 'landmarks', 'landmark', 'Gold roofs, glass towers behind.'],
    ['Sculpture Garden North', 'parks', 'park', 'A blue dinosaur of tangled steel.'],
    ['Jing’an Garden Zoo', 'museums', 'zoo', 'Walk through the aviary and linger by the otter pool.'],
  ] },
  { hood: 'The Bund', lat: 31.2375, lng: 121.4855, places: [
    ['Harbor Crab House', 'food', 'seafood', 'Hairy crab in season, crab noodles always.'],
    ['Customs Clock Walk', 'landmarks', 'landmark', 'The river on one side, 1920s banks on the other.'],
    ['Old Bank Museum', 'museums', 'museum', 'Vault doors, ledgers, marble floors.'],
    ['Rockbund Screening Room', 'movies', 'cinema', 'Restored Shanghai classics, English subtitles.'],
    ['Jinling Arcade Market', 'shopping', 'market', 'Buttons, ribbon, snacks, more buttons.'],
    ['Bund Clocktower Coffee', 'food', 'coffee', 'Espresso by the river before the ferry ride.'],
  ] },
  { hood: 'French Concession', lat: 31.2085, lng: 121.452, places: [
    ['Plane Tree Kitchen', 'food', 'dinner', 'Red-cooked pork in a lane house.'],
    ['Yongkang Coffee', 'food', 'coffee', 'Watch the street from a tiny stool.'],
    ['Shikumen House Museum', 'museums', 'museum', 'A family’s home, 1930, down to the teacups.'],
    ['Fuxing Lawn', 'parks', 'park', 'Ballroom dancing at ten, chess at noon.'],
    ['Lane House Jazz', 'stage', 'music', 'Upright bass, low ceiling.'],
  ] },
  { hood: 'Lujiazui', lat: 31.235, lng: 121.508, places: [
    ['Ferry Pier Wontons', 'food', 'dumplings', 'Off the ferry, first door on the left.'],
    ['Cloud Deck', 'landmarks', 'landmark', 'Look down on other skyscrapers.'],
    ['River Loop Park', 'parks', 'park', 'Evening runners and every light at once.'],
    ['Pudong Glass Gallery', 'museums', 'museum', 'Modern art with a river for a wall.'],
    ['Tower Concert Hall', 'stage', 'music', 'Serious acoustics, cheap seats behind the choir.'],
    ['Pudong Ocean Aquarium', 'museums', 'zoo', 'Follow the glass tunnel past rays and schools of fish.'],
    ['Riverbend Coffee', 'food', 'coffee', 'A quiet table overlooking the water.'],
  ] },
];
