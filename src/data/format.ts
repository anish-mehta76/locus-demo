/** What scripts/places/build.py writes to public/data. Arrays, not objects, to keep downloads small. */
export type CityFile = {
  h: [name: string, lat: number, lng: number, borough: string | 0, places: number][];
  /** Extra venues and source cuisines for existing rows, kept separate to preserve stable walks. */
  r?: [name: string, kind: number, lat: number, lng: number, hood: number, address: string, cuisine: string][];
  cuisines?: Record<number, string>;
  /** Rows a map update took out. Only known by id, for people who saved one. Written by scripts/places/catalog.py. */
  x?: [name: string, kind: number, lat: number, lng: number, hood: number][];
  p: [name: string, kind: number, lat: number, lng: number, hood: number, address: string, fame?: number, hours?: [open: number, close: number, closedDays: number[]]][];
  /** Walks and rides. The path is lat, lng, lat, lng, ... in 1/100,000 degree. */
  w?: [name: string, kind: number, hood: number, minutes: number, km: number, line: string, path: number[], fame: number][];
  /** City outline: rings of [lng, lat, lng, lat, ...] in 1/10,000 degree. */
  o: number[][];
  /** Each neighborhood's shape, in the order of `h`. A ring is a first lng, lat and then steps from it, in 1/100,000 degree. */
  b?: number[][][];
  /** Big parks and cemeteries, which sit between neighborhoods. */
  g?: [name: string, ...rings: number[][]][];
  s: [name: string, lat: number, lng: number][];
};
export type StateFile = Record<string, CityFile>;
export type IndexFile = { kinds: [string, string][]; cities: [id: string, name: string, state: string, lat: number, lng: number, population: number, hoods: number, places: number][];
  /** Towns that are now part of a bigger area: old id to new id. */
  moved?: Record<string, string>;
  /** The towns inside each such area, so search can find them before it loads. */
  towns?: Record<string, string[]>;
};
/** Old ids to new ones, for places whose pins were corrected and towns that joined an area. */
export type MovedFile = { places: Record<string, string>; hoods: Record<string, string> };

/** For the US map close up. Rings are a first lng, lat and then steps from it, in 1/10,000 degree. */
export type OutlinesFile = { cities: Record<string, number[][]>; states: Record<string, number[][]> };

/** What scripts/places/about.py writes for the areas that go deeper. Short keys, since most of the file is keys. */
export type AboutFile = {
  p: Record<string, { b?: string; h?: string[]; t?: string; c?: string[]; w?: string; n?: string; y?: number; o?: 1; v?: 1; g?: 1; r?: 1; a?: 1 }>;
  /** One line on a neighborhood or town. */
  h: Record<string, string>;
};
