import AsyncStorage from '@react-native-async-storage/async-storage';

/** Photos kept on this iPhone. Each one becomes a file of its own in the app's folder. Unlike `storage`, a failure here is told. */
const KEY = 'locus-photo:';
/** There's no space left, as opposed to nowhere to keep anything. */
export class NoRoom extends Error {}
export const device = {
  get: (id: string): Promise<string | null> => AsyncStorage.getItem(KEY + id),
  put: async (id: string, data: string) => { try { await AsyncStorage.setItem(KEY + id, data); } catch { throw new NoRoom(); } },
  drop: async (ids: string[]) => { if (ids.length) await AsyncStorage.multiRemove(ids.map((id) => KEY + id)); },
  ids: async (): Promise<string[]> => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length)),
};
