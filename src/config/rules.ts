/** Every tunable number in the product lives here. */
export const STATUS_LEVELS = [
  { id: 'novice', label: 'Novice', min: 0 },
  { id: 'explorer', label: 'Explorer', min: 0.1 },
  { id: 'intermediate', label: 'Intermediate', min: 0.3 },
  { id: 'expert', label: 'Expert', min: 0.55 },
  { id: 'legend', label: 'Legend', min: 0.85 },
] as const;

export const ROUTE = {
  maxLegMinutes: 25,
  maxTravelShare: 0.2,
  maxAreas: 3,
  neighborKm: 5,
  /** The most places someone can insist on in a day. */
  maxStops: 7,
  /** The most the planner fills a day with. A long evening can add one more. */
  fullDay: 8,
  minutesPerStop: 80,
  maxWait: 45,
  beamWidth: 12,
  travelPenaltyPerMin: 1.6,
  /** A leg longer than this breaks up the day, so every minute past it costs extra on top of travel. */
  easyLegMinutes: 10,
  longLegPenaltyPerMin: 1.5,
  /** How much a place's own score counts against travel, variety and pace. */
  scoreWeight: 1.8,
  waitPenaltyPerMin: 0.4,
  extraAreaPenalty: 14,
  repeatCategoryPenalty: 14,
  maxPerCategory: 2,
  /** Coffee, dessert and drinks between meals. More than this and the day is all eating. */
  maxTreats: 2,
  /** A day with a proper walk, park or beach in it beats one spent entirely indoors. */
  outdoorsBonus: 16,
  /** You can see a movie at home. It takes someone who loves them to spend two hours of a trip on one. */
  moviePenalty: 60,
  missedMealPenalty: 90,
  /** Discourages finishing hours before the user asked to. */
  unusedPenaltyPerMin: 0.7,
};

/**
 * How far a day may roam. `near` is the default and uses ROUTE as it is. `one` stays in a single neighborhood.
 * `city` is for a first visit: it may cross town to link the best of a whole city, and favors places everyone has heard of.
 * Even then a ride has to earn its place: what's convenient beats what's slightly better and far away.
 */
export const SCOPES = {
  one: { ...ROUTE, maxAreas: 1 },
  near: ROUTE,
  city: { ...ROUTE, maxAreas: 4, neighborKm: 8, maxLegMinutes: 30, maxTravelShare: 0.2, travelPenaltyPerMin: 1.2, extraAreaPenalty: 0 },
};
/** Extra points in a whole-city day, by fame 0-3. */
export const CITY_FAME = [0, 6, 16, 26];

export const MEALS = {
  lunch: { from: 11 * 60 + 30, to: 14 * 60 },
  dinner: { from: 17 * 60 + 30, to: 20 * 60 + 15 },
};

export const RATINGS = {
  /** Fewest ratings before an average is shown. */
  minCount: { everyone: 3, locals: 3, friends: 1, person: 1 },
  /** Small samples are pulled toward this score, as if this many people had given it. */
  priorScore: 7,
  priorCount: 4,
  localsShare: 0.75,
  /** Private ratings join an anonymous average only in groups at least this big. */
  minPrivateGroup: 3,
};

export const MATCH = { minOverlap: 5, minCategoryOverlap: 3 };

export const WEIGHTS = {
  taste: { taste: 0.55, community: 0.12, friends: 0.13, swipes: 0.2 },
  mix: { taste: 0.3, community: 0.35, friends: 0.15, swipes: 0.2 },
  local: { taste: 0, community: 0.85, friends: 0, swipes: 0.15 },
} as const;

/** How the app learns someone's taste, and how fast it lets go of the past. */
export const LEARN = {
  /** After this long a signal counts half as much. */
  halfLifeDays: 180,
  /** How strongly each thing speaks. A favorite is a deliberate pick; a save is only curiosity. */
  pull: { favorite: 2, ranked: 1.5, swipe: 1, revisit: 0.7, win: 0.6, save: 0.5, lose: 0.4, visit: 0.3 },
  /** Only the latest returns to one place count, so a daily coffee doesn't drown out everything else. */
  mostRevisits: 6,
  /** A score set by hand holds like this many swipes. */
  overrideWeight: 6,
  overrideEvidence: 2,
  /** Points a kind of place can gain or lose within its category. */
  kindPoints: 16,
  trendDays: 60,
  /** Points a category must move to be worth mentioning, and how much must be known from before. */
  trendStep: 6, trendNeeds: 4,
};
/** What it takes to call a pick more than a guess, in the same units as LEARN.pull. */
export const CONFIDENCE = { category: 3, kind: 1, some: 2 };
/** With friends along: how much of the score is everyone's average. The rest is whoever likes it least. */
export const PARTY_MEAN = 0.6;

/** Minutes to hold for an event. Ticketmaster gives a start time only, so these are typical lengths with the interval in. */
export const SHOW_MINUTES = { concert: 150, show: 150 } as const;

/** Extra points for a card liked while planning this day. Enough to win a close call, not enough to drag the day across town. */
export const LIKED_BONUS = 10;

/** Points for being well known, by fame 0-3. Local picks ignore it: that's the point of them. */
export const FAME = { taste: [0, 3, 8, 13], mix: [0, 3, 8, 13], local: [0, 0, 0, 0] } as const;

export const TRUST = { low: 0.6, medium: 1.2, high: 2.2 } as const;
/** Dollars per person for the whole day. */
export const BUDGETS = { low: 60, medium: 160, high: 320 } as const;
export const PRICE_USD = [0, 15, 32, 65, 120];
/** How widely the planner looks before settling on a day. */
export const SEARCH = { /** Below this score it isn't for them, however well it fits. A bar is no evening for someone who doesn't drink. */ least: 50, /** Unless an area has fewer than this that are. */ enough: 4, anchors: 6, neighbors: 2, mealsPerArea: 4, othersPerArea: 2, /** Of each sort of evening. */ eveningsPerArea: 2 };
/** Sample people rate places so the Locals and Friends views can be tried. Turn this off to remove every one of them. */
export const SAMPLE_PEOPLE = true;
/** The US map draws cities as shapes only where at least this many sit within `gapKm` of each other in a run. The rest are dots. */
export const PATCH = { minCities: 6, gapKm: 3 };
/** Swapping one stop: how many to offer and how far to look, then what being the same sort of place is worth and what each km and each other stop of the same kind costs, in points of score. `look` is how many are tried. */
export const SWAP = { show: 3, km: 1.5, alike: 15, perKm: 12, repeat: 25, look: 40 };
/** The chance of rain, in percent, from which an outdoor stop is worth swapping, and how many days ahead a forecast is worth showing. */
export const RAIN = { likely: 60, daysAhead: 7 };
