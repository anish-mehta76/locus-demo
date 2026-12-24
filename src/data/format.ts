/** What scripts/places/build.py writes to public/data. Arrays, not objects, to keep downloads small. */
export type CityFile = {
  h: [name: string, lat: number, lng: number, borough: string | 0, places: number][];
  p: [name: string, kind: number, lat: number, lng: number, hood: number, address: string][];
  /** City outline: rings of [lng, lat, lng, lat, ...] in 1/10,000 degree. */
  o: number[][];
  s: [name: string, lat: number, lng: number][];
};
export type StateFile = Record<string, CityFile>;
export type IndexFile = { kinds: [string, string][]; cities: [id: string, name: string, state: string, lat: number, lng: number, population: number, hoods: number, places: number][] };
