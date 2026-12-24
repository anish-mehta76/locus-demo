import type { StateFile } from './format';
/** Web: states are separate files, fetched the first time you go there. */
export async function loadState(code: string): Promise<StateFile> {
  const base = (globalThis as { __dataBase?: string }).__dataBase ?? '/data/';
  const r = await fetch(`${base}${code}.json`);
  if (!r.ok) throw new Error(`Couldn't load ${code}`);
  return r.json();
}
