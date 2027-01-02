import type { AboutFile, MovedFile, OutlinesFile, StateFile } from './format';
const after = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));
/** On bad Wi-Fi a download can hang without ever failing. If nothing starts arriving, it's asked for once more, past the browser's own queue. */
async function ask(url: string): Promise<Response> {
  const first = fetch(url), got = await Promise.race([first, after(5000)]) ?? await Promise.race([Promise.any([first, fetch(url, { cache: 'no-store' })]), after(20000)]);
  if (!got) throw new Error('Too slow');
  return got;
}
async function load<T>(name: string): Promise<T> {
  const base = (globalThis as { __dataBase?: string }).__dataBase ?? '/data/';
  const r = await ask(`${base}${name}.json`);
  if (!r.ok) throw new Error(`Couldn't load ${name}`);
  return r.json();
}
/** Web: states are separate files, fetched the first time you go there. */
export const loadState = (code: string) => load<StateFile>(code);
export const loadMoved = () => load<MovedFile>('moved');
export const loadOutlines = () => load<OutlinesFile>('outlines');
export const loadAbout = (cityId: string) => load<AboutFile>(`about-${cityId}`);
