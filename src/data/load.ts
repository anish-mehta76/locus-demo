import { STATE_FILES } from './state-files';
import type { StateFile } from './format';
/** iPhone: every state ships inside the app and is only read when needed, so plans work offline. */
export const loadState = async (code: string): Promise<StateFile> => STATE_FILES[code]();
