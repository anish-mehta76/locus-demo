import { STATE_FILES } from './state-files';
import type { AboutFile, MovedFile, OutlinesFile, StateFile } from './format';
/** iPhone: every state ships inside the app and is only read when needed, so plans work offline. */
export const loadState = async (code: string): Promise<StateFile> => STATE_FILES[code]();
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const loadMoved = async (): Promise<MovedFile> => require('../../public/data/moved.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const loadOutlines = async (): Promise<OutlinesFile> => require('../../public/data/outlines.json');
/* eslint-disable @typescript-eslint/no-require-imports */
const ABOUT: Record<string, () => AboutFile> = {
  'new-york-ny': () => require('../../public/data/about-new-york-ny.json'), 'westchester-ny': () => require('../../public/data/about-westchester-ny.json'), 'long-island-ny': () => require('../../public/data/about-long-island-ny.json'),
};
export const loadAbout = async (cityId: string): Promise<AboutFile> => ABOUT[cityId]();
