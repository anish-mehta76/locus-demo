import AsyncStorage from '@react-native-async-storage/async-storage';

/** Local storage can be missing (private tabs, embedded previews). The app still runs, it just forgets. */
const memory = new Map<string, string>();
export const storage = {
  getItem: async (k: string) => { try { return await AsyncStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  setItem: async (k: string, v: string) => { memory.set(k, v); try { await AsyncStorage.setItem(k, v); } catch { /* kept in memory */ } },
  removeItem: async (k: string) => { memory.delete(k); try { await AsyncStorage.removeItem(k); } catch { /* nothing stored */ } },
};
