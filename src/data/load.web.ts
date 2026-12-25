import type { AboutFile, MovedFile, OutlinesFile, StateFile } from './format';
async function load<T>(name: string): Promise<T> {
  const base = (globalThis as { __dataBase?: string }).__dataBase ?? '/data/';
  const r = await fetch(`${base}${name}.json`);
  if (!r.ok) throw new Error(`Couldn't load ${name}`);
  return r.json();
}
/** Web: states are separate files, fetched the first time you go there. */
export const loadState = (code: string) => load<StateFile>(code);
export const loadMoved = () => load<MovedFile>('moved');
export const loadOutlines = () => load<OutlinesFile>('outlines');
export const loadAbout = (cityId: string) => load<AboutFile>(`about-${cityId}`);
