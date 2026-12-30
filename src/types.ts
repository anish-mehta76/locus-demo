export const CATEGORIES = ['food', 'drinks', 'museums', 'landmarks', 'parks', 'walks', 'movies', 'stage', 'shopping'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  food: 'Food', drinks: 'Drinks and nightlife', museums: 'Museums and history', landmarks: 'Landmarks',
  parks: 'Parks and outdoors', walks: 'Walks and rides', movies: 'Movies', stage: 'Theater and music', shopping: 'Shopping',
};
export type Taste = Record<Category, number>;
export type LatLng = { lat: number; lng: number };
export type City = LatLng & { id: string; name: string; state: string; population: number; hoodCount: number; placeCount: number };
export type Hood = LatLng & { id: string; cityId: string; name: string; borough?: string; count: number };
export type Place = LatLng & {
  id: string; name: string; category: Category; kind: string; hoodId: string; cityId: string; address: string;
  /** 0 is a neighborhood place; 3 is one the whole world has heard of. */
  fame: 0 | 1 | 2 | 3;
  /** Price and visit length are typical for the kind of place. So are the hours, unless hoursKnown. */
  price: 0 | 1 | 2 | 3 | 4; open: number; close: number; closedDays: number[]; minutes: number; blurb: string; demo: boolean; hoursKnown?: boolean;
  /** Walks and rides only: the route itself, which starts at lat/lng and finishes at `end`. */
  waypoints?: string[]; path?: LatLng[]; end?: LatLng; km?: number;
  more?: More;
};
/** What we know beyond the pin. Write-ups are ours; the rest comes from OpenStreetMap, where someone has filled it in. */
export type More = {
  about?: string; highlights?: string[]; tip?: string;
  cuisine?: string[]; web?: string; phone?: string; year?: number;
  outdoor?: boolean; vegan?: boolean; veggie?: boolean; reserve?: boolean; access?: boolean;
};
export type StartPoint = LatLng & { id: string; name: string };
export type Privacy = 'everyone' | 'friends' | 'me';
export type User = {
  id: string; name: string; username: string; homeHood: string; cityId: string; privacy: Privacy;
  taste: Taste; bio?: string; demo: boolean;
  /** Real people only: extras they chose, how many follow them and the other way round, and which picture is their current one. */ ring?: string; banner?: string; followers?: number; following?: number; face?: string;
};
export type Rating = { userId: string; placeId: string; score: number; tip?: string; /** Set by the database for real people: they were a local there. */ local?: boolean };
export type Swipe = 'like' | 'dislike' | 'unseen';
export type View = 'everyone' | 'locals' | 'friends' | 'person';
export type TrustLevel = 'low' | 'medium' | 'high';
export type TrustMap = Record<string, Partial<Record<Category, TrustLevel>>>;
export type Mode = 'taste' | 'local' | 'mix';
export type TravelMode = 'walk' | 'transit' | 'car';
/** What sort of outing this is. The same person wants different places on a date and on a slow Sunday. */
export const COMPANIES = ['solo', 'date', 'group', 'easy'] as const;
export type Company = (typeof COMPANIES)[number];
/** "Which of these two would you go back to?" */
export type Preference = { win: string; lose: string; at: number };

/** One visit worth remembering, to any kind of place: a meal, a show, a walk. Private unless `shared` is on. */
export type Entry = {
  id: string; placeId: string; /** When they went. */ at: number; note?: string;
  /** What stood out: a dish, a painting, a view. */ best?: string[];
  /** Who came, by name, and the friends among them by id. */ people?: string[]; friends?: string[];
  /** Would go back. */ again?: boolean; /** Ids of photos, kept apart from this so saving stays quick. */ photos?: string[];
  /** Friends can see this visit's note, highlights and photos. */ shared?: boolean;
};
/** A list someone makes themselves, of any kinds of place. In order when `ranked`. */
export type Collection = { id: string; title: string; note?: string; placeIds: string[]; ranked: boolean; /** A line about a place, by place id. */ notes: Record<string, string>; at: number };
