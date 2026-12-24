import { STATE_FILES } from './state-files';
import type { MovedFile, OutlinesFile, StateFile } from './format';
/** iPhone: every state ships inside the app and is only read when needed, so plans work offline. */
export const loadState = async (code: string): Promise<StateFile> => STATE_FILES[code]();
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const loadMoved = async (): Promise<MovedFile> => require('../../public/data/moved.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const loadOutlines = async (): Promise<OutlinesFile> => require('../../public/data/outlines.json');
